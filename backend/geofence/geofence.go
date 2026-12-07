// Package geofence detects bus stop arrivals, departures, segment run times,
// and stop dwell times from live GPS updates (D2) using enter/exit hysteresis.
// It provides objective ground-truth arrival telemetry (stop_arrivals, D3)
// without requiring smart-card readers or dedicated hardware OBUs.
package geofence

import (
	"context"
	"database/sql"
	"log"
	"math"
	"time"

	"scmts/backend/ranking"
)

const (
	EnterRadiusM = 35.0 // bus enters stop geofence when within 35 m
	ExitRadiusM  = 50.0 // bus departs stop geofence once beyond 50 m (hysteresis)
	maxRunSec    = 3600 // ignore run_sec gaps > 1h (e.g. overnight / shift change)
	maxDwellSec  = 1800 // cap dwell_sec at 30m
)

// BusFix is one live bus snapshot from D2 + D1.
type BusFix struct {
	BusID     int64
	RouteID   int64 // 0 if unassigned
	Pos       ranking.Point
	Status    string
	UpdatedAt time.Time
}

// Event is emitted when a bus arrives at or departs from a stop on its route.
type Event struct {
	Kind      string // "arrive" | "depart"
	BusID     int64
	RouteID   int64
	StopID    int64
	Timestamp time.Time
	RunSec    *int // set on "arrive" when previous departure on same route is known
	DwellSec  *int // set on "depart"
	RowID     int64
}

type busState struct {
	lastSeenTS     time.Time
	inStopID       int64
	arrivedAt      time.Time
	arrivalRowID   int64
	lastDepartStop int64
	lastDepartAt   time.Time
	lastRouteID    int64
}

// Tracker holds pure in-memory geofence state for every bus. Not concurrency-safe;
// intended to be driven by one goroutine.
type Tracker struct {
	buses map[int64]*busState
}

// NewTracker creates an empty geofence tracker.
func NewTracker() *Tracker {
	return &Tracker{buses: make(map[int64]*busState)}
}

// Step processes one BusFix against the stops of its assigned route and returns
// zero, one, or two events (e.g. depart previous stop + arrive at a new stop).
func (t *Tracker) Step(fix BusFix, routeStops []ranking.Stop) []Event {
	if fix.RouteID == 0 || len(routeStops) == 0 || fix.Status == "out_of_service" {
		return nil
	}
	st, ok := t.buses[fix.BusID]
	if !ok {
		st = &busState{lastRouteID: fix.RouteID}
		t.buses[fix.BusID] = st
	}
	// Ignore duplicate timestamps (bus has not reported a new fix).
	if !st.lastSeenTS.IsZero() && !fix.UpdatedAt.After(st.lastSeenTS) {
		return nil
	}
	st.lastSeenTS = fix.UpdatedAt

	// If route changed, reset active stop state cleanly.
	if st.lastRouteID != fix.RouteID {
		st.inStopID = 0
		st.arrivalRowID = 0
		st.lastDepartStop = 0
		st.lastDepartAt = time.Time{}
		st.lastRouteID = fix.RouteID
	}

	var events []Event

	// 1. If currently inside a stop, check whether the bus exited (> ExitRadiusM).
	if st.inStopID != 0 {
		curStop, found := findStop(routeStops, st.inStopID)
		if !found || ranking.Haversine(fix.Pos, curStop.Pos) > ExitRadiusM {
			dwell := int(math.Round(fix.UpdatedAt.Sub(st.arrivedAt).Seconds()))
			if dwell < 0 {
				dwell = 0
			}
			if dwell > maxDwellSec {
				dwell = maxDwellSec
			}
			events = append(events, Event{
				Kind:      "depart",
				BusID:     fix.BusID,
				RouteID:   fix.RouteID,
				StopID:    st.inStopID,
				Timestamp: fix.UpdatedAt,
				DwellSec:  &dwell,
				RowID:     st.arrivalRowID,
			})
			st.lastDepartStop = st.inStopID
			st.lastDepartAt = fix.UpdatedAt
			st.inStopID = 0
			st.arrivalRowID = 0
		}
	}

	// 2. If not currently inside a stop, check nearest stop within EnterRadiusM.
	if st.inStopID == 0 {
		bestStop, bestDist := nearestStop(routeStops, fix.Pos)
		if bestStop.ID != 0 && bestDist <= EnterRadiusM {
			var runSec *int
			if st.lastDepartStop != 0 && st.lastDepartStop != bestStop.ID && !st.lastDepartAt.IsZero() {
				sec := int(math.Round(fix.UpdatedAt.Sub(st.lastDepartAt).Seconds()))
				if sec >= 0 && sec <= maxRunSec {
					runSec = &sec
				}
			}
			st.inStopID = bestStop.ID
			st.arrivedAt = fix.UpdatedAt
			events = append(events, Event{
				Kind:      "arrive",
				BusID:     fix.BusID,
				RouteID:   fix.RouteID,
				StopID:    bestStop.ID,
				Timestamp: fix.UpdatedAt,
				RunSec:    runSec,
			})
		}
	}

	return events
}

