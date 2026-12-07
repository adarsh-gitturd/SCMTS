package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log"
	"math"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/go-sql-driver/mysql"
)

// busPlateMax matches buses.plate VARCHAR(20).
const busPlateMax = 20

type adminBusRequest struct {
	Plate    *string `json:"plate"`
	RouteID  *int64  `json:"route_id"`
	DriverID *int64  `json:"driver_id"`
}

type adminBusCreated struct {
	ID int64 `json:"id"`
}

type adminBusItem struct {
	ID         int64   `json:"id"`
	Plate      string  `json:"plate"`
	RouteID    *int64  `json:"route_id"`
	RouteName  *string `json:"route_name"`
	DriverID   *int64  `json:"driver_id"`
	DriverName *string `json:"driver_name"`
}

type adminDriverOption struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

type adminBusesResponse struct {
	Buses   []adminBusItem      `json:"buses"`
	Drivers []adminDriverOption `json:"drivers"`
}

type adminBusUpdated struct {
	ID       int64  `json:"id"`
	Plate    string `json:"plate"`
	RouteID  *int64 `json:"route_id"`
	DriverID *int64 `json:"driver_id"`
}

type busInput struct {
	Plate    string
	RouteID  *int64
	DriverID *int64
}

func parseBusBody(body io.Reader) (busInput, string) {
	var req adminBusRequest
	if err := json.NewDecoder(body).Decode(&req); err != nil {
		return busInput{}, "invalid JSON body"
	}
	return validateBus(req)
}

func validateBus(req adminBusRequest) (busInput, string) {
	if req.Plate == nil {
		return busInput{}, "plate is required"
	}
	plate := strings.TrimSpace(*req.Plate)
	switch {
	case plate == "" || utf8.RuneCountInString(plate) > busPlateMax:
		return busInput{}, "plate must be 1 to 20 characters"
	case strings.IndexFunc(plate, unicode.IsControl) >= 0:
		return busInput{}, "plate must not contain control characters"
	}
	if req.RouteID != nil && (*req.RouteID < 1 || *req.RouteID > math.MaxUint32) {
		return busInput{}, "route_id must be a positive integer"
	}
	if req.DriverID != nil && (*req.DriverID < 1 || *req.DriverID > math.MaxUint32) {
		return busInput{}, "driver_id must be a positive integer"
	}
	return busInput{Plate: plate, RouteID: req.RouteID, DriverID: req.DriverID}, ""
}

// busDupMessage inspects a MySQL 1062 duplicate entry error on buses and
// returns a specific message for plate vs driver conflicts.
func busDupMessage(err error) string {
	var myErr *mysql.MySQLError
	if errors.As(err, &myErr) && strings.Contains(myErr.Message, "uq_buses_driver") {
		return "driver is already assigned to another bus"
	}
	return "plate already exists"
}

// checkDriverExists verifies that driverID belongs to an existing user with role 'driver'.
func checkDriverExists(ctx context.Context, tx *sql.Tx, driverID int64) (bool, error) {
	var role string
	err := tx.QueryRowContext(ctx, `SELECT role FROM users WHERE id = ?`, driverID).Scan(&role)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return role == "driver", nil
}

