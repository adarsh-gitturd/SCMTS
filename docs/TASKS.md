# SCMTS Tasks
One task = one fresh Claude session. Tick when done and committed.

## Phase 1 – Assessment
- [x] 1.1 Write docs/SPEC.md (features per role, D1/D2/D3, MVP scope)
- [x] 1.2 Decide MVP cut line (list what is NOT in MVP)

## Phase 2 – Design
- [x] 2.1 Design db/schema.sql (routes, stops, route_stops, buses, bus_live, trips, users)
- [x] 2.2 Write docs/API.md (endpoint list with request/response JSON)
- [x] 2.3 Create folder structure (frontend/, backend/, db/, docs/)
- [x] 2.4 Finish admin dashboard DFD (Level 1)

## Phase 3 – MVP
### Backend + DB
- [x] 3.1 Go project skeleton, config via env vars, MySQL connection
- [x] 3.2 Run schema + seed data (3 routes, 10 stops, 4 buses)
- [x] 3.3 GET /routes and GET /stops
- [x] 3.4 GET /buses (reads D2)
- [x] 3.5 POST /trip/create (insert into D3, return ranked buses, nearest-bus logic)
- [x] 3.6 PATCH /trip/{id}/complete (rating + end time)
- [x] 3.7 Basic auth with roles (student/driver/admin)
  - [x] login + tokens: auth package, POST /auth/login, JWT_SECRET check, cmd/seeduser
  - [x] wrap /api routes in auth middleware (/health stays public), RequireRole, user id from token
  - [x] Set MySQL session time zone to UTC in db.go (then simplify buses.go timestamp handling)
### GPS + real time
- [x] 3.8 GPS simulator script: moves buses along a route, updates D2 every 3s
- [x] 3.9 WebSocket endpoint broadcasting bus positions (/ws/buses: student, admin; /ws/driver: driver)
  - [x] 3.9-A ticket system: wsticket package, POST /api/ws-ticket (student, admin, driver)
  - [x] 3.9-B GET /ws/buses live feed: hub package (one shared poller), ticket + Origin check,
        route mounted outside the request logger so the ticket is never logged
  - [x] 3.9-C WS /ws/driver (driver GPS over WebSocket)
  - [x] 3.9-D ranking skips buses on break (out_of_service and break excluded, delayed eligible)
### Student UI
- [x] 3.10 React skeleton + routing + API helper (Vite + react-router-dom, login, sessionStorage auth)
- [x] 3.11 Live map with bus markers (Leaflet + OpenStreetMap)
- [x] 3.12 Destination picker + call POST /trip/create
- [x] 3.13 Advisor card + nearby buses list
- [x] 3.14 Alerts strip
  - alerts table / GET /alerts unused in MVP; revisit after MVP
- [x] 3.15 Trip history + rating form
  - [x] 3.15-A GET /trips
  - [x] 3.15-B history + rating UI
### Driver UI
- [x] 3.16 Show assigned route (GET /driver/route: role driver)
  - [x] 3.16-A GET /driver/route
  - [x] 3.16-B driver route page
- [x] 3.17 Send GPS + status updates (driver endpoints: role driver)
  - [x] 3.17-A driver location + status endpoints
  - [x] 3.17-B driver controls UI
- [x] 3.18 Log passenger count (POST /driver/passengers: role driver)
  - [x] 3.18-A POST /driver/passengers
  - [x] 3.18-B passenger count form
