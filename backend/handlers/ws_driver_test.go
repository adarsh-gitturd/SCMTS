package handlers

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"scmts/backend/wsticket"
)

func TestDriverFeedAuthAndOriginChecks(t *testing.T) {
	store := wsticket.New()
	origins := []string{"http://localhost:5173"}
	h := DriverFeed(store, nil, origins)

	t.Run("rejects disallowed origin", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/ws/driver?ticket=abc", nil)
		req.Header.Set("Origin", "https://evil.example")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403, got %d", rec.Code)
		}
	})

	t.Run("rejects missing or invalid ticket", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/ws/driver?ticket=bad", nil)
		req.Header.Set("Origin", "http://localhost:5173")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401, got %d", rec.Code)
		}
	})

	t.Run("rejects non-driver ticket role", func(t *testing.T) {
		tk, err := store.Issue(7, "student")
		if err != nil {
			t.Fatalf("issue ticket: %v", err)
		}
		req := httptest.NewRequest(http.MethodGet, "/ws/driver?ticket="+tk, nil)
		req.Header.Set("Origin", "http://localhost:5173")
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("expected 403 for student role, got %d", rec.Code)
		}
	})
}