// AdminListBuses returns all buses (with route/driver names) and all driver accounts.
// GET /api/admin/buses
func AdminListBuses(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		rows, err := db.QueryContext(ctx, `
			SELECT b.id, b.plate, b.route_id, r.name, b.driver_id, u.name
			FROM buses b
			LEFT JOIN routes r ON r.id = b.route_id
			LEFT JOIN users u  ON u.id = b.driver_id
			ORDER BY b.id
			LIMIT 500`)
		if err != nil {
			log.Printf("admin list buses: query: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		defer rows.Close()

		buses := make([]adminBusItem, 0)
		for rows.Next() {
			var (
				item       adminBusItem
				routeID    sql.NullInt64
				routeName  sql.NullString
				driverID   sql.NullInt64
				driverName sql.NullString
			)
			if err := rows.Scan(&item.ID, &item.Plate, &routeID, &routeName, &driverID, &driverName); err != nil {
				log.Printf("admin list buses: scan: %v", err)
				writeError(w, http.StatusInternalServerError, "internal error")
				return
			}
			item.RouteID = nullInt64Ptr(routeID)
			item.RouteName = nullStringPtr(routeName)
			item.DriverID = nullInt64Ptr(driverID)
			item.DriverName = nullStringPtr(driverName)
			buses = append(buses, item)
		}
		if err := rows.Err(); err != nil {
			log.Printf("admin list buses: rows: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		dRows, err := db.QueryContext(ctx, `
			SELECT id, name FROM users WHERE role = 'driver' ORDER BY name, id LIMIT 500`)
		if err != nil {
			log.Printf("admin list buses: drivers query: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		defer dRows.Close()

		drivers := make([]adminDriverOption, 0)
		for dRows.Next() {
			var d adminDriverOption
			if err := dRows.Scan(&d.ID, &d.Name); err != nil {
				log.Printf("admin list buses: drivers scan: %v", err)
				writeError(w, http.StatusInternalServerError, "internal error")
				return
			}
			drivers = append(drivers, d)
		}
		if err := dRows.Err(); err != nil {
			log.Printf("admin list buses: drivers rows: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		writeJSON(w, http.StatusOK, adminBusesResponse{Buses: buses, Drivers: drivers})
	}
}

// AdminCreateBus adds a bus to D1.
// POST /api/admin/buses
func AdminCreateBus(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
		in, msg := parseBusBody(r.Body)
		if msg != "" {
			writeError(w, http.StatusBadRequest, msg)
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			log.Printf("admin create bus: begin: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		defer func() { _ = tx.Rollback() }()

		if in.DriverID != nil {
			ok, err := checkDriverExists(ctx, tx, *in.DriverID)
			if err != nil {
				log.Printf("admin create bus: driver lookup: %v", err)
				writeError(w, http.StatusInternalServerError, "internal error")
				return
			}
			if !ok {
				writeError(w, http.StatusBadRequest, "unknown driver id")
				return
			}
		}

		res, err := tx.ExecContext(ctx,
			`INSERT INTO buses (plate, route_id, driver_id) VALUES (?, ?, ?)`,
			in.Plate, in.RouteID, in.DriverID)
		if isMySQLErr(err, mysqlErrDupEntry) {
			writeError(w, http.StatusConflict, busDupMessage(err))
			return
		}
		if isMySQLErr(err, mysqlErrNoReferencedRow) {
			writeError(w, http.StatusBadRequest, "unknown route id")
			return
		}
		if err != nil {
			log.Printf("admin create bus: insert: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		id, err := res.LastInsertId()
		if err != nil {
			log.Printf("admin create bus: last insert id: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if err := tx.Commit(); err != nil {
			log.Printf("admin create bus: commit: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		writeJSON(w, http.StatusCreated, adminBusCreated{ID: id})
	}
}

// AdminUpdateBus replaces a bus's plate, route_id and driver_id in D1.
// PUT /api/admin/buses/{id}
func AdminUpdateBus(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := parseStopID(chi.URLParam(r, "id"))
		if !ok {
			writeError(w, http.StatusBadRequest, "id must be a positive integer")
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, 4<<10)
		in, msg := parseBusBody(r.Body)
		if msg != "" {
			writeError(w, http.StatusBadRequest, msg)
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			log.Printf("admin update bus: begin: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		defer func() { _ = tx.Rollback() }()

		var existing int64
		err = tx.QueryRowContext(ctx, `SELECT id FROM buses WHERE id = ? FOR UPDATE`, id).Scan(&existing)
		if errors.Is(err, sql.ErrNoRows) {
			writeError(w, http.StatusNotFound, "bus not found")
			return
		}
		if err != nil {
			log.Printf("admin update bus: lookup: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		if in.DriverID != nil {
			ok, err := checkDriverExists(ctx, tx, *in.DriverID)
			if err != nil {
				log.Printf("admin update bus: driver lookup: %v", err)
				writeError(w, http.StatusInternalServerError, "internal error")
				return
			}
			if !ok {
				writeError(w, http.StatusBadRequest, "unknown driver id")
				return
			}
		}

		_, err = tx.ExecContext(ctx,
			`UPDATE buses SET plate = ?, route_id = ?, driver_id = ? WHERE id = ?`,
			in.Plate, in.RouteID, in.DriverID, id)
		if isMySQLErr(err, mysqlErrDupEntry) {
			writeError(w, http.StatusConflict, busDupMessage(err))
			return
		}
		if isMySQLErr(err, mysqlErrNoReferencedRow) {
			writeError(w, http.StatusBadRequest, "unknown route id")
			return
		}
		if err != nil {
			log.Printf("admin update bus: update: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		if err := tx.Commit(); err != nil {
			log.Printf("admin update bus: commit: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		writeJSON(w, http.StatusOK, adminBusUpdated{
			ID:       id,
			Plate:    in.Plate,
			RouteID:  in.RouteID,
			DriverID: in.DriverID,
		})
	}
}

// AdminDeleteBus removes a bus from D1 (bus_live cascades; past trips keep bus_id NULL).
// DELETE /api/admin/buses/{id}
func AdminDeleteBus(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := parseStopID(chi.URLParam(r, "id"))
		if !ok {
			writeError(w, http.StatusBadRequest, "id must be a positive integer")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		res, err := db.ExecContext(ctx, `DELETE FROM buses WHERE id = ?`, id)
		if err != nil {
			log.Printf("admin delete bus: delete: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		n, err := res.RowsAffected()
		if err != nil {
			log.Printf("admin delete bus: rows affected: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if n == 0 {
			writeError(w, http.StatusNotFound, "bus not found")
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
