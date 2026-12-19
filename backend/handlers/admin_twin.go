package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"time"

	"scmts/backend/ranking"
	"scmts/backend/sim"
	"scmts/backend/twin"
)

type stopDemandPoint struct {
	StopID    int64   `json:"stop_id"`
	StopName  string  `json:"stop_name"`
	Lat       float64 `json:"lat"`
	Lng       float64 `json:"lng"`
	Trips30d  int64   `json:"trips_30d"`
	Intensity float64 `json:"intensity"`
}

type adminTwinResponse struct {
	twin.Result
	StopDemand []stopDemandPoint `json:"stop_demand"`
}

// AdminTwinSimulate runs a Phase 8 What-If Digital Twin scenario against the
// current live campus fleet, road-snapped routes, and 30-day trip demand.
// POST /api/admin/twin/simulate
func AdminTwinSimulate(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var sc twin.Scenario
		if r.Body != nil {
			dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16))
			if err := dec.Decode(&sc); err != nil && err.Error() != "EOF" {
				writeError(w, http.StatusBadRequest, "invalid scenario JSON")
				return
			}
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		routes, err := loadTwinRoutes(ctx, db)
		if err != nil {
			log.Printf("admin twin simulate: routes: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		buses, err := loadTwinBuses(ctx, db)
		if err != nil {
			log.Printf("admin twin simulate: buses: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		stopDemand, err := loadStopDemand(ctx, db)
		if err != nil {
			log.Printf("admin twin simulate: stop demand: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		res := twin.Simulate(routes, buses, sc)
		writeJSON(w, http.StatusOK, adminTwinResponse{
			Result:     res,
			StopDemand: stopDemand,
		})
	}
}

func loadTwinRoutes(ctx context.Context, db *sql.DB) ([]twin.RouteInput, error) {
	since := time.Now().UTC().AddDate(0, 0, -30)
	rows, err := db.QueryContext(ctx, `
		SELECT r.id, r.name, r.path_json,
		       (SELECT COUNT(*) FROM route_stops rs WHERE rs.route_id = r.id) AS stop_cnt,
		       (SELECT COUNT(*) FROM trips t WHERE t.route_id = r.id AND t.started_at >= ?) AS trips_30d
		FROM routes r
		ORDER BY r.id`, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []twin.RouteInput
	for rows.Next() {
		var r twin.RouteInput
		var rawPath sql.NullString
		if err := rows.Scan(&r.ID, &r.Name, &rawPath, &r.StopCount, &r.Trips30d); err != nil {
			return nil, err
		}
		if rawPath.Valid && rawPath.String != "" {
			var coords [][2]float64
			if err := json.Unmarshal([]byte(rawPath.String), &coords); err == nil && len(coords) >= 2 {
				pts := make([]ranking.Point, len(coords))
				for i, c := range coords {
					pts[i] = ranking.Point{Lat: c[0], Lng: c[1]}
				}
				r.LengthM = sim.RouteLength(pts)
			}
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	// Auto-calibrate each route's dwell time & operating speed from geofenced
	// stop_arrivals telemetry over the last 30 days (addresses Lalaguna et al.,
	// IEEE CAI 2026 manual arrival-time tuning bottleneck).
	calRows, err := db.QueryContext(ctx, `
		SELECT route_id,
		       COALESCE(AVG(dwell_sec), 0) AS avg_dwell_sec,
		       COALESCE(AVG(run_sec), 0)   AS avg_run_sec,
		       COUNT(*)                    AS obs_cnt
		FROM stop_arrivals
		WHERE arrived_at >= ?
		GROUP BY route_id`, since)
	if err == nil {
		defer calRows.Close()
		type calStat struct {
			dwellSec float64
			runSec   float64
			cnt      int
		}
		calMap := make(map[int64]calStat)
		for calRows.Next() {
			var rid int64
			var st calStat
			if scanErr := calRows.Scan(&rid, &st.dwellSec, &st.runSec, &st.cnt); scanErr == nil && st.cnt >= 3 {
				calMap[rid] = st
			}
		}
		for i := range out {
			st, ok := calMap[out[i].ID]
			if !ok {
				continue
			}
			if st.dwellSec >= 6 && st.dwellSec <= 300 {
				out[i].ObservedDwellMin = st.dwellSec / 60.0
			}
			if st.runSec > 10 && out[i].LengthM > 0 && out[i].StopCount >= 2 {
				segDistM := out[i].LengthM / float64(out[i].StopCount-1)
				spdKmh := (segDistM / st.runSec) * 3.6
				if spdKmh >= 8 && spdKmh <= 45 {
					out[i].ObservedSpeedKmh = spdKmh
				}
			}
		}
	}
	return out, nil
}

func loadTwinBuses(ctx context.Context, db *sql.DB) ([]twin.BusInput, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT b.id, COALESCE(b.route_id, 0), COALESCE(bl.status, 'out_of_service')
		FROM buses b
		LEFT JOIN bus_live bl ON bl.bus_id = b.id
		ORDER BY b.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []twin.BusInput
	for rows.Next() {
		var b twin.BusInput
		if err := rows.Scan(&b.ID, &b.RouteID, &b.Status); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func loadStopDemand(ctx context.Context, db *sql.DB) ([]stopDemandPoint, error) {
	since := time.Now().UTC().AddDate(0, 0, -30)
	rows, err := db.QueryContext(ctx, `
		SELECT s.id, s.name, s.lat, s.lng, COUNT(t.id) AS trips_30d
		FROM stops s
		LEFT JOIN trips t ON (t.board_stop_id = s.id OR t.dest_stop_id = s.id) AND t.started_at >= ?
		GROUP BY s.id, s.name, s.lat, s.lng
		ORDER BY trips_30d DESC, s.id ASC
		LIMIT 50`, since)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]stopDemandPoint, 0, 20)
	var maxTrips int64
	for rows.Next() {
		var p stopDemandPoint
		if err := rows.Scan(&p.StopID, &p.StopName, &p.Lat, &p.Lng, &p.Trips30d); err != nil {
			return nil, err
		}
		if p.Trips30d > maxTrips {
			maxTrips = p.Trips30d
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if maxTrips > 0 {
		for i := range out {
			out[i].Intensity = float64(out[i].Trips30d) / float64(maxTrips)
		}
	}
	return out, nil
}
