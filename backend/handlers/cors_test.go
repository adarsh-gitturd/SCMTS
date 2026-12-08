package handlers

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestCORS(t *testing.T) {
	origins := []string{"http://localhost:5173", "capacitor://localhost", "http://localhost"}
	r := chi.NewRouter()
	r.Use(CORS(origins))
	r.Get("/api/stops", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	r.Post("/auth/login", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	r.Post("/api/trip/create", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusOK) })
	h := r

	t.Run("same-origin without Origin header passes through", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/stops", nil)
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", rec.Code)
		}
		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "" {
			t.Fatalf("unexpected ACAO = %q", got)
		}
	})

	t.Run("allowed Capacitor preflight returns 204 with headers", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodOptions, "/auth/login", nil)
		req.Header.Set("Origin", "capacitor://localhost")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusNoContent {
			t.Fatalf("status = %d, want 204", rec.Code)
		}
		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "capacitor://localhost" {
			t.Fatalf("ACAO = %q, want capacitor://localhost", got)
		}
	})

	t.Run("disallowed preflight returns 403", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodOptions, "/auth/login", nil)
		req.Header.Set("Origin", "https://evil.example")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("status = %d, want 403", rec.Code)
		}
		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "" {
			t.Fatalf("unexpected ACAO = %q", got)
		}
	})

	t.Run("allowed cross-origin POST carries ACAO header", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodPost, "/api/trip/create", nil)
		req.Header.Set("Origin", "http://localhost")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", rec.Code)
		}
		if got := rec.Header().Get("Access-Control-Allow-Origin"); got != "http://localhost" {
			t.Fatalf("ACAO = %q, want http://localhost", got)
		}
	})
}