### Admin UI
- [x] 3.19 CRUD routes, stops, and buses (writes D1; /admin/*: role admin)
  - [x] 3.19-A admin stops CRUD
  - [x] 3.19-B admin routes CRUD
  - [x] 3.19-C admin pages
  - [x] 3.19-D admin buses CRUD (backend + React page)
- [x] 3.20 Fleet overview (reads D2; GET /admin/fleet: role admin)
  - [x] 3.20-A GET /admin/fleet
  - [x] 3.20-B fleet overview page
- [x] P1 lazy-load admin pages

## Phase 4 – Pre-AI data
- [x] 4.1 context columns on trips (hour, weekday, predicted ETA, bus status at start, passengers; delay is derived later from ended_at - started_at)
- [x] 4.2 Admin analytics queries (busiest routes, average delay; /admin/analytics/*: role admin)
  - [x] 4.2-A analytics endpoints
- [x] 4.3 Analytics page in admin UI
- [x] 4.4 Script to generate extra synthetic trip data

## Phase 5 – AI (only after MVP is stable)
- [x] 5.1 Export trip data to CSV for training (`cmd/exporttrips`)
- [x] 5.2 ETA prediction model (Ridge regression in `backend/eta` + `cmd/traineta`)
- [x] 5.3 Serve predictions from Go (`ETA_MODEL_PATH`, keeps rule-based logic as fallback)
- [x] 5.4 Demand prediction (intent-to-boarding ablation in `backend/demand`)

## Phase 6 – Ground-Truth Telemetry & Topological Ranking
- [x] 6.1 Schema & migration (`stop_arrivals` + `trips.boarded_at` / `boarded_bus_id`)
- [x] 6.2 Automated GPS stop-geofence arrival & dwell detector (`backend/geofence`)
- [x] 6.3 Directed along-route polyline projection + crowding indicator (`backend/ranking`)
- [x] 6.4 1-tap student boarding confirmation (`POST /api/trip/{id}/board` + Advisor UI)

## Phase 7 – Research-Grade AI Suite (Novelties 1–5)
- [x] 7.1 Baseline-first chronological evaluator (`B0`/`B1`/`M1`/`M2`) & small-fleet learning curves (`backend/eta/eval.go`, `cmd/evaleta`)
- [x] 7.2 Split Conformal Prediction 90% uncertainty intervals (`eta_low_min`/`eta_high_min` + Advisor UI)
- [x] 7.3 Self-evaluating online Trust Gate with automatic fallback + `GET /api/admin/ai/status`
- [x] 7.4 Intent-to-boarding conversion & pre-trip demand ablation (`backend/demand`)

## Mobile App – Capacitor (Android + iOS) & Mobile-First Student / Driver UI
- [x] M.1 Capacitor v8 setup (`frontend/capacitor.config.json`, `frontend/android/`, `frontend/ios/`, PWA `manifest.webmanifest`) with native permissions for fine/background location & Android Foreground Service
- [x] M.2 Backend CORS & `capacitor://localhost` / `http://localhost` WebSocket origin support (`backend/handlers/cors.go`, `backend/handlers/ws.go`)
- [x] M.3 Native platform & GPS/haptics bridge (`frontend/src/mobile/platform.js`, `nativeBridge.js`) with Background Geolocation Foreground Service for Driver shifts and persistent mobile auth storage
- [x] M.4 Mobile-first Student UI: edge-to-edge 3D VIT map, draggable multi-snap `BottomSheet`, floating quick-action map FABs, 1-tap VIT destination chips, walk-time badges, and `MobileTabBar`
- [x] M.5 Mobile-first Driver Cockpit: high-contrast shuttle banner, `GPS & Load` / `Stops & Map` tabs (preserving active GPS watch), and zero-typing `+/-` passenger stepper & load presets

## Phase 8 – Admin Digital Twin Workbench (`/admin/twin`)
- [x] 8.1 Pure-Go What-If transit simulation engine (`backend/twin/simulate.go`, `simulate_test.go`)
- [x] 8.2 `POST /api/admin/twin/simulate` endpoint with live fleet, road-snapped route lengths, and 30-day stop demand hotspots (`backend/handlers/admin_twin.go`)
- [x] 8.3 Lazy-loaded `/admin/twin` 3D Campus Digital Twin Workbench (`AdminTwinPage.jsx`, `twinLogic.js`, `twinLogic.check.js`) with What-If simulator, live AI Trust Gate monitor, and demand hotspots

## Phase 9 – IEEE Research Benchmarks & Tier-1 Literature Upgrades
- [x] 9.1 Asymmetric Sliding-Window Adaptive Conformal ETA (`backend/eta/conformal.go`, `conformal_test.go`) with PICP, MPIW, Winkler Score & Early-Miss Rate (fixing P15 IEEE TPAMI shift collapse)
- [x] 9.2 5-Split Expanding Time Series Split (TSS), scale-free MASE, Log-MAD outlier filtering & Online Trust Gate ±20%/+4.5m Disruption Stress-Test (`backend/eta/eval.go`, `cmd/evaleta`)
- [x] 9.3 Monte Carlo Label-Noise Robustness Audit (0–30% missed taps) on smart-card-free demand ablation (`backend/demand/demand.go`)
- [x] 9.4 Auto-calibrating Digital Twin speeds & dwells from geofenced `stop_arrivals` (`backend/twin/simulate.go`, `backend/handlers/admin_twin.go`)
- [x] 9.5 External real-world AVL validation on Horn et al.'s CC BY 4.0 Zenodo 15839004 bus archive (`backend/cmd/phase9bench`, `docs/PHASE9_BENCHMARKS.md`) & `/research` interactive showcase page
