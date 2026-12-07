# SCMTS – Smart Campus Mobility Transportation System

A campus bus tracking, recommendation, and analytics platform for **students**, **drivers**, and **admins**.

- **Frontend:** React 19 + Vite + Leaflet (`frontend/`)
- **Backend:** Go + `chi` + `database/sql` (`backend/`)
- **Database:** MySQL 8.0.16+ (`db/schema.sql`, `db/seed.sql`)
- **Real-time:** REST over HTTPS + WebSocket live bus feed (`/ws/buses`)
- **AI / ETA:** Pure-Go Ridge regression trainer & predictor (`backend/eta/`, `cmd/exporttrips`, `cmd/traineta`) with automatic rule-based fallback

## Quick Start

1. **Create and seed the database** (MySQL 8.0.16+):
   ```sh
   mysql -u <db-user> -p -e "CREATE DATABASE IF NOT EXISTS scmts CHARACTER SET utf8mb4"
   mysql -u <db-user> -p scmts < db/schema.sql
   mysql -u <db-user> -p scmts < db/seed_vit.sql   # VIT Vellore campus (12 stops, 4 road-snapped routes, 6 buses)
   # (Or use db/seed.sql for the generic 4-bus sample campus)
   ```
2. **Configure backend environment:**
   Copy `backend/.env.example` to `backend/.env` and set `DB_USER`, `DB_PASS`, `JWT_SECRET` (32+ chars), and `ALLOWED_ORIGINS=http://localhost:5173`.
   Optional: set `ETA_MODEL_PATH=/path/to/eta_model.json` to enable ML-refined ETA predictions.
3. **Start the backend:**
   ```sh
   cd backend
   set -a; source .env; set +a
   go run .
   ```
4. **Create admin / driver accounts (first time):**
   ```sh
   cd backend && set -a; source .env; set +a
   go run ./cmd/seeduser -name Admin -email admin@campus.edu -password <pw> -role admin
   go run ./cmd/seeduser -name Ravi  -email driver@campus.edu -password <pw> -role driver
   ```
   Assign drivers to buses via the Admin UI at `http://localhost:5173/admin/buses`.
5. **Start the GPS simulator (for demos):**
   ```sh
   cd backend && set -a; source .env; set +a
   go run ./cmd/gpssim
   ```
6. **Start the frontend:**
   ```sh
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`.

## Phase 5 AI Pipeline (Optional)

```sh
cd backend && set -a; source .env; set +a
# 1. Generate synthetic trip data (if needed for training/demos)
go run ./cmd/gentrips -yes
# 2. Export completed timed trips to CSV (no PII)
go run ./cmd/exporttrips -out /tmp/trips.csv
# 3. Train Ridge regression ETA model and evaluate holdout MAE/RMSE
go run ./cmd/traineta -in /tmp/trips.csv -out eta_model.json
# 4. Serve ML predictions from Go (falls back to rule-based ETA automatically)
ETA_MODEL_PATH=eta_model.json go run .
```

## Tests & Checks

```sh
# Backend unit tests
cd backend && go test ./...

# Frontend lint, production build, and pure-logic self-checks
cd frontend && npm run lint && npm run build
for f in src/**/*.check.js; do node "$f"; done
```

## Documentation

- [docs/SPEC.md](docs/SPEC.md) — Features, roles, D1/D2/D3 data stores, DFD summary
- [docs/API.md](docs/API.md) — Full HTTP & WebSocket API specification
- [docs/TASKS.md](docs/TASKS.md) — Phase-by-phase task checklist
- [docs/EXPLAINED.md](docs/EXPLAINED.md) — Complete beginner-friendly walkthrough of the codebase
