// Pure helpers for the Phase 8 Admin Digital Twin Workbench.
// Safe to check directly in Node via twinLogic.check.js.

export const EMPTY_SCENARIO = {
  disabled_bus_ids: [],
  extra_buses_by_route: {},
  delay_route_id: 0,
  extra_delay_min: 0,
  demand_multiplier: 1.0,
}

export function toggleDisabledBus(scenario, busId) {
  const cur = scenario.disabled_bus_ids ?? []
  const exists = cur.includes(busId)
  const next = exists ? cur.filter((id) => id !== busId) : [...cur, busId].sort((a, b) => a - b)
  return { ...scenario, disabled_bus_ids: next }
}

export function adjustExtraBuses(scenario, routeId, delta) {
  const map = { ...(scenario.extra_buses_by_route ?? {}) }
  const cur = Number(map[routeId] ?? 0)
  const next = Math.max(-5, Math.min(8, cur + delta))
  if (next === 0) delete map[routeId]
  else map[routeId] = next
  return { ...scenario, extra_buses_by_route: map }
}

export function formatWaitDelta(delta) {
  if (!Number.isFinite(delta) || delta === 0) return '0.0 min'
  return delta > 0 ? `+${delta.toFixed(1)} min` : `${delta.toFixed(1)} min`
}

// Applies simulated breakdowns onto the live bus Map so disabled shuttles
// visually appear out_of_service on the 3D Admin Digital Twin.
export function overlaySimulatedBuses(liveBuses, disabledBusIds) {
  if (!disabledBusIds || disabledBusIds.length === 0) return liveBuses
  const off = new Set(disabledBusIds)
  const next = new Map()
  for (const [id, bus] of liveBuses.entries()) {
    next.set(id, off.has(id) ? { ...bus, status: 'out_of_service', speed: 0 } : bus)
  }
  return next
}
