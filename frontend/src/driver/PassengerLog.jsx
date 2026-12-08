import { useRef, useState } from 'react'
import { hapticSuccess, hapticTap } from '../mobile/nativeBridge.js'
import { parseCount } from './passengerLogic.js'
import { usePassengerLog } from './usePassengerLog.js'

const PRESET_COUNTS = [
  { label: 'Empty · 0', value: 0 },
  { label: 'Light · 12', value: 12 },
  { label: 'Half · 25', value: 25 },
  { label: 'Full · 40', value: 40 },
]

// Mobile-friendly "Log passenger count" form with 1-tap +/- steppers & presets.
export default function PassengerLog({ stops }) {
  const { busy, notice, submit } = usePassengerLog()
  const [stopValue, setStopValue] = useState(() => (stops[0] ? String(stops[0].stop_id) : ''))
  const [countText, setCountText] = useState('0')
  const [badInput, setBadInput] = useState(false)
  const [touched, setTouched] = useState(false)
  const countRef = useRef(null)

  const stop = stops.find((s) => String(s.stop_id) === stopValue) ?? null
  const count = badInput ? null : parseCount(countText)
  const countInvalid = count === null
  const canSubmit = stop !== null && !countInvalid && !busy

  function handleCountChange(e) {
    setCountText(e.target.value)
    setBadInput(e.target.validity.badInput)
    setTouched(true)
  }

  function adjustCount(delta) {
    if (busy) return
    hapticTap('light')
    const base = count === null ? 0 : count
    const next = Math.max(0, Math.min(200, base + delta))
    setCountText(String(next))
    setBadInput(false)
    setTouched(true)
  }

  function applyPreset(val) {
    if (busy) return
    hapticTap('light')
    setCountText(String(val))
    setBadInput(false)
    setTouched(true)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) {
      setTouched(true)
      return
    }
    const ok = await submit(stop.stop_id, count, stop.name)
    if (!ok) return
    hapticSuccess()
    setBadInput(false)
    setTouched(false)
  }

  return (
    <section className="passengers" aria-labelledby="passengers-title">
      <h2 id="passengers-title">Passenger Load</h2>
      <form className="passengers__form" onSubmit={handleSubmit} noValidate>
        <fieldset>
          <legend className="visually-hidden">Log passengers at a stop</legend>

          <label htmlFor="passengers-stop">Current Stop</label>
          <select
            id="passengers-stop"
            value={stopValue}
            disabled={busy}
            onChange={(e) => {
              hapticTap('light')
              setStopValue(e.target.value)
            }}
          >
            <option value="">Choose a stop</option>
            {stops.map((s) => (
              <option key={`${s.order}-${s.stop_id}`} value={String(s.stop_id)}>
                {s.order}. {s.name}
              </option>
            ))}
          </select>

          <label htmlFor="passengers-count">Passengers Onboard</label>
          <div className="passengers__stepper">
            <button type="button" className="stepper-btn" onClick={() => adjustCount(-5)} disabled={busy} aria-label="Subtract 5 passengers">
              −5
            </button>
            <button type="button" className="stepper-btn" onClick={() => adjustCount(-1)} disabled={busy} aria-label="Subtract 1 passenger">
              −1
            </button>
            <input
              id="passengers-count"
              ref={countRef}
              className="passengers__count-input"
              type="number"
              inputMode="numeric"
              min={0}
              max={200}
              step={1}
              value={countText}
              readOnly={busy}
              aria-invalid={touched && countInvalid}
              aria-describedby="passengers-count-error"
              onChange={handleCountChange}
            />
            <button type="button" className="stepper-btn" onClick={() => adjustCount(1)} disabled={busy} aria-label="Add 1 passenger">
              +1
            </button>
            <button type="button" className="stepper-btn" onClick={() => adjustCount(5)} disabled={busy} aria-label="Add 5 passengers">
              +5
            </button>
          </div>

          <div className="passengers__presets" role="group" aria-label="Quick load presets">
            {PRESET_COUNTS.map((p) => (
              <button
                key={p.value}
                type="button"
                className={`preset-chip${count === p.value ? ' preset-chip--active' : ''}`}
                disabled={busy}
                onClick={() => applyPreset(p.value)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <p id="passengers-count-error" className="passengers__error">
            {touched && countInvalid ? 'Enter a whole number from 0 to 200.' : ''}
          </p>

          <button type="submit" className="passengers__submit" disabled={!canSubmit}>
            {busy ? 'Sending…' : `Log ${count ?? 0} Onboard${stop ? ` at ${stop.name}` : ''}`}
          </button>
        </fieldset>
      </form>

      <div className="passengers__live" aria-live="polite">
        {notice && (
          <p className={`passengers__notice passengers__notice--${notice.kind}`}>
            <span aria-hidden="true">{notice.kind === 'success' ? '✓ ' : '✕ '}</span>
            {notice.text}
          </p>
        )}
      </div>
    </section>
  )
}
