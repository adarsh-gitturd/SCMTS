import { Fragment, memo } from 'react'
import { CircleMarker, Polyline, Popup } from 'react-leaflet'

const STOP = { color: '#1e293b', weight: 2, fillColor: '#ffffff', fillOpacity: 1 }
const SELECTED_STOP = { color: '#ea580c', weight: 3, fillColor: '#fed7aa', fillOpacity: 1 }

const ROUTE_COLORS = ['#2563eb', '#7c3aed', '#0d9488', '#db2777', '#d97706', '#0284c7']

function routeColor(id) {
  return ROUTE_COLORS[Math.abs((id ?? 1) - 1) % ROUTE_COLORS.length]
}

function validPath(path) {
  return (
    Array.isArray(path) &&
    path.length >= 2 &&
    path.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
  )
}

// Stops and route lines (D1). Uses road-snapped route.path when present, falling
// back to straight stop-to-stop lines. Memoized: props are loaded once, so bus
// updates never re-render this; only a new selected (destination) stop does.
function StaticLayer({ routes, stops, selectedStopId }) {
  const byId = new Map(stops.map((s) => [s.id, s]))

  const lines = routes
    .map((r) => {
      const points = validPath(r.path)
        ? r.path
        : [...(r.stops ?? [])]
            .sort((a, b) => a.order - b.order)
            .map((rs) => byId.get(rs.stop_id))
            .filter(Boolean)
            .map((s) => [s.lat, s.lng])
      return { id: r.id, name: r.name, color: routeColor(r.id), points }
    })
    .filter((l) => l.points.length >= 2)

  return (
    <>
      {lines.map((l) => (
        <Fragment key={l.id}>
          <Polyline positions={l.points} pathOptions={{ color: '#ffffff', weight: 7, opacity: 0.75 }} interactive={false} />
          <Polyline positions={l.points} pathOptions={{ color: l.color, weight: 4, opacity: 0.85 }}>
            <Popup>
              <strong>{l.name}</strong>
            </Popup>
          </Polyline>
        </Fragment>
      ))}
      {stops.map((s) => (
        <CircleMarker
          key={s.id}
          center={[s.lat, s.lng]}
          radius={s.id === selectedStopId ? 9 : 5.5}
          pathOptions={s.id === selectedStopId ? SELECTED_STOP : STOP}
        >
          <Popup>
            <strong>{s.name}</strong>
          </Popup>
        </CircleMarker>
      ))}
    </>
  )
}

export default memo(StaticLayer)
