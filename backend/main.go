package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"scmts/backend/auth"
	"scmts/backend/eta"
	"scmts/backend/geofence"
	"scmts/backend/handlers"
	"scmts/backend/hub"
	"scmts/backend/wsticket"
)

func main() {
	cfg, err := loadConfig()
	if err != nil {
		log.Fatalf("config: %v", err)
	}
	if err := auth.SetSecret(cfg.JWTSecret); err != nil {
		log.Fatalf("config: %v", err)
	}
	origins, err := handlers.ParseOrigins(os.Getenv("ALLOWED_ORIGINS"))
	if err != nil {
		log.Fatalf("config: %v", err)
	}

	db, err := openDB(cfg)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer db.Close()

	// Optional Phase 5 ML ETA model. Failure to load logs a warning and falls
	// back to rule-based ETAs so trip recommendations never break.
	var etaModel *eta.Model
	if cfg.ETAModelPath != "" {
		m, err := eta.LoadFile(cfg.ETAModelPath)
		if err != nil {
			log.Printf("eta model: load %q failed (using rule-based fallback): %v", cfg.ETAModelPath, err)
		} else {
			etaModel = m
			log.Printf("eta model: loaded %q (%d samples, val MAE %.2f min)", cfg.ETAModelPath, m.SampleCount, m.ValMAE)
		}
	}

	// Online Trust Gate for Phase 7 self-evaluating ETA fallback.
	trustGate := eta.NewTrustGate(0.15, 0.05, 5)

	// WebSocket tickets; the cleanup goroutine stops when ticketCtx is cancelled.
	tickets := wsticket.New()
	ticketCtx, stopTickets := context.WithCancel(context.Background())
	defer stopTickets()
	go tickets.Run(ticketCtx, time.Minute)

	// Live bus feed; the hub goroutine stops when hubCtx is cancelled.
	busHub := hub.New(hub.LoadBuses(db), time.Second, cfg.HubMaxClients)
	hubCtx, stopHub := context.WithCancel(context.Background())
	defer stopHub()
	go busHub.Run(hubCtx)

	// Automated stop-geofence arrival & dwell detector (Phase 6 ground truth).
	geoCtx, stopGeo := context.WithCancel(context.Background())
	defer stopGeo()
	go geofence.RunMonitor(geoCtx, db, 3*time.Second)

	login, err := handlers.Login(db)
	if err != nil {
		log.Fatalf("auth: %v", err)
	}

	r := chi.NewRouter()
	r.Use(handlers.CORS(origins))

	// No request logger here: the URL carries a one-time ticket.
	r.With(middleware.Recoverer).Get("/ws/buses", handlers.BusFeed(tickets, busHub, origins))
	r.With(middleware.Recoverer).Get("/ws/driver", handlers.DriverFeed(tickets, db, origins))

	r.Group(func(r chi.Router) {
		r.Use(middleware.Logger)
		r.Use(middleware.Recoverer)
		r.Get("/health", healthHandler(db))
		r.Post("/auth/login", login)
		r.Post("/auth/guest", handlers.GuestLogin(db))

		r.Route("/api", func(api chi.Router) {
			api.Use(auth.Middleware)

			// Any logged-in user.
			api.Get("/routes", handlers.ListRoutes(db))
			api.Get("/stops", handlers.ListStops(db))
			api.Get("/buses", handlers.ListBuses(db))

			student := api.With(auth.RequireRole("student"))
			student.Post("/trip/create", handlers.CreateTrip(db, cfg.CampusLoc, etaModel, trustGate))
			student.Post("/trip/{id}/board", handlers.BoardTrip(db))
			student.Patch("/trip/{id}/complete", handlers.CompleteTrip(db))
			student.Get("/trips", handlers.ListTrips(db))

			driver := api.With(auth.RequireRole("driver"))
			driver.Get("/driver/route", handlers.DriverRoute(db))
			driver.Post("/driver/location", handlers.DriverLocation(db))
			driver.Patch("/driver/status", handlers.DriverStatus(db))
			driver.Post("/driver/passengers", handlers.DriverPassengers(db))

			admin := api.With(auth.RequireRole("admin"))
			admin.Post("/admin/stops", handlers.AdminCreateStop(db))
			admin.Put("/admin/stops/{id}", handlers.AdminUpdateStop(db))
			admin.Delete("/admin/stops/{id}", handlers.AdminDeleteStop(db))
			admin.Post("/admin/routes", handlers.AdminCreateRoute(db))
			admin.Put("/admin/routes/{id}", handlers.AdminUpdateRoute(db))
			admin.Delete("/admin/routes/{id}", handlers.AdminDeleteRoute(db))
			admin.Get("/admin/buses", handlers.AdminListBuses(db))
			admin.Post("/admin/buses", handlers.AdminCreateBus(db))
			admin.Put("/admin/buses/{id}", handlers.AdminUpdateBus(db))
			admin.Delete("/admin/buses/{id}", handlers.AdminDeleteBus(db))
			admin.Get("/admin/fleet", handlers.AdminFleet(db))
			admin.Get("/admin/analytics/routes", handlers.AdminAnalyticsRoutes(db, cfg.CampusLoc))
			admin.Get("/admin/analytics/demand", handlers.AdminAnalyticsDemand(db, cfg.CampusLoc))
			admin.Get("/admin/ai/status", handlers.AdminAIStatus(etaModel, trustGate))
			admin.Post("/admin/twin/simulate", handlers.AdminTwinSimulate(db))

			api.With(auth.RequireRole("student", "admin", "driver")).Post("/ws-ticket", handlers.IssueWSTicket(tickets))
		})

		if cfg.StaticDir != "" {
			log.Printf("spa: serving static frontend from %q", cfg.StaticDir)
			r.Handle("/*", spaHandler(cfg.StaticDir))
		}
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           r,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		log.Printf("listening on :%s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop

	log.Println("shutting down")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		log.Printf("shutdown: %v", err)
	}
	// Shutdown ignores hijacked (WebSocket) connections: stop the hub, which
	// closes every client, then wait for the handlers to finish.
	stopHub()
	stopGeo()
	if err := busHub.Wait(ctx); err != nil {
		log.Printf("shutdown: websockets: %v", err)
	}
	stopTickets()
}
