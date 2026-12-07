import { memo } from 'react'
import { Marker, Popup } from 'react-leaflet'
import { STATUS_INFO, busIcon } from './busIcons.js'

// Memoized: re-renders only when this bus's data or staleness changes. react-leaflet
// moves the existing marker (setLatLng) instead of re-creating it.
// highlight = top recommended bus of the current trip.
// onMarker(bus_id, marker | null) registers the Leaflet marker (used to open its popup).
function BusMarker({ bus, stale, highlight = false, onMarker }) {
  const info = STATUS_INFO[bus.status] ?? STATUS_INFO.unknown
  const label = `Bus ${bus.bus_id}: ${info.label}${stale ? ' (stale)' : ''}${highlight ? ', recommended' : ''}`

  return (
    <Marker
      ref={onMarker ? (m) => onMarker(bus.bus_id, m) : undefined}
      position={[bus.lat, bus.lng]}
      icon={busIcon(bus.status, stale, highlight, bus.bus_id)}
      zIndexOffset={highlight ? 1000 : 0}
      title={label}
      alt={label}
    >
      <Popup>
        <div className="bus-popup">
          <div className="bus-popup__head">
            <strong>Shuttle #{bus.bus_id}</strong>
            <span className={`status-pill status-pill--${bus.status}`}>{info.label}</span>
          </div>
          {stale && <div className="bus-popup__stale">Not reporting recently</div>}
          <div className="bus-popup__meta">
            <span>Speed: {bus.speed === null ? 'n/a' : `${Math.round(bus.speed)} km/h`}</span>
            <span>Updated: {new Date(bus.ts).toLocaleTimeString()}</span>
          </div>
        </div>
      </Popup>
    </Marker>
  )
}

export default memo(BusMarker)
