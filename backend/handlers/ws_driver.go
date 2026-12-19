package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/coder/websocket"

	"scmts/backend/wsticket"
)

const wsDriverReadLimit = 1024

type wsDriverAck struct {
	OK    bool   `json:"ok"`
	Error string `json:"error,omitempty"`
}

// DriverFeed accepts live GPS updates from a driver over WebSocket (Task 3.9-C)
// and writes them to D2 (bus_live) with the same validation, rate limiting, and
// ownership check as POST /api/driver/location. Auth is a one-time ticket from
// POST /api/ws-ticket with role "driver".
// GET /ws/driver?ticket=...
func DriverFeed(tickets *wsticket.Store, db *sql.DB, origins []string) http.HandlerFunc {
	lim := newRateLimiter(locationMinGap, time.Now)

	return func(w http.ResponseWriter, r *http.Request) {
		if !slices.Contains(origins, strings.ToLower(r.Header.Get("Origin"))) {
			writeError(w, http.StatusForbidden, "forbidden")
			return
		}

		driverID, role, ok := tickets.Redeem(r.URL.Query().Get("ticket"))
		if !ok {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		if role != "driver" {
			writeError(w, http.StatusForbidden, "forbidden")
			return
		}

		conn, err := websocket.Accept(w, r, &websocket.AcceptOptions{OriginPatterns: origins})
		if err != nil {
			log.Printf("ws/driver: accept user=%d: %v", driverID, err)
			return
		}
		defer conn.CloseNow()
		conn.SetReadLimit(wsDriverReadLimit)
		log.Printf("ws/driver: connect user=%d", driverID)

		for {
			_, data, err := conn.Read(r.Context())
			if err != nil {
				log.Printf("ws/driver: disconnect user=%d: %v", driverID, err)
				return
			}

			var req driverLocationRequest
			if err := json.Unmarshal(data, &req); err != nil {
				_ = writeDriverAck(r.Context(), conn, wsDriverAck{OK: false, Error: "invalid JSON"})
				continue
			}
			lat, lng, speed, msg := parseLocation(req)
			if msg != "" {
				_ = writeDriverAck(r.Context(), conn, wsDriverAck{OK: false, Error: msg})
				continue
			}
			if !lim.allow(driverID) {
				_ = writeDriverAck(r.Context(), conn, wsDriverAck{OK: false, Error: "rate limited"})
				continue
			}

			ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
			res, err := db.ExecContext(ctx, `
				INSERT INTO bus_live (bus_id, lat, lng, speed, status, updated_at)
				SELECT id, ?, ?, ?, 'out_of_service', NOW()
				FROM buses
				WHERE driver_id = ?
				ON DUPLICATE KEY UPDATE
					lat = VALUES(lat),
					lng = VALUES(lng),
					speed = VALUES(speed),
					updated_at = NOW()`,
				lat, lng, speed, driverID,
			)
			cancel()
			if err != nil {
				log.Printf("ws/driver: write user=%d: %v", driverID, err)
				_ = writeDriverAck(r.Context(), conn, wsDriverAck{OK: false, Error: "internal error"})
				continue
			}
			n, _ := res.RowsAffected()
			if n == 0 {
				_ = writeDriverAck(r.Context(), conn, wsDriverAck{OK: false, Error: "no bus assigned"})
				continue
			}
			_ = writeDriverAck(r.Context(), conn, wsDriverAck{OK: true})
		}
	}
}

func writeDriverAck(ctx context.Context, conn *websocket.Conn, ack wsDriverAck) error {
	b, err := json.Marshal(ack)
	if err != nil {
		return err
	}
	wctx, cancel := context.WithTimeout(ctx, wsWriteTimeout)
	defer cancel()
	return conn.Write(wctx, websocket.MessageText, b)
}
