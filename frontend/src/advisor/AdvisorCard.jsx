import { memo, useEffect, useState } from 'react'
import { api } from '../api/client.js'
import { STATUS_INFO } from '../map/busIcons.js'
import { hapticSuccess, hapticTap } from '../mobile/nativeBridge.js'
import { stopLabel } from '../trip/tripLogic.js'
import {
  cardView,
  clockHHMM,
  etaText,
  formatDistance,
  liveStatus,
  routeLabel,
  walkSummaryText,
} from './advisorLogic.js'

const STALE_CHECK_MS = 5000

const CROWDING_LABEL = {
  low: 'Seats open',
  moderate: 'Filling up',
  high: 'Crowded',
}

function EtaConfidenceBar({ etaMin, lowMin, highMin }) {
  if (!Number.isInteger(lowMin) || !Number.isInteger(highMin) || highMin <= lowMin) return null
  const scaleMax = Math.max(highMin + 2, 12)
  const leftPct = Math.max(0, Math.min(92, (lowMin / scaleMax) * 100))
  const widthPct = Math.max(8, Math.min(100 - leftPct, ((highMin - lowMin) / scaleMax) * 100))
  const pointPct = Math.max(leftPct, Math.min(leftPct + widthPct, ((etaMin ?? lowMin) / scaleMax) * 100))

  return (
    <div className="advisor__conf" aria-label={`90% arrival window between ${lowMin} and ${highMin} minutes`}>
      <div className="advisor__conf-head">
        <span>90% arrival window</span>
        <strong>
          {lowMin}–{highMin} min
        </strong>
      </div>
      <div className="advisor__conf-track" aria-hidden="true">
        <span className="advisor__conf-band" style={{ left: `${leftPct}%`, width: `${widthPct}%` }} />
        <span className="advisor__conf-dot" style={{ left: `${pointPct}%` }} />
      </div>
    </div>
  )
}

