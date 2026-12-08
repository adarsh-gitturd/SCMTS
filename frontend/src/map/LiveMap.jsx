import { useCallback, useEffect, useMemo, useState } from 'react'
import AlertsStrip from '../alerts/AlertsStrip.jsx'
import AdvisorCard from '../advisor/AdvisorCard.jsx'
import { nearbyReference } from '../advisor/advisorLogic.js'
import NearbyBuses from '../advisor/NearbyBuses.jsx'
import { useBusRoutes } from '../advisor/useBusRoutes.js'
import { api } from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import TripPanel from '../trip/TripPanel.jsx'
import { useTripRequest } from '../trip/useTripRequest.js'
import CampusMap3D from './CampusMap3D.jsx'
import ConnectionStatus from './ConnectionStatus.jsx'
import { useLiveBuses } from './useLiveBuses.js'

function validStop(s) {
  return s && Number.isInteger(s.id) && Number.isFinite(s.lat) && Number.isFinite(s.lng)
}

// Loads routes and stops (D1) once.
function useStaticData() {
  const [state, setState] = useState({ loading: true, error: null, routes: [], stops: [] })

  useEffect(() => {
    let cancelled = false
    Promise.all([api.get('/routes'), api.get('/stops')])
      .then(([routes, stops]) => {
        if (cancelled) return
        setState({
          loading: false,
          error: null,
          routes: Array.isArray(routes) ? routes : [],
          stops: Array.isArray(stops) ? stops.filter(validStop) : [],
        })
      })
      .catch((err) => {
        if (cancelled) return
        const msg = err?.status === 0 ? 'server not reachable' : err?.message || 'unknown error'
        setState({ loading: false, error: `Could not load routes and stops (${msg}).`, routes: [], stops: [] })
      })
    return () => {
      cancelled = true
    }
  }, [])

  return state
}

