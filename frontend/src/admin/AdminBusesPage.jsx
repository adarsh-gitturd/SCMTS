import { useCallback, useEffect, useRef, useState } from 'react'
import AdminLayout from './AdminLayout.jsx'
import BusForm from './BusForm.jsx'
import BusRow from './BusRow.jsx'
import { useAdminBuses } from './useAdminBuses.js'

const EMPTY_BUS = { plate: '', routeId: '', driverId: '' }

export default function AdminBusesPage() {
  const { state, busy, retry, save, remove } = useAdminBuses()
  const [active, setActive] = useState(null)
  const [notice, setNotice] = useState(null)
  const pageRef = useRef(null)
  const focusRef = useRef(null)

  useEffect(() => {
    const key = focusRef.current
    if (!key) return
    focusRef.current = null
    const root = pageRef.current
    const el = root?.querySelector(`[data-focus="${key}"]`) ?? root?.querySelector('[data-focus="add"]')
    el?.focus()
  })

  const { phase, buses, drivers, routes } = state
  const current = active && (active.kind === 'add' || buses.some((b) => b.id === active.id)) ? active : null
  const formOpen = current?.kind === 'add' || current?.kind === 'edit'

  const openAdd = useCallback(() => {
    setNotice(null)
    setActive({ kind: 'add' })
  }, [])

  const openEdit = useCallback((id) => {
    setNotice(null)
    setActive({ kind: 'edit', id })
  }, [])

  const askDelete = useCallback((id) => {
    setNotice(null)
    focusRef.current = `cancel-${id}`
    setActive({ kind: 'confirm', id })
  }, [])

  const cancel = useCallback((focusKey) => {
    focusRef.current = focusKey
    setActive(null)
  }, [])

  const cancelAdd = useCallback(() => cancel('add'), [cancel])

  const submit = useCallback(
    async (id, body) => {
      const result = await save(id, body)
      if (result.blocked) return
      if (result.ok) {
        setNotice({ kind: 'success', text: `Bus '${body.plate}' ${id === null ? 'added' : 'saved'}.` })
        focusRef.current = id === null ? 'add' : `edit-${id}`
        setActive(null)
        return
      }
      if (result.message) setNotice({ kind: 'error', text: result.message })
      if (result.gone) {
        focusRef.current = 'add'
        setActive(null)
      }
    },
    [save],
  )

  const submitAdd = useCallback((body) => submit(null, body), [submit])

  const confirmDelete = useCallback(
    async (id, plate) => {
      const result = await remove(id)
      if (result.blocked) return
      if (result.ok) {
        setNotice({ kind: 'success', text: `Bus '${plate}' deleted.` })
        focusRef.current = 'add'
      } else {
        if (result.message) setNotice({ kind: 'error', text: result.message })
        focusRef.current = result.gone ? 'add' : `delete-${id}`
      }
      setActive(null)
    },
    [remove],
  )

  return (
    <AdminLayout title="Buses">
      <div className="admin-page" ref={pageRef}>
        <div className="admin-live" aria-live="polite">
          {phase === 'error' && <p className="admin-notice admin-notice--error">Error: {state.error}</p>}
          {notice && (
            <p className={`admin-notice admin-notice--${notice.kind}`}>
              {notice.kind === 'error' && 'Error: '}
              {notice.text}
            </p>
          )}
        </div>

        {phase === 'loading' && <p>Loading buses…</p>}

        {phase === 'error' && (
          <button type="button" onClick={retry}>
            Retry
          </button>
        )}

        {phase === 'ready' && (
          <>
            <section className="admin-section">
              <h2>Add a bus</h2>
              {current?.kind === 'add' ? (
                <BusForm
                  initial={EMPTY_BUS}
                  routes={routes}
                  drivers={drivers}
                  submitLabel="Add bus"
                  busy={busy}
                  onSubmit={submitAdd}
                  onCancel={cancelAdd}
                />
              ) : (
                <button type="button" data-focus="add" disabled={formOpen || busy} onClick={openAdd}>
                  New bus
                </button>
              )}
            </section>

            <section className="admin-section">
              <h2>All buses ({buses.length})</h2>
              {buses.length === 0 ? (
                <p>No buses yet.</p>
              ) : (
                <ul className="admin-list">
                  {buses.map((bus) => (
                    <BusRow
                      key={bus.id}
                      bus={bus}
                      routes={routes}
                      drivers={drivers}
                      mode={current && current.id === bus.id ? current.kind : null}
                      formOpen={formOpen}
                      busy={busy}
                      onEdit={openEdit}
                      onAskDelete={askDelete}
                      onSubmitEdit={submit}
                      onConfirmDelete={confirmDelete}
                      onCancel={cancel}
                    />
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </AdminLayout>
  )
}
