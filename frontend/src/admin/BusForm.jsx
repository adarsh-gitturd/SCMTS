import { useEffect, useId, useRef, useState } from 'react'
import AdminField from './AdminField.jsx'
import { validateBusForm } from './busLogic.js'

export default function BusForm({ initial, routes, drivers, submitLabel, busy, onSubmit, onCancel }) {
  const [plate, setPlate] = useState(initial.plate)
  const [routeId, setRouteId] = useState(initial.routeId)
  const [driverId, setDriverId] = useState(initial.driverId)
  const [errors, setErrors] = useState({})
  const plateRef = useRef(null)
  const idPrefix = useId()

  useEffect(() => {
    plateRef.current?.focus()
  }, [])

  function handleSubmit(e) {
    e.preventDefault()
    const result = validateBusForm({ plate, routeId, driverId })
    if (result.errors) {
      setErrors(result.errors)
      return
    }
    setErrors({})
    onSubmit(result.body)
  }

  return (
    <form className="admin-form" onSubmit={handleSubmit} noValidate>
      <AdminField id={`${idPrefix}-plate`} label="Plate number" error={errors.plate}>
        <input
          ref={plateRef}
          id={`${idPrefix}-plate`}
          type="text"
          value={plate}
          maxLength={20}
          disabled={busy}
          onChange={(e) => setPlate(e.target.value)}
        />
      </AdminField>

      <AdminField id={`${idPrefix}-route`} label="Assigned route" error={errors.routeId}>
        <select
          id={`${idPrefix}-route`}
          value={routeId}
          disabled={busy}
          onChange={(e) => setRouteId(e.target.value)}
        >
          <option value="">Unassigned</option>
          {routes.map((r) => (
            <option key={r.id} value={String(r.id)}>
              {r.name}
            </option>
          ))}
        </select>
      </AdminField>

      <AdminField id={`${idPrefix}-driver`} label="Assigned driver" error={errors.driverId}>
        <select
          id={`${idPrefix}-driver`}
          value={driverId}
          disabled={busy}
          onChange={(e) => setDriverId(e.target.value)}
        >
          <option value="">Unassigned</option>
          {drivers.map((d) => (
            <option key={d.id} value={String(d.id)}>
              {d.name} (id {d.id})
            </option>
          ))}
        </select>
      </AdminField>

      <div className="admin-form__actions">
        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        <button type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