// Recommended bus + alternatives for the current trip result (state.result).
function AdvisorCard({
  tripState,
  destStopId = null,
  routeNames,
  stopsById,
  liveTop,
  clockSkewMs = 0,
  onReset,
  onShowBus,
}) {
  const view = cardView(tripState)
  const result = tripState.result
  const top = view === 'result' ? result.recommendations[0] : null
  const others = view === 'result' ? result.recommendations.slice(1) : []

  if (view === 'none') return null

  const heroEta =
    top && Number.isInteger(top.eta_low_min) && Number.isInteger(top.eta_high_min) && top.eta_high_min > top.eta_low_min
      ? `${top.eta_low_min}–${top.eta_high_min} min`
      : top
        ? etaText(top.eta_minutes)
        : ''

  return (
    <div className="advisor">
      <div aria-live="polite">
        {view === 'empty' && (
          <div className="advisor__empty">
            <h2>No shuttle available right now</h2>
            <p>Shuttles on this corridor may be on break. Please check again in a minute.</p>
          </div>
        )}
        {top && (
          <>
            <div className="advisor__header">
              <div>
                <h2>Best shuttle match</h2>
                <p className="advisor__top">
                  Shuttle #{top.bus_id} · {routeLabel(routeNames, top.route_id)}
                </p>
              </div>
              <div className="advisor__eta-badge">
                <span className="advisor__eta-main">{heroEta}</span>
                <span className="advisor__eta-sub">
                  {top.eta_source === 'ml' ? '90% AI ETA' : 'Live ETA'}
                </span>
              </div>
            </div>

            <div className="advisor__pills">
              <span className="advisor__pill advisor__pill--walk">
                🚶 {walkSummaryText(top.walk_distance_m)}
              </span>
              {Number.isInteger(top.ride_minutes) && top.ride_minutes > 0 && (
                <span className="advisor__pill">🚌 ~{top.ride_minutes} min ride</span>
              )}
              {top.crowding && (
                <span className={`crowding-pill crowding-pill--${top.crowding}`}>
                  <i className={`crowding-dot crowding-dot--${top.crowding}`} aria-hidden="true" />
                  {CROWDING_LABEL[top.crowding]}
                </span>
              )}
            </div>

            <EtaConfidenceBar etaMin={top.eta_minutes} lowMin={top.eta_low_min} highMin={top.eta_high_min} />

            {/* Vertical Transit Journey Timeline (Citymapper / Google Maps style) */}
            <ol className="journey-timeline" aria-label="Step-by-step shuttle journey">
              <li className="journey-step journey-step--walk">
                <span className="journey-step__rail" aria-hidden="true">
                  <span className="journey-step__node journey-step__node--origin" />
                  <span className="journey-step__line journey-step__line--dotted" />
                </span>
                <div className="journey-step__body">
                  <strong>{walkSummaryText(top.walk_distance_m)}</strong>
                  <span>Walk to boarding stop</span>
                </div>
              </li>
              <li className="journey-step journey-step--ride">
                <span className="journey-step__rail" aria-hidden="true">
                  <span className="journey-step__node journey-step__node--board" />
                  <span className="journey-step__line journey-step__line--solid" />
                </span>
                <div className="journey-step__body">
                  <strong>Board at {stopLabel(stopsById, top.board_stop_id)}</strong>
                  <span>
                    Shuttle #{top.bus_id} · {formatDistance(top.distance_m)} away
                    {Number.isInteger(top.ride_minutes) && top.ride_minutes > 0 ? ` · ~${top.ride_minutes} min ride` : ''}{' '}
                    ({clockHHMM(result.received_at)})
                  </span>
                </div>
              </li>
              <li className="journey-step journey-step--dest">
                <span className="journey-step__rail" aria-hidden="true">
                  <span className="journey-step__node journey-step__node--dest" />
                </span>
                <div className="journey-step__body">
                  <strong>{destStopId !== null ? stopLabel(stopsById, destStopId) : 'Destination stop'}</strong>
                  <span>{routeLabel(routeNames, top.route_id)}</span>
                </div>
              </li>
            </ol>
          </>
        )}
      </div>

      {top && <BoardButton key={result.trip_id} tripId={result.trip_id} busId={top.bus_id} />}

      {top && <TopLive bus={liveTop} busId={top.bus_id} clockSkewMs={clockSkewMs} onShowBus={onShowBus} />}

      {others.length > 0 && (
        <div className="advisor__others-wrap">
          <h3>Alternative shuttles</h3>
          <ol className="advisor__others">
            {others.map((r) => (
              <li key={`${r.rank}-${r.bus_id}`} value={r.rank}>
                <button
                  type="button"
                  className="advisor__alt-btn"
                  onClick={() => {
                    hapticTap('light')
                    onShowBus(r.bus_id)
                  }}
                >
                  <span className="advisor__alt-title">
                    Shuttle #{r.bus_id} · {routeLabel(routeNames, r.route_id)}
                  </span>
                  <span className="advisor__alt-meta">
                    Board {stopLabel(stopsById, r.board_stop_id)} ({walkSummaryText(r.walk_distance_m)}) · ETA {etaText(r.eta_minutes)} · {formatDistance(r.distance_m)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="advisor__footer">
        <button
          type="button"
          className="link-button"
          onClick={() => {
            hapticTap('light')
            onReset()
          }}
        >
          Clear &amp; start over
        </button>
      </div>
    </div>
  )
}

function TopLive({ bus, busId, clockSkewMs = 0, onShowBus }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), STALE_CHECK_MS)
    return () => clearInterval(id)
  }, [])

  const live = liveStatus(bus, now + clockSkewMs, STATUS_INFO)

  return (
    <div className="advisor__live-row">
      <p className={`advisor__live advisor__live--${live.kind}`}>
        <span aria-hidden="true">{live.glyph} </span>
        {live.text}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {live.kind === 'changed' ? `Bus ${busId}: ${live.text}` : ''}
      </p>
      <button
        type="button"
        className="advisor__focus-btn"
        onClick={() => {
          hapticTap('light')
          onShowBus(busId)
        }}
        disabled={!bus}
      >
        Track on map
      </button>
    </div>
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
      hapticSuccess()
      setState({ phase: 'done', time: Number.isFinite(ts) ? ts : Date.now(), error: null })
    } catch (err) {
      if (err?.status === 409) {
        hapticSuccess()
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
        {state.phase === 'sending' ? 'Confirming…' : `✓ I Boarded Shuttle #${busId}`}
      </button>
      {state.error && <p className="error">{state.error}</p>}
    </div>
  )
}

export default memo(AdvisorCard)
