import { useCallback, useEffect, useMemo, useState } from 'react'
import { useBusRoutes } from '../advisor/useBusRoutes.js'
import { api } from '../api/client.js'
import { useAuth } from '../auth/useAuth.js'
import CampusMap3D from '../map/CampusMap3D.jsx'
import ConnectionStatus from '../map/ConnectionStatus.jsx'
import { useLiveBuses } from '../map/useLiveBuses.js'
import AdminLayout from './AdminLayout.jsx'
import {
  adjustExtraBuses,
  EMPTY_SCENARIO,
  formatWaitDelta,
  overlaySimulatedBuses,
  toggleDisabledBus,
} from './twinLogic.js'

export default function AdminTwinPage() {
  const { token } = useAuth()
  const { buses: liveBuses, conn, clockSkewMs } = useLiveBuses(token)
  const busRoutes = useBusRoutes(true)

  const [routes, setRoutes] = useState([])
  const [stops, setStops] = useState([])
  const [aiStatus, setAiStatus] = useState(null)
  const [scenario, setScenario] = useState(EMPTY_SCENARIO)
  const [simResult, setSimResult] = useState(null)
  const [simBusy, setSimBusy] = useState(false)
  const [error, setError] = useState('')

  const [tab, setTab] = useState('whatif') // 'whatif' | 'ai' | 'demand'
  const [drawerOpen, setDrawerOpen] = useState(true)
  const [theme, setTheme] = useState('light')
  const [is3D, setIs3D] = useState(true)
  const [recenterSignal, setRecenterSignal] = useState(0)
  const [selectedStopId, setSelectedStopId] = useState(null)
  const [selectedBusId, setSelectedBusId] = useState(null)
  const [layers] = useState({ buildings: true, roads: true, walkways: true })

  const routeNames = useMemo(() => new Map(routes.map((r) => [r.id, r.name])), [routes])
  const highlightedRouteId = selectedBusId !== null ? (busRoutes.get(selectedBusId) ?? null) : null
  const displayBuses = useMemo(
    () => overlaySimulatedBuses(liveBuses, scenario.disabled_bus_ids),
    [liveBuses, scenario.disabled_bus_ids],
  )

  const runSimulation = useCallback(async (sc) => {
    setSimBusy(true)
    setError('')
    try {
      const data = await api.post('/admin/twin/simulate', sc)
      setSimResult(data)
    } catch (err) {
      setError(err?.message || 'Could not run What-If simulation.')
    } finally {
      setSimBusy(false)
    }
  }, [])

  const refreshAI = useCallback(async () => {
    try {
      const data = await api.get('/admin/ai/status')
      setAiStatus(data)
    } catch {
      // ignore transient AI status error
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      api.get('/routes'),
      api.get('/stops'),
      api.get('/admin/ai/status'),
      api.post('/admin/twin/simulate', EMPTY_SCENARIO),
    ])
      .then(([r, s, ai, sim]) => {
        if (cancelled) return
        setRoutes(Array.isArray(r) ? r : [])
        setStops(Array.isArray(s) ? s : [])
        setAiStatus(ai ?? null)
        setSimResult(sim ?? null)
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Could not load Digital Twin data.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  function applyScenario(next) {
    setScenario(next)
    void runSimulation(next)
  }

  const handleSelectBus = useCallback((busId, closedBusId = null) => {
    if (busId !== null) {
      setSelectedBusId(busId)
      return
    }
    setSelectedBusId((prev) => (closedBusId === null || prev === closedBusId ? null : prev))
  }, [])

  const activeBusIds = useMemo(
    () => [...liveBuses.keys()].sort((a, b) => a - b),
    [liveBuses],
  )

  return (
    <AdminLayout title="Digital Twin">
      <div className={`twin-workbench twin-workbench--mission${drawerOpen ? '' : ' twin-workbench--collapsed'}`}>
        {/* Full-Bleed 3D VIT Campus Twin Canvas */}
        <div className="twin-map-col">
          {/* Floating Mission Control Top HUD */}
          <div className="twin-hud-top">
            <div className="twin-hud-group">
              <ConnectionStatus conn={conn} />
              {simResult && (
                <div className="twin-hud-kpis" aria-label="Live Digital Twin summary">
                  <span className="twin-hud-pill">
                    Wait <strong>{simResult.scenario.avg_wait_min.toFixed(1)}m</strong>
                    {simResult.delta_wait_min !== 0 && (
                      <em
                        className={`twin-hud-delta ${
                          simResult.delta_wait_min > 0 ? 'twin-hud-delta--worse' : 'twin-hud-delta--better'
                        }`}
                      >
                        {formatWaitDelta(simResult.delta_wait_min)}
                      </em>
                    )}
                  </span>
                  <span className="twin-hud-pill">
                    Fleet <strong>{simResult.scenario.active_buses}</strong> active
                  </span>
                  <span className="twin-hud-pill">
                    {simResult.scenario.unserved_routes > 0
                      ? `${simResult.scenario.unserved_routes} unserved`
                      : `${simResult.scenario.crowded_routes} high load`}
                  </span>
                </div>
              )}
            </div>

            <div className="twin-map-controls">
              <button
                type="button"
                className={`layer-chip${is3D ? ' layer-chip--accent' : ''}`}
                onClick={() => setIs3D((v) => !v)}
              >
                {is3D ? '3D Twin' : '2D Map'}
              </button>
              <button
                type="button"
                className="layer-chip"
                onClick={() =>
                  setTheme((t) => (t === 'light' ? 'golden' : t === 'golden' ? 'satellite' : t === 'satellite' ? 'dark' : 'light'))
                }
              >
                {theme === 'light'
                  ? 'Golden Hour'
                  : theme === 'golden'
                    ? 'Satellite'
                    : theme === 'satellite'
                      ? 'Midnight'
                      : 'Daylight'}
              </button>
              <button type="button" className="layer-chip" onClick={() => setRecenterSignal((n) => n + 1)}>
                Recenter
              </button>
              <button
                type="button"
                className={`layer-chip${drawerOpen ? ' layer-chip--accent' : ''}`}
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((o) => !o)}
              >
                {drawerOpen ? 'Hide Panel' : 'Inspector'}
              </button>
            </div>
          </div>

          <div className="twin-map-stage">
            <CampusMap3D
              routes={routes}
              stops={stops}
              buses={displayBuses}
              busRoutes={busRoutes}
              routeNames={routeNames}
              selectedStopId={selectedStopId}
              highlightedRouteId={highlightedRouteId}
              topBusId={null}
              clockSkewMs={clockSkewMs}
              focus={null}
              theme={theme}
              is3D={is3D}
              layers={layers}
              walkFrom={null}
              walkTo={null}
              recenterSignal={recenterSignal}
              onSelectStop={setSelectedStopId}
              onSelectBus={handleSelectBus}
            />
          </div>
        </div>

        {/* Floating Glass Mission Control Inspector Drawer */}
        {drawerOpen && (
          <aside className="twin-panel twin-panel--floating" aria-label="Digital Twin Inspector">
          <div className="twin-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'whatif'}
              className={`twin-tab${tab === 'whatif' ? ' twin-tab--active' : ''}`}
              onClick={() => setTab('whatif')}
            >
              What-If Sim
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'ai'}
              className={`twin-tab${tab === 'ai' ? ' twin-tab--active' : ''}`}
              onClick={() => {
                setTab('ai')
                void refreshAI()
              }}
            >
              AI Trust Gate
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'demand'}
              className={`twin-tab${tab === 'demand' ? ' twin-tab--active' : ''}`}
              onClick={() => setTab('demand')}
            >
              Hotspots
            </button>
          </div>

          {error && <p className="error">{error}</p>}

          {tab === 'whatif' && (
            <div className="twin-section">
              <div className="twin-presets">
                <button type="button" className="twin-preset" onClick={() => applyScenario(EMPTY_SCENARIO)}>
                  Reset Baseline
                </button>
                <button
                  type="button"
                  className="twin-preset"
                  onClick={() => applyScenario({ ...EMPTY_SCENARIO, demand_multiplier: 1.5 })}
                >
                  Exam Rush (1.5×)
                </button>
                <button
                  type="button"
                  className="twin-preset"
                  onClick={() => applyScenario({ ...EMPTY_SCENARIO, disabled_bus_ids: [1, 4] })}
                >
                  Bus #1 &amp; #4 Down
                </button>
                <button
                  type="button"
                  className="twin-preset"
                  onClick={() => applyScenario({ ...EMPTY_SCENARIO, extra_buses_by_route: { 2: 2 } })}
                >
                  +2 on Route 2
                </button>
              </div>

              {simResult && (
                <div className="twin-kpis">
                  <div className="twin-kpi">
                    <span className="twin-kpi__label">Campus Avg Wait</span>
                    <strong className="twin-kpi__val">
                      {simResult.baseline.avg_wait_min.toFixed(1)} → {simResult.scenario.avg_wait_min.toFixed(1)} min
                    </strong>
                    <span
                      className={`twin-delta ${
                        simResult.delta_wait_min > 0
                          ? 'twin-delta--worse'
                          : simResult.delta_wait_min < 0
                            ? 'twin-delta--better'
                            : ''
                      }`}
                    >
                      {formatWaitDelta(simResult.delta_wait_min)}
                    </span>
                  </div>
                  <div className="twin-kpi">
                    <span className="twin-kpi__label">Active Fleet</span>
                    <strong className="twin-kpi__val">
                      {simResult.baseline.active_buses} → {simResult.scenario.active_buses}
                    </strong>
                    <span className="twin-kpi__sub">
                      {simResult.scenario.unserved_routes > 0
                        ? `${simResult.scenario.unserved_routes} unserved`
                        : `${simResult.scenario.crowded_routes} high load`}
                    </span>
                  </div>
                </div>
              )}

              <div className="twin-control-group">
                <h3>Simulate Shuttle Breakdown</h3>
                <div className="twin-bus-chips">
                  {activeBusIds.map((id) => {
                    const down = scenario.disabled_bus_ids.includes(id)
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`twin-bus-chip${down ? ' twin-bus-chip--down' : ''}`}
                        aria-pressed={down}
                        onClick={() => applyScenario(toggleDisabledBus(scenario, id))}
                      >
                        B{id}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="twin-control-group">
                <h3>Demand Multiplier: {scenario.demand_multiplier.toFixed(1)}×</h3>
                <input
                  type="range"
                  min="0.5"
                  max="2.5"
                  step="0.1"
                  value={scenario.demand_multiplier}
                  onChange={(e) => applyScenario({ ...scenario, demand_multiplier: Number(e.target.value) })}
                />
              </div>

              <div className="twin-control-group">
                <h3>Corridor Delay Injection</h3>
                <div className="twin-delay-row">
                  <select
                    aria-label="Corridor to delay"
                    value={scenario.delay_route_id}
                    onChange={(e) => applyScenario({ ...scenario, delay_route_id: Number(e.target.value) })}
                  >
                    <option value={0}>No corridor delay</option>
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    step={1}
                    aria-label="Extra delay minutes"
                    value={scenario.extra_delay_min}
                    onChange={(e) => applyScenario({ ...scenario, extra_delay_min: Number(e.target.value) || 0 })}
                  />
                  <span>min</span>
                </div>
              </div>

              {simResult?.routes?.length > 0 && (
                <div className="twin-control-group">
                  <h3>Per-Route Fleet &amp; Wait Impact {simBusy ? '(updating…)' : ''}</h3>
                  <ul className="twin-route-list">
                    {simResult.routes.map((r) => (
                      <li key={r.route_id} className="twin-route-row">
                        <div className="twin-route-row__top">
                          <strong>{r.route_name}</strong>
                          <span className={`twin-risk twin-risk--${r.crowding_risk}`}>{r.crowding_risk}</span>
                        </div>
                        <div className="twin-route-row__meta">
                          <span>
                            Wait: {r.baseline_wait_min.toFixed(1)} → <strong>{r.scenario_wait_min.toFixed(1)}m</strong> (
                            {formatWaitDelta(r.delta_wait_min)})
                          </span>
                          <span className="twin-route-steppers">
                            <button
                              type="button"
                              aria-label={`Remove shuttle from ${r.route_name}`}
                              onClick={() => applyScenario(adjustExtraBuses(scenario, r.route_id, -1))}
                            >
                              −
                            </button>
                            <span>{r.scenario_buses} bus</span>
                            <button
                              type="button"
                              aria-label={`Add shuttle to ${r.route_name}`}
                              onClick={() => applyScenario(adjustExtraBuses(scenario, r.route_id, 1))}
                            >
                              +
                            </button>
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {tab === 'ai' && (
            <div className="twin-section">
              <div className="twin-ai-head">
                <h3>Conformal ETA Model</h3>
                <button type="button" className="twin-preset" onClick={refreshAI}>
                  Refresh
                </button>
              </div>
              {aiStatus ? (
                <>
                  <div className="twin-kpis">
                    <div className="twin-kpi">
                      <span className="twin-kpi__label">Model Status</span>
                      <strong className="twin-kpi__val">{aiStatus.model_loaded ? 'ML Active' : 'Rule Fallback'}</strong>
                      <span className="twin-kpi__sub">{aiStatus.sample_count ?? 0} training trips</span>
                    </div>
                    <div className="twin-kpi">
                      <span className="twin-kpi__label">Holdout Accuracy</span>
                      <strong className="twin-kpi__val">MAE {Number(aiStatus.val_mae ?? 0).toFixed(2)}m</strong>
                      <span className="twin-kpi__sub">RMSE {Number(aiStatus.val_rmse ?? 0).toFixed(2)}m</span>
                    </div>
                    <div className="twin-kpi">
                      <span className="twin-kpi__label">90% Conformal ±q</span>
                      <strong className="twin-kpi__val">±{Number(aiStatus.conformal_q90 ?? 0).toFixed(2)}m</strong>
                      <span className="twin-kpi__sub">
                        Coverage {Math.round((aiStatus.cal_coverage_90 ?? 0) * 100)}%
                      </span>
                    </div>
                  </div>

                  <h3>Online Per-Route Trust Gate</h3>
                  {aiStatus.trust_gate?.length > 0 ? (
                    <ul className="twin-route-list">
                      {aiStatus.trust_gate.map((g) => (
                        <li key={g.route_id} className="twin-route-row">
                          <div className="twin-route-row__top">
                            <strong>{routeNames.get(g.route_id) ?? `Route #${g.route_id}`}</strong>
                            <span className={`twin-risk ${g.use_ml ? 'twin-risk--low' : 'twin-risk--high'}`}>
                              {g.use_ml ? 'ML Trusted' : 'Fallback'}
                            </span>
                          </div>
                          <div className="twin-route-row__meta">
                            <span>ML EWMA: {g.ml_ewma_mae.toFixed(2)}m</span>
                            <span>Rule EWMA: {g.rule_ewma_mae.toFixed(2)}m</span>
                            <span>n={g.samples}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="twin-empty">
                      Trust Gate is armed and monitoring live trips. Per-route EWMA scores populate as trips complete.
                    </p>
                  )}
                </>
              ) : (
                <p className="twin-empty">Loading AI diagnostics…</p>
              )}
            </div>
          )}

          {tab === 'demand' && (
            <div className="twin-section">
              <h3>30-Day VIT Stop Demand Hotspots</h3>
              <ul className="twin-demand-list">
                {(simResult?.stop_demand ?? []).map((s) => (
                  <li key={s.stop_id}>
                    <button
                      type="button"
                      className={`twin-demand-item${selectedStopId === s.stop_id ? ' twin-demand-item--active' : ''}`}
                      onClick={() => setSelectedStopId(s.stop_id)}
                    >
                      <div className="twin-demand-item__head">
                        <span>{s.stop_name}</span>
                        <strong>{s.trips_30d} trips</strong>
                      </div>
                      <div className="twin-demand-bar">
                        <div style={{ width: `${Math.max(4, Math.round(s.intensity * 100))}%` }} />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          </aside>
        )}
      </div>
    </AdminLayout>
  )
}