export default function LiveMap() {
  const { token, user } = useAuth()
  const { routes, stops, loading, error } = useStaticData()
  const { buses, conn, clockSkewMs } = useLiveBuses(token)
  const trip = useTripRequest()
  const [destId, setDestId] = useState(null)
  const [originId, setOriginId] = useState(null)
  const [focus, setFocus] = useState(null)
  const [theme, setTheme] = useState('light') // 'light' (Sunlit 3D Campus) | 'dark' (Evening 3D)
  const [is3D, setIs3D] = useState(true)
  const [recenterSignal, setRecenterSignal] = useState(0)
  const [layers, setLayers] = useState({ buildings: true, roads: true, walkways: true })

  const isStudent = user?.role === 'student'
  const busRoutes = useBusRoutes(isStudent)
  const topBusId = trip.state.phase === 'success' ? (trip.state.result.recommendations[0]?.bus_id ?? null) : null

  const stopsById = useMemo(() => new Map(stops.map((s) => [s.id, s])), [stops])
  const routeNames = useMemo(() => new Map(routes.map((r) => [r.id, r.name])), [routes])
  const result = trip.state.phase === 'success' ? trip.state.result : null
  const topRec = result?.recommendations[0] ?? null
  const manualOriginId = trip.state.originMode === 'manual' ? originId : null
  const reference = useMemo(
    () => nearbyReference(result, manualOriginId, stopsById),
    [result, manualOriginId, stopsById],
  )

  const showBus = useCallback((busId) => setFocus((f) => ({ busId, n: (f?.n ?? 0) + 1 })), [])

  function changeDestination(id) {
    setDestId(id)
    trip.reset()
  }

  const walkFrom = manualOriginId !== null ? (stopsById.get(manualOriginId) ?? null) : null
  const walkTo = topRec ? (stopsById.get(topRec.board_stop_id) ?? null) : null

  const fleetCounts = useMemo(() => {
    let onRoute = 0
    let delayed = 0
    let other = 0
    for (const b of buses.values()) {
      if (b.status === 'on_route') onRoute += 1
      else if (b.status === 'delayed') delayed += 1
      else other += 1
    }
    return { total: buses.size, onRoute, delayed, other }
  }, [buses])

  return (
    <section className={`map-wrap map-wrap--${theme}`}>
      <div className="map-bar">
        <div className="map-bar__left">
          <ConnectionStatus conn={conn} />
          {fleetCounts.total > 0 && (
            <div className="fleet-pills" aria-label="Live shuttle summary">
              <span className="fleet-pill fleet-pill--active">{fleetCounts.onRoute} on route</span>
              {fleetCounts.delayed > 0 && (
                <span className="fleet-pill fleet-pill--delayed">{fleetCounts.delayed} delayed</span>
              )}
              {fleetCounts.other > 0 && <span className="fleet-pill fleet-pill--idle">{fleetCounts.other} parked</span>}
            </div>
          )}
        </div>
        <div className="map-layers" role="group" aria-label="3D campus map controls">
          <button
            type="button"
            className={`layer-chip${is3D ? ' layer-chip--accent' : ''}`}
            aria-pressed={is3D}
            onClick={() => setIs3D((v) => !v)}
          >
            {is3D ? '3D View' : '2D View'}
          </button>
          <button
            type="button"
            className="layer-chip layer-chip--theme"
            onClick={() =>
              setTheme((t) => (t === 'light' ? 'satellite' : t === 'satellite' ? 'dark' : 'light'))
            }
          >
            {theme === 'light' ? '🛰 Satellite' : theme === 'satellite' ? '☾ Midnight' : '☀ Daylight'}
          </button>
          <button
            type="button"
            className={`layer-chip${layers.buildings ? ' layer-chip--on' : ''}`}
            aria-pressed={layers.buildings}
            onClick={() => setLayers((l) => ({ ...l, buildings: !l.buildings }))}
          >
            Buildings & Trees
          </button>
          <button
            type="button"
            className={`layer-chip${layers.roads ? ' layer-chip--on' : ''}`}
            aria-pressed={layers.roads}
            onClick={() => setLayers((l) => ({ ...l, roads: !l.roads }))}
          >
            Bus Roads
          </button>
          <button
            type="button"
            className={`layer-chip${layers.walkways ? ' layer-chip--on' : ''}`}
            aria-pressed={layers.walkways}
            onClick={() => setLayers((l) => ({ ...l, walkways: !l.walkways }))}
          >
            Walkways
          </button>
          <button
            type="button"
            className="layer-chip"
            onClick={() => setRecenterSignal((n) => n + 1)}
          >
            Recenter
          </button>
        </div>
        {conn.kind === 'forbidden' && <p className="error">You are not allowed to view live buses.</p>}
        {error && <p className="error">{error}</p>}
      </div>

      {isStudent && !loading && (
        <AlertsStrip buses={buses} conn={conn} busRoutes={busRoutes} routeNames={routeNames} top={topRec} />
      )}

      {loading ? (
        <p className="map-loading">Loading VIT Vellore 3D campus map…</p>
      ) : (
        <div className="map-area">
          {isStudent && stops.length > 0 && (
            <div className="side-panel">
              <TripPanel
                stops={stops}
                destId={destId}
                onDestinationChange={changeDestination}
                originId={originId}
                onOriginChange={setOriginId}
                trip={trip}
              />
              <AdvisorCard
                tripState={trip.state}
                routeNames={routeNames}
                stopsById={stopsById}
                liveTop={topBusId === null ? undefined : buses.get(topBusId)}
                clockSkewMs={clockSkewMs}
                onReset={trip.reset}
                onShowBus={showBus}
              />
              <NearbyBuses
                buses={buses}
                reference={reference}
                busRoutes={busRoutes}
                routeNames={routeNames}
                clockSkewMs={clockSkewMs}
                onShowBus={showBus}
              />
            </div>
          )}

          <CampusMap3D
            routes={routes}
            stops={stops}
            buses={buses}
            selectedStopId={destId}
            topBusId={topBusId}
            clockSkewMs={clockSkewMs}
            focus={focus}
            theme={theme}
            is3D={is3D}
            layers={layers}
            walkFrom={walkFrom}
            walkTo={walkTo}
            recenterSignal={recenterSignal}
          />

          <div className="map-legend" aria-label="Map legend">
            <span>
              <i className="legend-dot legend-dot--on_route" /> On route
            </span>
            <span>
              <i className="legend-dot legend-dot--delayed" /> Delayed
            </span>
            <span>
              <i className="legend-dot legend-dot--oos" /> Off duty
            </span>
            <span>
              <i className="legend-line legend-line--walk" /> Walk path
            </span>
          </div>
        </div>
      )}
    </section>
  )
}