// SetArrivalRowID attaches the inserted DB row id to the bus's active arrival so
// its matching departure event can UPDATE the same row.
func (t *Tracker) SetArrivalRowID(busID, rowID int64) {
	if st, ok := t.buses[busID]; ok && st.inStopID != 0 {
		st.arrivalRowID = rowID
	}
}

func findStop(stops []ranking.Stop, id int64) (ranking.Stop, bool) {
	for _, s := range stops {
		if s.ID == id {
			return s, true
		}
	}
	return ranking.Stop{}, false
}

func nearestStop(stops []ranking.Stop, p ranking.Point) (ranking.Stop, float64) {
	var best ranking.Stop
	bestDist := math.Inf(1)
	for _, s := range stops {
		if d := ranking.Haversine(p, s.Pos); d < bestDist {
			best, bestDist = s, d
		}
	}
	return best, bestDist
}

// RunMonitor polls D2 (bus_live) every interval, detects stop arrivals and
// departures via Tracker, and persists them to stop_arrivals (D3).
// Stops cleanly when ctx is cancelled.
func RunMonitor(ctx context.Context, db *sql.DB, interval time.Duration) {
	tracker := NewTracker()
	var routeStops map[int64][]ranking.Stop
	var lastRouteLoad time.Time
	var writeErrLogged bool

	tick := func() {
		qctx, cancel := context.WithTimeout(ctx, 4*time.Second)
		defer cancel()

		if routeStops == nil || time.Since(lastRouteLoad) > time.Minute {
			rs, err := loadRouteStops(qctx, db)
			if err != nil {
				log.Printf("geofence: load routes: %v", err)
				return
			}
			routeStops = rs
			lastRouteLoad = time.Now()
		}

		fixes, err := loadBusFixes(qctx, db)
		if err != nil {
			log.Printf("geofence: load buses: %v", err)
			return
		}

		for _, fix := range fixes {
			events := tracker.Step(fix, routeStops[fix.RouteID])
			for _, ev := range events {
				if err := persistEvent(qctx, db, tracker, ev); err != nil {
					if !writeErrLogged {
						log.Printf("geofence: persist %s bus=%d stop=%d: %v", ev.Kind, ev.BusID, ev.StopID, err)
						writeErrLogged = true
					}
				} else {
					writeErrLogged = false
				}
			}
		}
	}

	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			tick()
		}
	}
}

func persistEvent(ctx context.Context, db *sql.DB, tracker *Tracker, ev Event) error {
	switch ev.Kind {
	case "arrive":
		var run any
		if ev.RunSec != nil {
			run = *ev.RunSec
		}
		res, err := db.ExecContext(ctx, `
			INSERT INTO stop_arrivals (bus_id, route_id, stop_id, arrived_at, run_sec)
			VALUES (?, ?, ?, ?, ?)`,
			ev.BusID, ev.RouteID, ev.StopID, ev.Timestamp.UTC(), run)
		if err != nil {
			return err
		}
		if id, err := res.LastInsertId(); err == nil {
			tracker.SetArrivalRowID(ev.BusID, id)
		}
		return nil

	case "depart":
		if ev.RowID == 0 {
			return nil
		}
		var dwell any
		if ev.DwellSec != nil {
			dwell = *ev.DwellSec
		}
		_, err := db.ExecContext(ctx, `
			UPDATE stop_arrivals SET departed_at = ?, dwell_sec = ?
			WHERE id = ?`,
			ev.Timestamp.UTC(), dwell, ev.RowID)
		return err
	}
	return nil
}

func loadRouteStops(ctx context.Context, db *sql.DB) (map[int64][]ranking.Stop, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT rs.route_id, s.id, s.lat, s.lng
		FROM route_stops rs
		JOIN stops s ON s.id = rs.stop_id
		ORDER BY rs.route_id, rs.stop_order`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make(map[int64][]ranking.Stop)
	for rows.Next() {
		var routeID int64
		var s ranking.Stop
		if err := rows.Scan(&routeID, &s.ID, &s.Pos.Lat, &s.Pos.Lng); err != nil {
			return nil, err
		}
		out[routeID] = append(out[routeID], s)
	}
	return out, rows.Err()
}

func loadBusFixes(ctx context.Context, db *sql.DB) ([]BusFix, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT b.id, b.route_id, l.lat, l.lng, l.status, l.updated_at
		FROM buses b
		JOIN bus_live l ON l.bus_id = b.id
		ORDER BY b.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []BusFix
	for rows.Next() {
		var f BusFix
		var routeID sql.NullInt64
		if err := rows.Scan(&f.BusID, &routeID, &f.Pos.Lat, &f.Pos.Lng, &f.Status, &f.UpdatedAt); err != nil {
			return nil, err
		}
		if routeID.Valid {
			f.RouteID = routeID.Int64
		}
		out = append(out, f)
	}
	return out, rows.Err()
}
