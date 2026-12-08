package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"

	"scmts/backend/auth"
	"scmts/backend/eta"
	"scmts/backend/ranking"
)

type createTripRequest struct {
	Origin *struct {
		Lat *float64 `json:"lat"`
		Lng *float64 `json:"lng"`
	} `json:"origin"`
	Destination *struct {
		StopID *int64 `json:"stop_id"`
	} `json:"destination"`
}

type createTripResponse struct {
	TripID          int64                    `json:"trip_id"`
	Recommendations []ranking.Recommendation `json:"recommendations"`
}

// CreateTrip records a trip (D3) and returns ranked bus recommendations.
// The stop check, the D1/D2 reads and the INSERT run in one transaction,
// so the ranking and the stored trip come from the same snapshot.
// The trip's context columns (hour/weekday in loc, ETA, bus status,
// passengers) are filled in the same INSERT.
// When etaModel is non-nil and trustGate allows ML for a route, candidate ETAs
// are refined with 90% Split Conformal intervals and re-ranked; any route that
// the model cannot score or that tripped the Trust Gate keeps rule-based ETA.
// POST /api/trip/create
func CreateTrip(db *sql.DB, loc *time.Location, etaModel *eta.Model, trustGate *eta.TrustGate) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		studentID, _, ok := auth.UserFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}

		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		var req createTripRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid JSON body")
			return
		}
		if req.Origin == nil || req.Origin.Lat == nil || req.Origin.Lng == nil ||
			req.Destination == nil || req.Destination.StopID == nil {
			writeError(w, http.StatusBadRequest, "origin.lat, origin.lng and destination.stop_id are required")
			return
		}
		lat, lng, destID := *req.Origin.Lat, *req.Origin.Lng, *req.Destination.StopID
		if lat < -90 || lat > 90 {
			writeError(w, http.StatusBadRequest, "origin.lat must be between -90 and 90")
			return
		}
		if lng < -180 || lng > 180 {
			writeError(w, http.StatusBadRequest, "origin.lng must be between -180 and 180")
			return
		}
		if destID <= 0 {
			writeError(w, http.StatusBadRequest, "destination.stop_id must be a positive integer")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			log.Printf("trips: begin: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		// No-op after a successful Commit.
		defer func() { _ = tx.Rollback() }()

		// FOR SHARE keeps the stop from being deleted before the INSERT.
		var found int64
		err = tx.QueryRowContext(ctx, `SELECT id FROM stops WHERE id = ? FOR SHARE`, destID).Scan(&found)
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "destination stop not found")
			return
		}
		if err != nil {
			log.Printf("trips: stop lookup: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		buses, err := loadRankingBuses(ctx, tx)
		if err != nil {
			log.Printf("trips: load buses: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		routes, err := loadRankingRoutes(ctx, tx)
		if err != nil {
			log.Printf("trips: load routes: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		recs := ranking.Rank(ranking.Point{Lat: lat, Lng: lng}, destID, buses, routes)

		// One DB-clock instant is the trip start: it sets started_at, the
		// hour/weekday and the passenger window, so they always agree.
		var startedAt time.Time
		if err := tx.QueryRowContext(ctx, `SELECT CURRENT_TIMESTAMP`).Scan(&startedAt); err != nil {
			log.Printf("trips: current time: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		startHour, startWeekday := tripTimeContext(startedAt, loc)

		// Optional Phase 5/7 ML refinement gated by TrustGate (keeps rule-based ETA as fallback).
		if etaModel != nil && len(recs) > 0 {
			recs = refineRecommendations(etaModel, trustGate, recs, buses, startHour, startWeekday)
		}

		// Store the top pick, or NULLs when nothing qualifies.
		var busID, routeID, boardStopID, etaMin, busStatus, passengers any
		if len(recs) > 0 {
			top := recs[0]
			busID, routeID, boardStopID = top.BusID, top.RouteID, top.BoardStopID
			// NULL rather than a failed INSERT if it does not fit SMALLINT UNSIGNED.
			if top.EtaMinutes >= 0 && top.EtaMinutes <= 65535 {
				etaMin = top.EtaMinutes
			}
			if s, ok := liveStatus(buses, top.BusID); ok {
				busStatus = s
			}
			// Plain (non-locking) snapshot read: latest count in the last 30 minutes.
			var count int64
			err = tx.QueryRowContext(ctx, `
				SELECT count FROM passenger_logs
				WHERE bus_id = ? AND logged_at >= ? - INTERVAL 30 MINUTE
				ORDER BY logged_at DESC, id DESC
				LIMIT 1`,
				top.BusID, startedAt).Scan(&count)
			switch {
			case errors.Is(err, sql.ErrNoRows):
			case err != nil:
				log.Printf("trips: passenger lookup: %v", err)
				writeError(w, http.StatusInternalServerError, "internal error")
				return
			default:
				passengers = count
			}
		}
		res, err := tx.ExecContext(ctx, `
			INSERT INTO trips (student_id, origin_lat, origin_lng, dest_stop_id, bus_id, route_id, board_stop_id,
				started_at, start_hour, start_weekday, predicted_eta_min, bus_status_at_start, passengers_logged)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			studentID, lat, lng, destID, busID, routeID, boardStopID,
			startedAt, startHour, startWeekday, etaMin, busStatus, passengers)
		if err != nil {
			log.Printf("trips: insert: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		tripID, err := res.LastInsertId()
		if err != nil {
			log.Printf("trips: last insert id: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		if err := tx.Commit(); err != nil {
			log.Printf("trips: commit: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		writeJSON(w, http.StatusCreated, createTripResponse{TripID: tripID, Recommendations: recs})
	}
}

type completeTripRequest struct {
	Rating   *int    `json:"rating"`
	Feedback *string `json:"feedback"`
}

type completeTripResponse struct {
	TripID int64  `json:"trip_id"`
	Status string `json:"status"`
}

// CompleteTrip sets the rating, feedback and end time of a started trip (D3).
// The UPDATE only matches trips that are not completed yet, so a rating
// is saved at most once even under concurrent requests.
// PATCH /api/trip/{id}/complete
func CompleteTrip(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		studentID, _, ok := auth.UserFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}

		tripID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
		if err != nil || tripID <= 0 {
			writeError(w, http.StatusBadRequest, "id must be a positive integer")
			return
		}

		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		var req completeTripRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid JSON body")
			return
		}
		if req.Rating == nil {
			writeError(w, http.StatusBadRequest, "rating is required")
			return
		}
		if *req.Rating < 1 || *req.Rating > 5 {
			writeError(w, http.StatusBadRequest, "rating must be between 1 and 5")
			return
		}

		// Empty or whitespace-only feedback is stored as NULL.
		var feedback any
		if req.Feedback != nil {
			f := strings.TrimSpace(*req.Feedback)
			if utf8.RuneCountInString(f) > 500 {
				writeError(w, http.StatusBadRequest, "feedback must be at most 500 characters")
				return
			}
			if f != "" {
				feedback = f
			}
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		res, err := db.ExecContext(ctx, `
			UPDATE trips
			SET rating = ?, feedback = ?, ended_at = CURRENT_TIMESTAMP, status = 'completed'
			WHERE id = ? AND student_id = ? AND status <> 'completed'`,
			*req.Rating, feedback, tripID, studentID)
		if err != nil {
			log.Printf("trips: complete update: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		n, err := res.RowsAffected()
		if err != nil {
			log.Printf("trips: complete rows affected: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if n == 1 {
			writeJSON(w, http.StatusOK, completeTripResponse{TripID: tripID, Status: "completed"})
			return
		}

		// Nothing updated: find out whether the trip is missing or already completed.
		// Trips of other students count as missing.
		var status string
		err = db.QueryRowContext(ctx,
			`SELECT status FROM trips WHERE id = ? AND student_id = ?`,
			tripID, studentID).Scan(&status)
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "trip not found")
			return
		}
		if err != nil {
			log.Printf("trips: complete lookup: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if status == "completed" {
			writeError(w, http.StatusConflict, "trip already completed")
			return
		}
		log.Printf("trips: complete: trip %d not updated, status %q", tripID, status)
		writeError(w, http.StatusInternalServerError, "internal error")
	}
}

// loadRankingBuses reads the same bus + live data as GET /buses, plus the
// latest passenger count logged within the last 30 minutes for each bus.
func loadRankingBuses(ctx context.Context, tx *sql.Tx) ([]ranking.Bus, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT b.id, b.route_id, l.lat, l.lng, l.speed, l.status,
		       (SELECT p.count FROM passenger_logs p
		        WHERE p.bus_id = b.id AND p.logged_at >= CURRENT_TIMESTAMP - INTERVAL 30 MINUTE
		        ORDER BY p.logged_at DESC, p.id DESC LIMIT 1) AS passengers
		FROM buses b
		JOIN bus_live l ON l.bus_id = b.id
		ORDER BY b.id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var buses []ranking.Bus
	for rows.Next() {
		var (
			b          ranking.Bus
			routeID    sql.NullInt64
			passengers sql.NullInt64
		)
		if err := rows.Scan(&b.ID, &routeID, &b.Pos.Lat, &b.Pos.Lng, &b.SpeedKmh, &b.Status, &passengers); err != nil {
			return nil, err
		}
		if routeID.Valid {
			b.RouteID = routeID.Int64
		}
		if passengers.Valid {
			p := int(passengers.Int64)
			b.PassengersLogged = &p
		}
		buses = append(buses, b)
	}
	return buses, rows.Err()
}

// loadRankingRoutes reads every route's stops with coordinates in stop order,
// plus its optional road-snapped polyline (routes.path_json).
func loadRankingRoutes(ctx context.Context, tx *sql.Tx) ([]ranking.Route, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT rs.route_id, r.path_json, s.id, s.lat, s.lng
		FROM route_stops rs
		JOIN routes r ON r.id = rs.route_id
		JOIN stops s  ON s.id = rs.stop_id
		ORDER BY rs.route_id, rs.stop_order`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var routes []ranking.Route
	for rows.Next() {
		var (
			routeID  int64
			pathJSON sql.NullString
			s        ranking.Stop
		)
		if err := rows.Scan(&routeID, &pathJSON, &s.ID, &s.Pos.Lat, &s.Pos.Lng); err != nil {
			return nil, err
		}
		if len(routes) == 0 || routes[len(routes)-1].ID != routeID {
			var pathPts []ranking.Point
			if raw := parseRoutePath(pathJSON); len(raw) >= 2 {
				pathPts = make([]ranking.Point, len(raw))
				for i, c := range raw {
					pathPts[i] = ranking.Point{Lat: c[0], Lng: c[1]}
				}
			}
			routes = append(routes, ranking.Route{ID: routeID, Path: pathPts})
		}
		last := &routes[len(routes)-1]
		last.Stops = append(last.Stops, s)
	}
	return routes, rows.Err()
}

// refineRecommendations applies the optional Phase 5/7 ML model (with Split
// Conformal 90% uncertainty intervals) gated by TrustGate to each candidate
// bus's ETA and re-sorts by (EtaMinutes, DistanceM, BusID). Any candidate the
// model cannot score or whose route tripped the TrustGate keeps its rule-based ETA.
func refineRecommendations(m *eta.Model, gate *eta.TrustGate, recs []ranking.Recommendation, buses []ranking.Bus, hour, weekday int) []ranking.Recommendation {
	out := make([]ranking.Recommendation, len(recs))
	copy(out, recs)
	for i := range out {
		if gate != nil && !gate.AllowML(out[i].RouteID) {
			continue
		}
		status, _ := liveStatus(buses, out[i].BusID)
		pax := -1
		for _, b := range buses {
			if b.ID == out[i].BusID && b.PassengersLogged != nil {
				pax = *b.PassengersLogged
				break
			}
		}
		pred, low, high, ok := m.PredictInterval(eta.Features{
			RouteID:      out[i].RouteID,
			StartHour:    hour,
			StartWeekday: weekday,
			BusStatus:    status,
			Passengers:   pax,
			BaseETAMin:   float64(out[i].EtaMinutes),
		})
		if ok {
			out[i].EtaMinutes = pred
			if high > low {
				l, h := low, high
				out[i].EtaLowMin = &l
				out[i].EtaHighMin = &h
			}
			out[i].EtaSource = "ml"
		}
	}
	sort.Slice(out, func(i, j int) bool {
		scoreI := ranking.WalkMinutes(out[i].WalkDistanceM) + out[i].EtaMinutes
		scoreJ := ranking.WalkMinutes(out[j].WalkDistanceM) + out[j].EtaMinutes
		if scoreI != scoreJ {
			return scoreI < scoreJ
		}
		if out[i].WalkDistanceM != out[j].WalkDistanceM {
			return out[i].WalkDistanceM < out[j].WalkDistanceM
		}
		if out[i].EtaMinutes != out[j].EtaMinutes {
			return out[i].EtaMinutes < out[j].EtaMinutes
		}
		if out[i].DistanceM != out[j].DistanceM {
			return out[i].DistanceM < out[j].DistanceM
		}
		return out[i].BusID < out[j].BusID
	})
	for i := range out {
		out[i].Rank = i + 1
	}
	return out
}

type boardTripRequest struct {
	BusID *int64 `json:"bus_id"`
}

type boardTripResponse struct {
	TripID    int64  `json:"trip_id"`
	BoardedAt string `json:"boarded_at"`
}

// BoardTrip records explicit student boarding confirmation on a started trip
// (Phase 6 / Novelty 5: intent-to-boarding validation). Each trip can be
// confirmed as boarded at most once.
// POST /api/trip/{id}/board
func BoardTrip(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		studentID, _, ok := auth.UserFromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}

		tripID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
		if err != nil || tripID <= 0 {
			writeError(w, http.StatusBadRequest, "id must be a positive integer")
			return
		}

		r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
		var req boardTripRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil && !errors.Is(err, io.EOF) {
			writeError(w, http.StatusBadRequest, "invalid JSON body")
			return
		}
		if req.BusID != nil && *req.BusID <= 0 {
			writeError(w, http.StatusBadRequest, "bus_id must be a positive integer")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		var busIDArg any
		if req.BusID != nil {
			busIDArg = *req.BusID
		}

		now := time.Now().UTC()
		res, err := db.ExecContext(ctx, `
			UPDATE trips
			SET boarded_at = ?, boarded_bus_id = COALESCE(?, bus_id)
			WHERE id = ? AND student_id = ? AND boarded_at IS NULL`,
			now, busIDArg, tripID, studentID)
		if isMySQLErr(err, mysqlErrNoReferencedRow) {
			writeError(w, http.StatusBadRequest, "unknown bus_id")
			return
		}
		if err != nil {
			log.Printf("trips: board update: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		n, err := res.RowsAffected()
		if err != nil {
			log.Printf("trips: board rows affected: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if n == 1 {
			writeJSON(w, http.StatusOK, boardTripResponse{
				TripID:    tripID,
				BoardedAt: now.Format(time.RFC3339),
			})
			return
		}

		var boardedAt sql.NullTime
		err = db.QueryRowContext(ctx,
			`SELECT boarded_at FROM trips WHERE id = ? AND student_id = ?`,
			tripID, studentID).Scan(&boardedAt)
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "trip not found")
			return
		}
		if err != nil {
			log.Printf("trips: board lookup: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if boardedAt.Valid {
			writeError(w, http.StatusConflict, "trip already boarded")
			return
		}
		writeError(w, http.StatusInternalServerError, "internal error")
	}
}
