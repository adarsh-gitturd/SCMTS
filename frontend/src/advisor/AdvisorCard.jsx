import { memo, useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { STATUS_INFO } from '../map/busIcons.js'
import { stopLabel } from '../trip/tripLogic.js'
import { cardView, clockHHMM, etaText, formatDistance, liveStatus, routeLabel } from './advisorLogic.js'

const STALE_CHECK_MS = 5000

const CROWDING_LABEL = {
  low: 'Low crowding',
  moderate: 'Moderate load',
  high: 'Crowded',
}

// Recommended bus + alternatives for the current trip result (state.result).
// liveTop = the top bus from useLiveBuses (or undefined); it only changes when that
// bus sends a new frame. The polite region holds only the result summary, so it is
// announced once per result, not on every live update.
function AdvisorCard({ tripState, routeNames, stopsById, liveTop, clockSkewMs = 0, onReset, onShowBus }) {
  const view = cardView(tripState)
  const result = tripState.result
  const top = view === 'result' ? result.recommendations[0] : null
  const others = view === 'result' ? result.recommendations.slice(1) : []

  return (
    <div className={view === 'none' ? undefined : 'advisor'}>
      <div aria-live="polite">
        {view === 'empty' && (
          <>
            <h2>No bus is available right now</h2>
            <p>Buses may be on a break or not on a route to your stop. Try again in a minute.</p>
          </>
        )}
        {top && (
          <>
            <h2>Recommended bus</h2>
            <p className="advisor__top">
              Bus {top.bus_id} · {routeLabel(routeNames, top.route_id)}
            </p>
            <p>Board at {stopLabel(stopsById, top.board_stop_id)}</p>
            <p>
              ETA{' '}
              {Number.isInteger(top.eta_low_min) && Number.isInteger(top.eta_high_min) && top.eta_high_min > top.eta_low_min
                ? `${top.eta_low_min}–${top.eta_high_min} min (90% AI)`
                : `${etaText(top.eta_minutes)}${top.eta_source === 'ml' ? ' (AI)' : ''}`}
              {Number.isInteger(top.ride_minutes) && top.ride_minutes > 0 ? ` · ~${top.ride_minutes} min ride` : ''},
              bus {formatDistance(top.distance_m)} away{' '}
              <span className="advisor__asof">(as of {clockHHMM(result.received_at)})</span>
            </p>
            {top.crowding && (
              <p>
                <span className={`crowding-pill crowding-pill--${top.crowding}`}>
                  {CROWDING_LABEL[top.crowding]}
                </span>
              </p>
            )}
          </>
        )}
      </div>

      {top && <BoardButton key={result.trip_id} tripId={result.trip_id} busId={top.bus_id} />}

      {top && <TopLive bus={liveTop} busId={top.bus_id} clockSkewMs={clockSkewMs} onShowBus={onShowBus} />}

      {others.length > 0 && (
        <>
          <h3>Other options</h3>
          <ol className="advisor__others">
            {others.map((r) => (
              <li key={`${r.rank}-${r.bus_id}`} value={r.rank}>
                Bus {r.bus_id} · {routeLabel(routeNames, r.route_id)} · board at {stopLabel(stopsById, r.board_stop_id)} ·
                ETA {etaText(r.eta_minutes)} · {formatDistance(r.distance_m)}
              </li>
            ))}
          </ol>
        </>
      )}

      {view !== 'none' && (
        <button type="button" className="link-button" onClick={onReset}>
          Start over
        </button>
      )}
    </div>
  )
}

// Current live status of the top bus. Ticks on its own so staleness shows even
// when no frames arrive. Only a status change is put in a (separate) live region.
function TopLive({ bus, busId, clockSkewMs = 0, onShowBus }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), STALE_CHECK_MS)
    return () => clearInterval(id)
  }, [])

  const live = liveStatus(bus, now + clockSkewMs, STATUS_INFO)

  return (
    <>
      <p className={`advisor__live advisor__live--${live.kind}`}>
        <span aria-hidden="true">{live.glyph} </span>
        Now: {live.text}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {live.kind === 'changed' ? `Bus ${busId}: ${live.text}` : ''}
      </p>
      <button type="button" className="link-button" onClick={() => onShowBus(busId)} disabled={!bus}>
        Show bus {busId} on map
      </button>
    </>
  )
}

function BoardButton({ tripId, busId }) {
  const [state, setState] = useState({ phase: 'idle', time: null, error: null })

  async function confirm() {
    if (state.phase === 'sending' || state.phase === 'done') return
    setState({ phase: 'sending', time: null, error: null })
    try {
      const data = await api.post(`/trip/${tripId}/board`, { bus_id: busId })
      const ts = data?.boarded_at ? Date.parse(data.boarded_at) : Date.now()
      setState({ phase: 'done', time: Number.isFinite(ts) ? ts : Date.now(), error: null })
    } catch (err) {
      if (err?.status === 409) {
        setState({ phase: 'done', time: Date.now(), error: null })
      } else if (err?.status !== 401) {
        setState({ phase: 'idle', time: null, error: 'Could not confirm boarding. Try again.' })
      }
    }
  }

  if (state.phase === 'done') {
    return (
      <p className="advisor__boarded" role="status">
        ✓ Boarded Shuttle #{busId} at {clockHHMM(state.time)}
      </p>
    )
  }

  return (
    <div className="advisor__board-wrap">
      <button type="button" className="btn-board" disabled={state.phase === 'sending'} onClick={confirm}>
        {state.phase === 'sending' ? 'Confirming…' : `I Boarded Shuttle #${busId}`}
      </button>
      {state.error && <p className="error">{state.error}</p>}
    </div>
  )
}

export default memo(AdvisorCard)
