import BusForm from './BusForm.jsx'

export default function BusRow({
  bus,
  routes,
  drivers,
  mode, // null | 'edit' | 'confirm'
  formOpen,
  busy,
  onEdit,
  onAskDelete,
  onSubmitEdit,
  onConfirmDelete,
  onCancel,
}) {
  if (mode === 'edit') {
    return (
      <li className="admin-row admin-row--editing">
        <BusForm
          initial={{
            plate: bus.plate,
            routeId: bus.route_id === null ? '' : String(bus.route_id),
            driverId: bus.driver_id === null ? '' : String(bus.driver_id),
          }}
          routes={routes}
          drivers={drivers}
          submitLabel="Save bus"
          busy={busy}
          onSubmit={(body) => onSubmitEdit(bus.id, body)}
          onCancel={() => onCancel(`edit-${bus.id}`)}
        />
      </li>
    )
  }

  return (
    <li className="admin-row">
      <div className="admin-row__info">
        <strong>
          Bus {bus.id} — {bus.plate}
        </strong>
        <span className="admin-row__meta">
          Route: {bus.route_name ?? 'Unassigned'} · Driver: {bus.driver_name ?? 'Unassigned'}
        </span>
      </div>

      {mode === 'confirm' ? (
        <div className="admin-row__confirm">
          <span>Delete bus {bus.plate}?</span>
          <button type="button" disabled={busy} onClick={() => onConfirmDelete(bus.id, bus.plate)}>
            {busy ? 'Deleting…' : 'Confirm delete'}
          </button>
          <button
            type="button"
            data-focus={`cancel-${bus.id}`}
            disabled={busy}
            onClick={() => onCancel(`delete-${bus.id}`)}
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="admin-row__actions">
          <button
            type="button"
            data-focus={`edit-${bus.id}`}
            disabled={formOpen || busy}
            onClick={() => onEdit(bus.id)}
          >
            Edit
          </button>
          <button
            type="button"
            data-focus={`delete-${bus.id}`}
            disabled={formOpen || busy}
            onClick={() => onAskDelete(bus.id)}
          >
            Delete
          </button>
        </div>
      )}
    </li>
  )
}
