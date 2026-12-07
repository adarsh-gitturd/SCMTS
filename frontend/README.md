# SCMTS Frontend

React 19 + Vite + Leaflet single-page application for the Smart Campus Mobility Transportation System.

## Commands

```sh
npm install      # install dependencies
npm run dev      # start dev server on http://localhost:5173 (proxies /api, /auth, /ws to :8080)
npm run build    # production build to dist/
npm run lint     # run oxlint
```

Run pure-logic self-checks with Node:
```sh
for f in src/**/*.check.js; do node "$f"; done
```

## Structure

- `src/api/` — shared `fetch` client and error handling
- `src/auth/` — JWT session management and route guards
- `src/pages/` — login and student home page
- `src/map/` — live Leaflet map and `/ws/buses` WebSocket hook (with server-clock skew adjustment)
- `src/trip/`, `src/advisor/`, `src/alerts/`, `src/history/` — student trip request, advisor card, alerts strip, and rating history
- `src/driver/` — driver shift, GPS broadcast, status, and passenger count UI
- `src/admin/` — lazy-loaded admin pages for stops, routes, buses, fleet overview, and analytics
