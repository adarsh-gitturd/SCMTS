import assert from 'node:assert/strict'
import {
  busErrorMessage,
  busIsGone,
  parseAdminBusesResponse,
  sortBuses,
  validateBusForm,
} from './busLogic.js'

// parseAdminBusesResponse
{
  const parsed = parseAdminBusesResponse({
    buses: [
      { id: 2, plate: 'KL-07-CB-1102', route_id: 1, route_name: 'R1', driver_id: null, driver_name: null },
      { id: 0, plate: 'BAD', route_id: null, driver_id: null },
      { id: 1, plate: 'KL-07-CB-1101', route_id: null, route_name: null, driver_id: 7, driver_name: 'Ravi' },
    ],
    drivers: [
      { id: 7, name: 'Ravi' },
      { id: -1, name: 'Bad' },
    ],
  })
  assert.equal(parsed.buses.length, 2)
  assert.equal(parsed.drivers.length, 1)
  assert.deepEqual(
    sortBuses(parsed.buses).map((b) => b.id),
    [1, 2],
  )
}

// validateBusForm
{
  const ok = validateBusForm({ plate: ' KL-07-CB-1101 ', routeId: '1', driverId: '7' })
  assert.deepEqual(ok, { body: { plate: 'KL-07-CB-1101', route_id: 1, driver_id: 7 } })

  const unassigned = validateBusForm({ plate: 'BUS-9', routeId: '', driverId: '' })
  assert.deepEqual(unassigned, { body: { plate: 'BUS-9', route_id: null, driver_id: null } })

  const empty = validateBusForm({ plate: '  ', routeId: '', driverId: '' })
  assert.ok(empty.errors.plate)

  const tooLong = validateBusForm({ plate: '123456789012345678901', routeId: '', driverId: '' })
  assert.ok(tooLong.errors.plate)

  const ctrl = validateBusForm({ plate: 'KL\n07', routeId: '', driverId: '' })
  assert.ok(ctrl.errors.plate)

  const badRoute = validateBusForm({ plate: 'BUS-1', routeId: '0', driverId: '' })
  assert.ok(badRoute.errors.routeId)
}

// busErrorMessage & busIsGone
{
  assert.equal(busErrorMessage(401, 'unauthorized'), null)
  assert.match(busErrorMessage(409, 'driver is already assigned to another bus'), /driver/i)
  assert.match(busErrorMessage(409, 'plate already exists'), /plate/i)
  assert.equal(busIsGone(404), true)
  assert.equal(busIsGone(409), false)
}

console.log('busLogic: all checks passed')
