import { useCallback, useEffect, useMemo, useState } from 'react'
import AdvisorCard from '../advisor/AdvisorCard.jsx'
import { etaText, nearbyReference, walkSummaryText } from '../advisor/advisorLogic.js'
import NearbyBuses from '../advisor/NearbyBuses.jsx'
import { useBusRoutes } from '../advisor/useBusRoutes.js'
import AlertsStrip from '../alerts/AlertsStrip.jsx'
import { api } from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import BottomSheet from '../mobile/BottomSheet.jsx'
import { hapticTap } from '../mobile/nativeBridge.js'
import { loadUiTheme, saveUiTheme, UI_THEMES } from '../mobile/uiThemes.js'
import { stopLabel } from '../trip/tripLogic.js'
import TripPanel from '../trip/TripPanel.jsx'
import { useTripRequest } from '../trip/useTripRequest.js'
import CampusMap3D from './CampusMap3D.jsx'
import ConnectionStatus from './ConnectionStatus.jsx'
import { useLiveBuses } from './useLiveBuses.js'
import { useUserLocation } from './useUserLocation.js'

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
  const [selectedBusId, setSelectedBusId] = useState(null)
  const [theme, setTheme] = useState('light') // 'light' | 'satellite' | 'dark'
  const [uiTheme, setUiTheme] = useState(() => loadUiTheme())
  const [is3D, setIs3D] = useState(true)
  const [recenterSignal, setRecenterSignal] = useState(0)
  const [flyToUserSignal, setFlyToUserSignal] = useState(0)
  const [layers, setLayers] = useState({ buildings: true, roads: true, walkways: true })
  const [layersMenuOpen, setLayersMenuOpen] = useState(false)
  const [desktopThemeOpen, setDesktopThemeOpen] = useState(false)
  const [sheetSnap, setSheetSnap] = useState('half')
  const [lastTrip, setLastTrip] = useState(() => {
    try {
      const raw = globalThis?.localStorage?.getItem('scmts.lastTrip')
      if (!raw) return null
      const parsed = JSON.parse(raw)
      if (parsed && Number.isInteger(parsed.destId)) return parsed
    } catch {
      // ignore storage errors
    }
    return null
  })

  const isStudent = user?.role === 'student'
  // Continuous live GPS blue-dot tracker as the user walks around campus.
  const { position: userLocation } = useUserLocation(true)
  // Load bus_id -> route_id mapping for all map viewers so clicking any bus highlights its route.
  const busRoutes = useBusRoutes(true)
  const topBusId = trip.state.phase === 'success' ? (trip.state.result.recommendations[0]?.bus_id ?? null) : null
  const result = trip.state.phase === 'success' ? trip.state.result : null
  const topRec = result?.recommendations[0] ?? null
  const highlightedRouteId =
    selectedBusId !== null ? (busRoutes.get(selectedBusId) ?? null) : (topRec?.route_id ?? null)

  const stopsById = useMemo(() => new Map(stops.map((s) => [s.id, s])), [stops])
  const routeNames = useMemo(() => new Map(routes.map((r) => [r.id, r.name])), [routes])
  const manualOriginId = trip.state.originMode === 'manual' ? originId : null
  const reference = useMemo(
    () => nearbyReference(result, manualOriginId, stopsById),
    [result, manualOriginId, stopsById],
  )

  // Auto-open sheet to 'half' and remember the trip whenever a fresh recommendation arrives
  const activeTripId = result?.trip_id ?? null
  const [seenTripId, setSeenTripId] = useState(null)
  if (activeTripId !== seenTripId) {
    setSeenTripId(activeTripId)
    if (activeTripId !== null) {
      setSheetSnap('half')
      if (destId !== null) {
        setLastTrip({ destId, originId: manualOriginId })
      }
    }
  }

  // Persist the most recent trip destination/origin to localStorage for 1-tap "Repeat last trip".
  useEffect(() => {
    if (!lastTrip) return
    try {
      globalThis?.localStorage?.setItem('scmts.lastTrip', JSON.stringify(lastTrip))
    } catch {
      // ignore storage errors
    }
  }, [lastTrip])

  // Focusing a shuttle highlights its route and collapses mobile sheet to 'peek' so it is clearly visible.
  const showBus = useCallback((busId) => {
    setSelectedBusId(busId)
    setFocus((f) => ({ busId, n: (f?.n ?? 0) + 1 }))
    setSheetSnap('peek')
  }, [])

  // Highlights the clicked bus's full route; when a popup closes, only clears if that bus was active.
  const handleSelectBus = useCallback((busId, closedBusId = null) => {
    if (busId !== null) {
      hapticTap('light')
      setSelectedBusId(busId)
      return
    }
    setSelectedBusId((prev) => (closedBusId === null || prev === closedBusId ? null : prev))
  }, [])

  const changeDestination = useCallback(
    (id) => {
      setDestId(id)
      trip.reset()
      if (id !== null) {
        setSheetSnap((s) => (s === 'peek' ? 'half' : s))
      }
    },
    [trip],
  )

  const handleSelectStopFromMap = useCallback(
    (id) => {
      if (!isStudent) return
      hapticTap('light')
      changeDestination(id)
    },
    [isStudent, changeDestination],
  )

  const walkFrom = useMemo(() => {
    if (manualOriginId !== null) return stopsById.get(manualOriginId) ?? null
    if (userLocation && Number.isFinite(userLocation.lat) && Number.isFinite(userLocation.lng)) {
      return { lat: userLocation.lat, lng: userLocation.lng }
    }
    return null
  }, [manualOriginId, stopsById, userLocation])
  const walkTo = topRec ? (stopsById.get(topRec.board_stop_id) ?? null) : null

  const handleRepeatLastTrip = useCallback(() => {
    if (!lastTrip || !stopsById.has(lastTrip.destId)) return
    hapticTap('medium')
    setDestId(lastTrip.destId)
    if (lastTrip.originId !== null && stopsById.has(lastTrip.originId)) {
      setOriginId(lastTrip.originId)
      trip.chooseManualOrigin?.()
      trip.submit(lastTrip.destId, stopsById.get(lastTrip.originId))
    } else {
      trip.submit(lastTrip.destId, null)
    }
    setSheetSnap('half')
  }, [lastTrip, stopsById, trip])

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

  const peekTitle = topRec
    ? `Shuttle #${topRec.bus_id} · ETA ${etaText(topRec.eta_minutes)}`
    : destId !== null
      ? `To ${stopLabel(stopsById, destId)}`
      : 'Find a campus shuttle'

  const peekSub = topRec
    ? `${walkSummaryText(topRec.walk_distance_m)} · ${stopLabel(stopsById, topRec.board_stop_id)}`
    : `${fleetCounts.onRoute} shuttles active across VIT`

  const cycleTheme = () => {
    hapticTap('light')
    setTheme((t) => (t === 'light' ? 'golden' : t === 'golden' ? 'satellite' : t === 'satellite' ? 'dark' : 'light'))
  }

  const selectUiTheme = (id) => {
    hapticTap('light')
    const applied = saveUiTheme(id)
    setUiTheme(applied)
    if (applied === 'space') setTheme('dark')
    else if (theme === 'dark') setTheme('light')
  }

  return (
    <section className={`map-wrap map-wrap--${theme}`}>
      {/* Desktop map bar (>= 768px) */}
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
          <button type="button" className="layer-chip layer-chip--theme" onClick={cycleTheme}>
            {theme === 'light'
              ? '🌅 Golden Hour'
              : theme === 'golden'
                ? '🛰 Satellite'
                : theme === 'satellite'
                  ? '☾ Midnight'
                  : '☀ Daylight'}
          </button>
          <button
            type="button"
            className={`layer-chip${layers.buildings ? ' layer-chip--on' : ''}`}
            aria-pressed={layers.buildings}
            onClick={() => setLayers((l) => ({ ...l, buildings: !l.buildings }))}
          >
            Buildings &amp; Trees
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
          <div className="desktop-theme-wrap">
            <button
              type="button"
              className={`layer-chip desktop-theme-btn${desktopThemeOpen ? ' layer-chip--accent' : ''}`}
              aria-expanded={desktopThemeOpen}
              aria-label="Choose app theme"
              onClick={() => setDesktopThemeOpen((o) => !o)}
            >
              {(() => {
                const cur = UI_THEMES.find((t) => t.id === uiTheme) ?? UI_THEMES[0]
                return (
                  <>
                    <span
                      className="theme-swatch-dot theme-swatch-dot--inline"
                      style={{ background: `linear-gradient(135deg, ${cur.hud} 50%, ${cur.swatch} 50%)` }}
                      aria-hidden="true"
                    />
                    <span>{cur.label}</span>
                  </>
                )
              })()}
            </button>
            {desktopThemeOpen && (
              <div className="desktop-theme-popover" role="dialog" aria-label="App theme picker">
                <div className="mobile-theme-grid" role="group" aria-label="Choose app theme">
                  {UI_THEMES.map((t) => {
                    const active = uiTheme === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className={`theme-swatch-btn${active ? ' theme-swatch-btn--active' : ''}`}
                        aria-pressed={active}
                        onClick={() => {
                          selectUiTheme(t.id)
                          setDesktopThemeOpen(false)
                        }}
                      >
                        <span
                          className="theme-swatch-dot"
                          style={{ background: `linear-gradient(135deg, ${t.hud} 50%, ${t.swatch} 50%)` }}
                          aria-hidden="true"
                        />
                        <span>{t.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
          <button type="button" className="layer-chip" onClick={() => setRecenterSignal((n) => n + 1)}>
            Recenter
          </button>
          {userLocation && (
            <button
              type="button"
              className="layer-chip layer-chip--accent"
              onClick={() => setFlyToUserSignal((n) => n + 1)}
            >
              📍 My Location
            </button>
          )}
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
          {/* Floating Mobile Top HUD (< 768px) */}
          <div className="mobile-hud-top">
            <div className="mobile-hud-brand">
              <span className="mobile-hud-badge">VIT</span>
              <ConnectionStatus conn={conn} />
              {fleetCounts.total > 0 && (
                <span className="mobile-hud-count">
                  {fleetCounts.onRoute} live{fleetCounts.delayed > 0 ? ` · ${fleetCounts.delayed} slow` : ''}
                </span>
              )}
            </div>
            {error && <p className="mobile-hud-error">{error}</p>}
          </div>

          {/* Floating Mobile Right-Edge Map Quick-Action FABs (< 768px) */}
          <div className="mobile-map-fabs" role="group" aria-label="Map quick controls">
            <button
              type="button"
              className={`map-fab${is3D ? ' map-fab--active' : ''}`}
              aria-pressed={is3D}
              aria-label={is3D ? 'Switch to 2D map' : 'Switch to 3D map'}
              onClick={() => {
                hapticTap('light')
                setIs3D((v) => !v)
              }}
            >
              {is3D ? '3D' : '2D'}
            </button>
            <button
              type="button"
              className="map-fab"
              aria-label="Switch map theme"
              onClick={cycleTheme}
            >
              {theme === 'light' ? '🌅' : theme === 'golden' ? '🛰' : theme === 'satellite' ? '☾' : '☀'}
            </button>
            <button
              type="button"
              className={`map-fab${layersMenuOpen ? ' map-fab--active' : ''}`}
              aria-expanded={layersMenuOpen}
              aria-label="Toggle map layers"
              onClick={() => {
                hapticTap('light')
                setLayersMenuOpen((o) => !o)
              }}
            >
              ☰
            </button>
            <button
              type="button"
              className="map-fab"
              aria-label="Recenter campus map"
              onClick={() => {
                hapticTap('light')
                setRecenterSignal((n) => n + 1)
              }}
            >
              ◎
            </button>
            {userLocation && (
              <button
                type="button"
                className="map-fab map-fab--user"
                aria-label="Center map on my live location"
                onClick={() => {
                  hapticTap('light')
                  setFlyToUserSignal((n) => n + 1)
                }}
              >
                📍
              </button>
            )}
          </div>

          {layersMenuOpen && (
            <div className="mobile-layers-popover" role="dialog" aria-label="Map layers">
              <button
                type="button"
                className={`mobile-layer-toggle${layers.buildings ? ' mobile-layer-toggle--on' : ''}`}
                aria-pressed={layers.buildings}
                onClick={() => setLayers((l) => ({ ...l, buildings: !l.buildings }))}
              >
                <span>🏛 3D Buildings &amp; Trees</span>
                <span>{layers.buildings ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                className={`mobile-layer-toggle${layers.roads ? ' mobile-layer-toggle--on' : ''}`}
                aria-pressed={layers.roads}
                onClick={() => setLayers((l) => ({ ...l, roads: !l.roads }))}
              >
                <span>🛣 Shuttle Roads</span>
                <span>{layers.roads ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                className={`mobile-layer-toggle${layers.walkways ? ' mobile-layer-toggle--on' : ''}`}
                aria-pressed={layers.walkways}
                onClick={() => setLayers((l) => ({ ...l, walkways: !l.walkways }))}
              >
                <span>Campus Walkways</span>
                <span>{layers.walkways ? 'On' : 'Off'}</span>
              </button>

              <div className="mobile-theme-section">
                <span className="mobile-theme-section__label">App Theme</span>
                <div className="mobile-theme-grid" role="group" aria-label="Choose app theme">
                  {UI_THEMES.map((t) => {
                    const active = uiTheme === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className={`theme-swatch-btn${active ? ' theme-swatch-btn--active' : ''}`}
                        aria-pressed={active}
                        onClick={() => selectUiTheme(t.id)}
                      >
                        <span
                          className="theme-swatch-dot"
                          style={{ background: `linear-gradient(135deg, ${t.hud} 50%, ${t.swatch} 50%)` }}
                          aria-hidden="true"
                        />
                        <span>{t.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          <CampusMap3D
            routes={routes}
            stops={stops}
            buses={buses}
            busRoutes={busRoutes}
            routeNames={routeNames}
            selectedStopId={destId}
            highlightedRouteId={highlightedRouteId}
            topBusId={topBusId}
            clockSkewMs={clockSkewMs}
            focus={focus}
            theme={theme}
            is3D={is3D}
            layers={layers}
            walkFrom={walkFrom}
            walkTo={walkTo}
            userLocation={userLocation}
            flyToUserSignal={flyToUserSignal}
            recenterSignal={recenterSignal}
            onSelectStop={handleSelectStopFromMap}
            onSelectBus={handleSelectBus}
          />

          {selectedBusId !== null && highlightedRouteId !== null && (
            <div className="route-focus-pill" role="status" aria-live="polite">
              <span>
                Shuttle #{selectedBusId} · {routeNames.get(highlightedRouteId) ?? `Route #${highlightedRouteId}`}
              </span>
              <button
                type="button"
                className="route-focus-pill__clear"
                aria-label="Clear highlighted route"
                onClick={() => setSelectedBusId(null)}
              >
                ×
              </button>
            </div>
          )}

          {isStudent && stops.length > 0 && (
            <BottomSheet
              snap={sheetSnap}
              onSnapChange={setSheetSnap}
              peekTitle={peekTitle}
              peekSub={peekSub}
            >
              <TripPanel
                stops={stops}
                destId={destId}
                onDestinationChange={changeDestination}
                originId={originId}
                onOriginChange={setOriginId}
                trip={trip}
                lastTrip={lastTrip}
                onRepeatLastTrip={handleRepeatLastTrip}
              />
              <AdvisorCard
                tripState={trip.state}
                destStopId={destId}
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
            </BottomSheet>
          )}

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
