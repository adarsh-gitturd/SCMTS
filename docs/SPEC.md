# SCMTS Spec – Smart Campus Mobility Transportation System

## Purpose
Help campus students pick the best bus for a trip using live bus positions, destination
and (later) traffic. Drivers feed live data; admins manage routes and review analytics.
Rule-based logic first; AI refines predictions in Phase 5 and never replaces the fallback.

## Roles
- Student: sets destination, sees buses, gets recommendation, alerts, rates trips
- Driver: sees assigned route, broadcasts GPS, reports status, logs passengers
- Admin: manages routes/stops/buses, views fleet and analytics

## External entities
- GPS sensor / driver phone (location source)
- Map/traffic API (third party, later phase; start with Leaflet + OpenStreetMap)

## Data stores
| Store | Content | Behavior |
|---|---|---|
| D1 routes & stops | routes, stops, route-stop order, buses | Static. Admin writes; student/driver read |
| D2 live bus data | lat, lng, speed, status, updated_at per bus | Overwritten every few seconds by driver; student/admin read |
| D3 trip history | trips, ratings, passenger counts | Append-only. Student and driver write; admin (and later AI) read |

D3 trip context (set once in the trip INSERT, NULL on trips created before task 4.1):
start_hour (0-23) and start_weekday (ISO, 1=Mon..7=Sun) in campus local time (CAMPUS_TZ,
default Asia/Kolkata), from the DB clock at trip start; predicted_eta_min, bus_status_at_start
and passengers_logged (latest passenger log for that bus within 30 minutes) only when a bus
was recommended. No delay column: duration is ended_at - started_at.

D3 synthetic data (task 4.4, backend/cmd/gentrips): extra trips for analytics and AI work.
They belong only to synthetic students (role student, email synthetic-NN@synthetic.invalid,
a password hash nothing can match), which is the only marker. Their delays, ETAs, ratings and
passenger counts are generated from the documented model in cmd/gentrips/gen.go and must not
be treated as real measurements. Their predicted_eta_min is a whole-trip ETA (board to
destination), unlike real trips, where it is the bus's ETA to the boarding stop. Remove them
(for example before a real demo) with `go run ./cmd/gentrips -delete -yes`: it deletes those
students' trips, then the students, in one transaction, never by date, route or id.

## Features

### Student (MVP)
- Live map with buses and stops
- Destination picker with saved places
- Advisor card: recommended bus + ETA
- Nearby buses list
- Alerts strip (delay, arrival)
- Trip history with rating/feedback

### Driver
- Show assigned route at shift start
- Broadcast GPS continuously (retry if offline)
- Report status: on_route, delayed, break, out_of_service
- Log passenger count

### Admin
- CRUD routes, stops, buses (writes D1)
- Fleet overview (reads D2)
- Analytics from trip history (reads D3)
(Admin DFD not finished; processes above are the working assumption.)

## DFD summary

### Level 0
One process (smart campus transport system) with entities: Student, Driver app,
Map/traffic API, Admin.

### Student Level 1
1.0 Set trip | 2.0 Track buses (reads D2, runs continuously) | 3.0 AI advisor
4.0 Show map (D1 + D2) | 5.0 Send alerts (reads D2) | 6.0 Log trips (D3)
- 3.0 Level 2: 3.1 find candidates, 3.2 calculate ETA, 3.3 rank buses, 3.4 package result
- 6.0 fires twice: trip start (INSERT) and trip end (UPDATE with rating)

### Driver Level 1
1.0 Broadcast GPS (writes D2) | 2.0 Report status (writes D2)
3.0 Show route (reads D1) | 4.0 Log passengers (writes D3)
- 1.0 Level 2: 1.1 read GPS fix, 1.2 filter readings, 1.3 build update, 1.4 send + save

