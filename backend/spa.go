package main

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// spaHandler serves compiled frontend assets from dir and falls back to
// index.html for client-side React Router routes (/login, /driver, /admin/*).
// Unknown /api, /auth, /ws, and /health paths return 404 JSON/not-found instead
// of HTML so API clients never misread an HTML page as a response.
func spaHandler(dir string) http.Handler {
	absDir, err := filepath.Abs(dir)
	if err != nil {
		absDir = filepath.Clean(dir)
	}
	indexPath := filepath.Join(absDir, "index.html")

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.NotFound(w, r)
			return
		}

		clean := path.Clean("/" + r.URL.Path)
		if clean == "/api" || strings.HasPrefix(clean, "/api/") ||
			clean == "/auth" || strings.HasPrefix(clean, "/auth/") ||
			clean == "/ws" || strings.HasPrefix(clean, "/ws/") {
			http.NotFound(w, r)
			return
		}

		rel := strings.TrimPrefix(clean, "/")
		target := filepath.Join(absDir, filepath.FromSlash(rel))
		// Guard against any path escape outside absDir.
		if target != absDir && !strings.HasPrefix(target, absDir+string(os.PathSeparator)) {
			http.NotFound(w, r)
			return
		}

		if info, err := os.Stat(target); err == nil && !info.IsDir() {
			if strings.HasPrefix(clean, "/assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
			http.ServeFile(w, r, target)
			return
		}

		w.Header().Set("Cache-Control", "no-cache")
		http.ServeFile(w, r, indexPath)
	})
}
