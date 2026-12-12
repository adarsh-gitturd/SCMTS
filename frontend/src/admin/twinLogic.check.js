import assert from 'node:assert/strict'
import {
  adjustExtraBuses,
  EMPTY_SCENARIO,
  formatWaitDelta,
  overlaySimulatedBuses,
  toggleDisabledBus,
} from './twinLogic.js'

let sc = toggleDisabledBus(EMPTY_SCENARIO, 4)
sc = toggleDisabledBus(sc, 1)
assert.deepEqual(sc.disabled_bus_ids, [1, 4])
sc = toggleDisabledBus(sc, 1)
assert.deepEqual(sc.disabled_bus_ids, [4])

sc = adjustExtraBuses(sc, 2, 1)
sc = adjustExtraBuses(sc, 2, 1)
assert.equal(sc.extra_buses_by_route[2], 2)
sc = adjustExtraBuses(sc, 2, -2)
assert.equal(sc.extra_buses_by_route[2], undefined)

assert.equal(formatWaitDelta(0), '0.0 min')
assert.equal(formatWaitDelta(2.4), '+2.4 min')
assert.equal(formatWaitDelta(-1.3), '-1.3 min')

const live = new Map([
  [1, { bus_id: 1, status: 'on_route', speed: 24 }],
  [2, { bus_id: 2, status: 'on_route', speed: 22 }],
])
const overlaid = overlaySimulatedBuses(live, [2])
assert.equal(overlaid.get(1).status, 'on_route')
assert.equal(overlaid.get(2).status, 'out_of_service')
assert.equal(overlaid.get(2).speed, 0)

console.log('twinLogic: all checks passed')
