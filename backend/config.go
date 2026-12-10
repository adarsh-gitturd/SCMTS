package main

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"time"
	_ "time/tzdata" // CAMPUS_TZ works without OS zone files
)

// Config holds settings read from environment variables.
type Config struct {
	DBHost        string
	DBPort        string
	DBUser        string
	DBPassword    string
	DBName        string
	DBTLS         string // DB_TLS: optional ("true", "skip-verify", "preferred") for managed cloud MySQL
	Port          string
	JWTSecret     string
	CampusLoc     *time.Location // CAMPUS_TZ, default Asia/Kolkata
	ETAModelPath  string         // ETA_MODEL_PATH, optional Phase 5 ML model JSON
	StaticDir     string         // STATIC_DIR, optional path to compiled frontend/dist for single-container deploy
	HubMaxClients int            // HUB_MAX_CLIENTS, default 200 (raise to 5000+ for campus production)
}

func loadConfig() (Config, error) {
	maxClients := 200
	if raw := os.Getenv("HUB_MAX_CLIENTS"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n <= 0 {
			return Config{}, fmt.Errorf("HUB_MAX_CLIENTS %q must be a positive integer", raw)
		}
		maxClients = n
	}

	cfg := Config{
		DBHost:        getEnv("DB_HOST", "127.0.0.1"),
		DBPort:        getEnv("DB_PORT", "3306"),
		DBUser:        os.Getenv("DB_USER"),
		DBPassword:    os.Getenv("DB_PASSWORD"),
		DBName:        getEnv("DB_NAME", "scmts"),
		DBTLS:         os.Getenv("DB_TLS"),
		Port:          getEnv("PORT", "8080"),
		JWTSecret:     os.Getenv("JWT_SECRET"),
		ETAModelPath:  os.Getenv("ETA_MODEL_PATH"),
		StaticDir:     os.Getenv("STATIC_DIR"),
		HubMaxClients: maxClients,
	}
	if cfg.DBUser == "" {
		return Config{}, errors.New("DB_USER is required")
	}
	if cfg.JWTSecret == "" {
		return Config{}, errors.New("JWT_SECRET is required")
	}
	tz := getEnv("CAMPUS_TZ", "Asia/Kolkata")
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return Config{}, fmt.Errorf("CAMPUS_TZ %q is not a valid time zone: %w", tz, err)
	}
	cfg.CampusLoc = loc
	return cfg, nil
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
