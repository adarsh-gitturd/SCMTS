import { hapticTap, isCapacitorNative } from '../mobile/nativeBridge.js'
import { formatClock, SHIFT_STATUSES, statusLabel } from './shiftLogic.js'
import { useDriverShift } from './useDriverShift.js'

const PHASE_TEXT = {
  idle: 'GPS Broadcast Off',
  starting: 'Acquiring GPS satellite lock…',
  sharing: 'Live GPS Broadcasting',
  ending: 'Ending shift…',
}

function statusText(status) {
  const info = SHIFT_STATUSES.find((o) => o.value === status)
  return info ? `${info.glyph} ${info.label}` : statusLabel(null)
}

// Shift controls: GPS sharing and status buttons. Never opens a WebSocket.
export default function DriverControls() {
  const { state, start, cancel, end, changeStatus } = useDriverShift()
  const { phase, status } = state
  const sharing = phase === 'sharing'
  const nativeBg = isCapacitorNative()

  let mainButton
  if (phase === 'idle') {
    mainButton = (
      <button
        type="button"
        className="shift__main shift__main--start"
        onClick={() => {
          hapticTap('medium')
          start()
        }}
      >
        ▶ Start Shift &amp; Broadcast GPS
      </button>
    )
  } else if (phase === 'starting') {
    mainButton = (
      <button type="button" className="shift__main shift__main--stop" onClick={cancel} disabled={!state.canCancel}>
        Cancel
      </button>
    )
  } else {
    mainButton = (
      <button
        type="button"
        className="shift__main shift__main--stop"
        onClick={() => {
          hapticTap('heavy')
          end()
        }}
        disabled={phase !== 'sharing' || state.statusBusy}
      >
        {phase === 'ending' ? 'Ending…' : '■ End Shift'}
      </button>
    )
  }

  return (
    <section className={`shift shift--${phase}`} aria-labelledby="shift-title">
      <div className="shift__head">
        <h2 id="shift-title">GPS Telemetry</h2>
        <span className={`shift__badge shift__badge--${phase}`}>
          <i className="shift__dot" aria-hidden="true" />
          {PHASE_TEXT[phase]}
        </span>
      </div>

      {mainButton}

      <div className="shift__live" aria-live="polite">
        {state.message && <p className="shift__message">{state.message}</p>}
        {(phase === 'starting' || sharing) && state.gpsWaiting && (
          <p className="shift__message">Waiting for clear GPS signal…</p>
        )}
        {sharing && state.connProblem && (
          <p className="shift__message">Network drop detected — retrying automatically…</p>
        )}
      </div>

      <div className="shift__meta-row">
        <span className="shift__sent">
          {state.lastSentAt === null ? 'No ping sent yet' : `Last GPS ping: ${formatClock(state.lastSentAt)}`}
        </span>
        <span className="shift__current">
          Status: <strong>{statusText(status)}</strong>
        </span>
      </div>

      {state.rejected > 0 && (
        <p className="shift__note">
          {state.rejected === 1 ? '1 location update was rejected.' : `${state.rejected} location updates were rejected.`}
        </p>
      )}

      <div className="shift__statuses" role="group" aria-label="Bus status">
        {SHIFT_STATUSES.map((o) => (
          <button
            key={o.value}
            type="button"
            className={`shift__status shift__status--${o.value}`}
            aria-pressed={status === o.value}
            disabled={!sharing || state.statusBusy}
            onClick={() => changeStatus(o.value)}
          >
            <span className="shift__glyph" aria-hidden="true">
              {o.glyph}
            </span>
            <span>{o.label}</span>
          </button>
        ))}
      </div>

      <div className="shift__live" aria-live="polite">
        {state.statusMessage && <p className="shift__message">{state.statusMessage}</p>}
      </div>

      <p className="shift__note">
        {nativeBg
          ? '✓ Native Background GPS Service enabled — telemetry continues even if you lock the screen.'
          : 'Screen Wake Lock requested — keep this tab open while driving on web.'}
      </p>
    </section>
  )
}