### Admin Level 1
- **1.0 Manage Transit Network (CRUD):** Admin creates/updates/deletes stops, routes, ordered `route_stops`, and buses/driver assignments → writes **D1** (`stops`, `routes`, `route_stops`, `buses`).
- **2.0 Monitor Live Fleet:** Reads **D1** (bus & route metadata) + **D2** (`bus_live` via `/api/admin/fleet` and `/ws/buses`) → displays real-time bus status, position, driver, and telemetry freshness.
- **3.0 Analyze Historical Demand & Delays:** Reads **D1** + **D3** (`trips`, `stop_arrivals`) → computes per-route trip counts, average ratings, delays, and weekday×hour demand heatmaps (`/api/admin/analytics/*`).
- **4.0 Run Digital Twin What-If Simulation:** Admin inputs hypothetical interventions (shuttle breakdowns, extra shuttles, corridor delay injection, demand multiplier) → reads **D1** (road-snapped route lengths) + **D2** (live fleet) + **D3** (30-day stop demand & geofence `stop_arrivals` auto-calibration) → outputs baseline vs. scenario wait time, headway, load ratio, and crowding risk (`/api/admin/twin/simulate`).
- **5.0 Monitor AI Trust Gate & Conformal Model:** Reads in-memory `eta.Model` metadata & per-route EWMA `TrustGate` state (`/api/admin/ai/status`) → displays holdout MAE/RMSE, 90% conformal quantiles, and automatic ML-to-rule fallback status.

```mermaid
flowchart LR
    Admin([Admin]) --> P1["1.0 Manage Transit Network"]
    Admin --> P2["2.0 Monitor Live Fleet"]
    Admin --> P3["3.0 Analyze History & Demand"]
    Admin --> P4["4.0 Digital Twin What-If Sim"]
    Admin --> P5["5.0 Monitor AI Trust Gate"]

    P1 -->|"Write routes, stops, buses"| D1[(D1: Routes & Stops)]
    D1 --> P2
    D2[(D2: Live Bus Data)] --> P2
    D1 --> P3
    D3[(D3: Trip History & Geofence)] --> P3
    D1 --> P4
    D2 --> P4
    D3 -->|"30d demand + stop_arrivals calibration"| P4
    AI[(In-Memory ETA Model & EWMA Trust Gate)] --> P5

    P2 -->|"Fleet status & freshness"| Admin
    P3 -->|"Route KPIs & heatmap"| Admin
    P4 -->|"Baseline vs Scenario KPIs"| Admin
    P5 -->|"MAE, Conformal q90, Fallback state"| Admin
```

Key idea: drivers mostly WRITE to stores, students mostly READ, and admins govern D1 while synthesizing D1 + D2 + D3 into operational analytics and What-If Digital Twin decisions. Student "track buses" and driver "broadcast GPS" connect only through D2.

## Trip request flow
1. Student picks destination; React validates
2. POST /trip/create (HTTPS)
3. Go validates input and checks the destination stop exists (one DB transaction for 3-5)
4. Go reads D2 (live buses) and D1 (routes)
5. Advisor logic ranks candidates (lowest ETA first in MVP), then INSERTs the trip into D3
   with the top pick (NULL if none)
6. JSON response; React renders map, advisor card, bus list
7. WebSocket keeps bus positions fresh in the background
8. On completion: PATCH /trip/{id}/complete stores rating in D3

## Recommendation logic (MVP, rule-based)
1. Candidates: buses whose route passes near the student's origin and the destination
2. ETA: straight-line distance / average speed (Phase 5 replaces with learned ETA)
3. Rank: lowest ETA first; skip buses with status out_of_service or break (delayed stays eligible)
4. Return top 3

## Tech stack
React (frontend) | Go + chi + database/sql (backend) | MySQL | REST + WebSocket

## Phases
1 Assessment | 2 Design | 3 MVP (backend, DB, UIs, GPS simulator, live map, tracking)
4 Pre-AI data collection and analytics | 5 AI (ETA, demand, recommendations)
See docs/TASKS.md.

## Non-functional
- Position updates visible within ~3-5 seconds
- Driver app retries sends when offline
- HTTPS everywhere, parameterized SQL, role-based access
- Mobile-friendly UI, especially for drivers

## Not in MVP
Saved places (/places), alerts table and GET /alerts (MVP derives alerts in the frontend),
driver GPS over WebSocket (/ws/driver; MVP uses POST /driver/location), live third-party
traffic API.

## Out of scope (future)
Digital twin simulation, RFID/NFC boarding, payments, multi-campus support.
IoT note: the GPS source is the IoT layer; stop beacons and tap readers are extensions.
