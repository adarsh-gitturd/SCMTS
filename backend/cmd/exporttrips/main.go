// Command exporttrips exports completed, timed trips from D3 to CSV for
// Phase 5 AI training (task 5.1). No student IDs, origins, or feedback are
// exported (privacy-safe features and targets only).
//
// Usage:
//
//	cd backend && set -a; source .env; set +a
//	go run ./cmd/exporttrips -out /tmp/trips.csv
package main

import (
	"context"
	"database/sql"
	"encoding/csv"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"strconv"
	"time"

	"github.com/go-sql-driver/mysql"

	"scmts/backend/eta"
)

func main() {
	outPath := flag.String("out", "", "output CSV path (default: stdout)")
	limit := flag.Int("limit", 100000, "maximum rows to export")
	flag.Parse()

	db, err := openDBFromEnv()
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer db.Close()

	var out io.Writer = os.Stdout
	if *outPath != "" {
		f, err := os.Create(*outPath)
		if err != nil {
			log.Fatalf("create %s: %v", *outPath, err)
		}
		defer f.Close()
		out = f
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	n, err := exportTrips(ctx, db, out, *limit)
	if err != nil {
		log.Fatalf("export: %v", err)
	}
	if *outPath != "" {
		fmt.Fprintf(os.Stderr, "exported %d completed timed trip(s) to %s\n", n, *outPath)
	}
}

func openDBFromEnv() (*sql.DB, error) {
	user := os.Getenv("DB_USER")
	if user == "" {
		return nil, fmt.Errorf("DB_USER is required")
	}
	host := envOr("DB_HOST", "127.0.0.1")
	port := envOr("DB_PORT", "3306")
	name := envOr("DB_NAME", "scmts")

	mc := mysql.NewConfig()
	mc.User = user
	mc.Passwd = os.Getenv("DB_PASSWORD")
	mc.Net = "tcp"
	mc.Addr = host + ":" + port
	mc.DBName = name
	mc.ParseTime = true
	mc.Params = map[string]string{"time_zone": "'+00:00'"}

	db, err := sql.Open("mysql", mc.FormatDSN())
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := db.PingContext(ctx); err != nil {
		db.Close()
		return nil, err
	}
	return db, nil
}

func envOr(k, fallback string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return fallback
}

func exportTrips(ctx context.Context, db *sql.DB, w io.Writer, limit int) (int, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT route_id, board_stop_id, dest_stop_id,
		       start_hour, start_weekday, bus_status_at_start, passengers_logged,
		       predicted_eta_min,
		       TIMESTAMPDIFF(SECOND, started_at, ended_at) / 60.0 AS actual_duration_min,
		       TIMESTAMPDIFF(SECOND, started_at, ended_at) / 60.0 - CAST(predicted_eta_min AS SIGNED) AS delay_min
		FROM trips
		WHERE status = 'completed'
		  AND ended_at IS NOT NULL
		  AND route_id IS NOT NULL
		  AND predicted_eta_min IS NOT NULL
		  AND start_hour IS NOT NULL
		  AND start_weekday IS NOT NULL
		ORDER BY started_at ASC, id ASC
		LIMIT ?`, limit)
	if err != nil {
		return 0, err
	}
	defer rows.Close()

	cw := csv.NewWriter(w)
	if err := cw.Write(eta.CSVHeader); err != nil {
		return 0, err
	}

	var count int
	for rows.Next() {
		var (
			routeID    int64
			boardID    sql.NullInt64
			destID     int64
			startHour  int
			weekday    int
			busStatus  sql.NullString
			passengers sql.NullInt64
			predETA    int
			actualDur  float64
			delayMin   float64
		)
		if err := rows.Scan(&routeID, &boardID, &destID, &startHour, &weekday, &busStatus, &passengers,
			&predETA, &actualDur, &delayMin); err != nil {
			return count, err
		}

		boardStr := ""
		if boardID.Valid {
			boardStr = strconv.FormatInt(boardID.Int64, 10)
		}
		statusStr := ""
		if busStatus.Valid {
			statusStr = busStatus.String
		}
		passStr := ""
		if passengers.Valid {
			passStr = strconv.FormatInt(passengers.Int64, 10)
		}

		rec := []string{
			strconv.FormatInt(routeID, 10),
			boardStr,
			strconv.FormatInt(destID, 10),
			strconv.Itoa(startHour),
			strconv.Itoa(weekday),
			statusStr,
			passStr,
			strconv.Itoa(predETA),
			fmt.Sprintf("%.2f", actualDur),
			fmt.Sprintf("%.2f", delayMin),
		}
		if err := cw.Write(rec); err != nil {
			return count, err
		}
		count++
	}
	if err := rows.Err(); err != nil {
		return count, err
	}
	cw.Flush()
	return count, cw.Error()
}
