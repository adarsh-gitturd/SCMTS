import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { loadErrorMessage, parseRoutesResponse, sortStops } from './adminLogic.js'
import { busErrorMessage, busIsGone, parseAdminBusesResponse, sortBuses } from './busLogic.js'

const INITIAL = { phase: 'loading', error: null, buses: [], drivers: [], routes: [] }

export function useAdminBuses() {
  const [state, setState] = useState(INITIAL)
  const [busy, setBusy] = useState(false)
  const reqRef = useRef(0)
  const mountedRef = useRef(false)
  const busyRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      reqRef.current += 1
    }
  }, [])

  const load = useCallback(async (background) => {
    reqRef.current += 1
    const id = reqRef.current
    const current = () => mountedRef.current && reqRef.current === id

    let busData
    let routeData
    try {
      ;[busData, routeData] = await Promise.all([api.get('/admin/buses'), api.get('/routes')])
    } catch (err) {
      if (!current()) return
      if (background) return
      const message = loadErrorMessage(err?.status)
      if (message === null) return
      setState((s) => ({ ...s, phase: 'error', error: message }))
      return
    }
    if (!current()) return
    const { buses, drivers } = parseAdminBusesResponse(busData)
    setState({
      phase: 'ready',
      error: null,
      buses: sortBuses(buses),
      drivers,
      routes: sortStops(parseRoutesResponse(routeData)),
    })
  }, [])

  useEffect(() => {
    void (async () => {
      await load(false)
    })()
  }, [load])

  const retry = useCallback(() => {
    setState((s) => ({ ...s, phase: 'loading', error: null }))
    load(false)
  }, [load])

  const run = useCallback(
    async (send) => {
      if (busyRef.current) return { ok: false, message: null, gone: false, blocked: true }
      busyRef.current = true
      setBusy(true)
      try {
        await send()
      } catch (err) {
        const gone = busIsGone(err?.status)
        if (gone) load(true)
        return { ok: false, message: busErrorMessage(err?.status, err?.message), gone, blocked: false }
      } finally {
        busyRef.current = false
        if (mountedRef.current) setBusy(false)
      }
      load(true)
      return { ok: true, message: null, gone: false, blocked: false }
    },
    [load],
  )

  const save = useCallback(
    (id, body) => run(() => (id === null ? api.post('/admin/buses', body) : api.put(`/admin/buses/${id}`, body))),
    [run],
  )

  const remove = useCallback((id) => run(() => api.delete(`/admin/buses/${id}`)), [run])

  return { state, busy, retry, save, remove }
}
