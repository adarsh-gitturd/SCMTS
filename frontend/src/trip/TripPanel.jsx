import { useMemo } from 'react'
import { hapticTap } from '../mobile/nativeBridge.js'
import { quickCampusStops, sortStopsByName } from './tripLogic.js'

function buttonText(state) {
  switch (state.phase) {
    case 'locating':
      return 'Finding your location…'
    case 'submitting':
      return 'Finding fastest shuttle…'
    case 'success':
      return `Trip #${state.result.trip_id} active`
    default:
      return 'Find my bus'
  }
}

// Destination picker with 1-tap VIT quick stop chips + Repeat Last Trip + GPS / manual boarding stop toggle.
export default function TripPanel({
  stops,
  destId,
  onDestinationChange,
  originId,
  onOriginChange,
  trip,
  lastTrip = null,
  onRepeatLastTrip = null,
}) {
  const { state, submit, reset, retryLocation, chooseManualOrigin } = trip
  const sorted = useMemo(() => sortStopsByName(stops), [stops])
  const quickStops = useMemo(() => quickCampusStops(stops, 6), [stops])
  const byId = useMemo(() => new Map(stops.map((s) => [s.id, s])), [stops])

  const lastDestStop = lastTrip && Number.isInteger(lastTrip.destId) ? (byId.get(lastTrip.destId) ?? null) : null
  const lastOriginStop =
    lastTrip && Number.isInteger(lastTrip.originId) ? (byId.get(lastTrip.originId) ?? null) : null

  const manual = state.originMode === 'manual'
  const busy = state.phase === 'locating' || state.phase === 'submitting'
  const originStop = manual && originId !== null ? (byId.get(originId) ?? null) : null
  const sameStop = manual && originId !== null && originId === destId
  const canSubmit = destId !== null && !busy && state.phase !== 'success' && (!manual || (originStop !== null && !sameStop))

  function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return
    hapticTap('medium')
    submit(destId, originStop)
  }

  function handleOriginChange(e) {
    onOriginChange(e.target.value === '' ? null : Number(e.target.value))
    reset()
  }

  const options = sorted.map((s) => (
    <option key={s.id} value={s.id}>
      {s.name}
    </option>
  ))

  return (
    <form className="trip-panel" onSubmit={handleSubmit}>
      <label htmlFor="trip-dest-select">
        Where to?
        <select
          id="trip-dest-select"
          value={destId === null ? '' : String(destId)}
          onChange={(e) => {
            hapticTap('light')
            onDestinationChange(e.target.value === '' ? null : Number(e.target.value))
          }}
        >
          <option value="">Choose destination stop</option>
          {options}
        </select>
      </label>

      {lastDestStop && onRepeatLastTrip && state.phase !== 'success' && (
        <button
          type="button"
          className="repeat-trip-chip"
          onClick={onRepeatLastTrip}
          disabled={busy}
        >
          <span className="repeat-trip-chip__icon" aria-hidden="true">
            ↺
          </span>
          <span className="repeat-trip-chip__text">
            Repeat: {lastOriginStop ? `${lastOriginStop.name} → ` : ''}
            <strong>{lastDestStop.name}</strong>
          </span>
        </button>
      )}

      {quickStops.length > 0 && (
        <div className="quick-stops" role="group" aria-label="Popular campus destinations">
          {quickStops.map((q) => {
            const active = destId === q.id
            return (
              <button
                key={q.id}
                type="button"
                className={`quick-stop-chip${active ? ' quick-stop-chip--active' : ''}`}
                aria-pressed={active}
                onClick={() => {
                  hapticTap('light')
                  onDestinationChange(active ? null : q.id)
                }}
              >
                {q.label}
              </button>
            )
          })}
        </div>
      )}

      {manual ? (
        <>
          {state.notice && <p className="trip-panel__notice">{state.notice}</p>}
          <label htmlFor="trip-origin-select">
            I&apos;m boarding near
            <select id="trip-origin-select" value={originId === null ? '' : String(originId)} onChange={handleOriginChange}>
              <option value="">Choose your current stop</option>
              {options}
            </select>
          </label>
          {sameStop && <p className="error">You are already at that stop. Choose a different destination.</p>}
          <button type="button" className="link-button" onClick={retryLocation} disabled={busy}>
            ◎ Use live phone GPS instead
          </button>
        </>
      ) : (
        <div className="trip-panel__origin-row">
          <span className="trip-panel__gps-pill">◎ Using live GPS</span>
          {chooseManualOrigin && (
            <button type="button" className="link-button" onClick={chooseManualOrigin} disabled={busy}>
              Pick stop manually
            </button>
          )}
        </div>
      )}

      <button type="submit" className="trip-panel__submit" disabled={!canSubmit}>
        {buttonText(state)}
      </button>

      {state.phase === 'error' && state.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  )
}
