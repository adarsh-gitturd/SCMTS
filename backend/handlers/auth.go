package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"scmts/backend/auth"
)

type loginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type loginUser struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

type loginResponse struct {
	Token string    `json:"token"`
	User  loginUser `json:"user"`
}

// Login checks email and password and returns a signed token.
// Unknown email and wrong password give the same 401, and both run one bcrypt
// compare (against a dummy hash for unknown emails) so timing matches too.
// POST /auth/login (public)
func Login(db *sql.DB) (http.HandlerFunc, error) {
	dummyHash, err := auth.HashPassword("dummy password for timing")
	if err != nil {
		return nil, fmt.Errorf("login: dummy hash: %w", err)
	}

	return func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		var req loginRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid JSON body")
			return
		}
		email := strings.TrimSpace(req.Email)
		if email == "" || req.Password == "" {
			writeError(w, http.StatusBadRequest, "email and password are required")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		var u loginUser
		var hash string
		err := db.QueryRowContext(ctx,
			`SELECT id, name, password_hash, role FROM users WHERE email = ?`, email,
		).Scan(&u.ID, &u.Name, &hash, &u.Role)
		if errors.Is(err, sql.ErrNoRows) {
			auth.CheckPassword(dummyHash, req.Password)
			writeError(w, http.StatusUnauthorized, "invalid credentials")
			return
		}
		if err != nil {
			log.Printf("login: query user: %v", err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		if !auth.CheckPassword(hash, req.Password) {
			writeError(w, http.StatusUnauthorized, "invalid credentials")
			return
		}

		token, err := auth.NewToken(u.ID, u.Role)
		if err != nil {
			log.Printf("login: sign token for user %d: %v", u.ID, err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		writeJSON(w, http.StatusOK, loginResponse{Token: token, User: u})
	}, nil
}

const (
	guestStudentEmail = "guest.student@vit.ac.in"
	guestStudentName  = "Guest Student"
	guestDriverEmail  = "guest.driver@vit.ac.in"
	guestDriverName   = "Guest Driver"
	guestAdminEmail   = "guest.admin@vit.ac.in"
	guestAdminName    = "Guest Admin"
)

type guestLoginRequest struct {
	Role string `json:"role"`
}

// GuestLogin issues a JWT for the requested role ("student", "driver", or "admin")
// without requiring credentials so users and demo reviewers can enter any mode
// in one tap. Defaults to "student" when no body/role is provided.
// POST /auth/guest (public)
func GuestLogin(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 1<<16)
		role := "student"
		if r.Body != nil {
			var req guestLoginRequest
			if err := json.NewDecoder(r.Body).Decode(&req); err == nil && strings.TrimSpace(req.Role) != "" {
				role = strings.ToLower(strings.TrimSpace(req.Role))
			}
		}

		var email, name string
		switch role {
		case "student":
			email, name = guestStudentEmail, guestStudentName
		case "driver":
			if strings.EqualFold(strings.TrimSpace(os.Getenv("ALLOW_DEMO_GUEST_ROLES")), "false") {
				writeError(w, http.StatusForbidden, "guest driver login is disabled")
				return
			}
			email, name = guestDriverEmail, guestDriverName
		case "admin":
			if strings.EqualFold(strings.TrimSpace(os.Getenv("ALLOW_DEMO_GUEST_ROLES")), "false") {
				writeError(w, http.StatusForbidden, "guest admin login is disabled")
				return
			}
			email, name = guestAdminEmail, guestAdminName
		default:
			writeError(w, http.StatusBadRequest, "role must be student, driver, or admin")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()

		var u loginUser

		// For driver mode, prefer an existing driver who already has a bus assigned
		// so the Driver Cockpit immediately shows an active shuttle and route.
		if role == "driver" {
			err := db.QueryRowContext(ctx,
				`SELECT u.id, u.name, u.role
				   FROM users u
				   JOIN buses b ON b.driver_id = u.id
				  WHERE u.role = 'driver'
				  ORDER BY u.id ASC
				  LIMIT 1`,
			).Scan(&u.ID, &u.Name, &u.Role)
			if err == nil {
				token, signErr := auth.NewToken(u.ID, "driver")
				if signErr != nil {
					log.Printf("guest login: sign token for driver %d: %v", u.ID, signErr)
					writeError(w, http.StatusInternalServerError, "internal error")
					return
				}
				u.Role = "driver"
				writeJSON(w, http.StatusOK, loginResponse{Token: token, User: u})
				return
			}
		}

		if _, err := db.ExecContext(ctx,
			`INSERT IGNORE INTO users (name, email, password_hash, role) VALUES (?, ?, '!', ?)`,
			name, email, role,
		); err != nil {
			log.Printf("guest login: ensure %s user: %v", role, err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		if err := db.QueryRowContext(ctx,
			`SELECT id, name, role FROM users WHERE email = ?`, email,
		).Scan(&u.ID, &u.Name, &u.Role); err != nil {
			log.Printf("guest login: query %s user: %v", role, err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}

		// If this is a newly provisioned guest driver with no bus assigned yet,
		// attach them to the first unassigned shuttle so the cockpit works immediately.
		if role == "driver" {
			if _, err := db.ExecContext(ctx,
				`UPDATE buses SET driver_id = ? WHERE driver_id IS NULL ORDER BY id ASC LIMIT 1`,
				u.ID,
			); err != nil {
				log.Printf("guest login: assign bus to driver %d: %v", u.ID, err)
			}
		}

		token, err := auth.NewToken(u.ID, role)
		if err != nil {
			log.Printf("guest login: sign token for user %d: %v", u.ID, err)
			writeError(w, http.StatusInternalServerError, "internal error")
			return
		}
		u.Role = role
		writeJSON(w, http.StatusOK, loginResponse{Token: token, User: u})
	}
}
