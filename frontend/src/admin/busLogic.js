// Pure helpers for /admin/buses. No React or fetch imports.

const PLATE_MAX = 20

function isPositiveInt(n) {
  return Number.isInteger(n) && n > 0
}

function hasControlChars(s) {
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i)
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true
  }
  return false
}

export function parseAdminBusesResponse(data) {
  if (!data || typeof data !== 'object') return { buses: [], drivers: [] }
  const buses = Array.isArray(data.buses)
    ? data.buses.filter(
        (b) =>
          b &&
          typeof b === 'object' &&
          isPositiveInt(b.id) &&
          typeof b.plate === 'string' &&
          b.plate.length > 0 &&
          (b.route_id === null || isPositiveInt(b.route_id)) &&
          (b.driver_id === null || isPositiveInt(b.driver_id)),
      )
    : []
  const drivers = Array.isArray(data.drivers)
    ? data.drivers.filter(
        (d) => d && typeof d === 'object' && isPositiveInt(d.id) && typeof d.name === 'string' && d.name.length > 0,
      )
    : []
  return { buses, drivers }
}

export function sortBuses(buses) {
  return [...buses].sort((a, b) => a.id - b.id)
}

// Validates { plate, routeId, driverId } from form inputs (strings).
// Returns { body } on success or { errors } on failure.
export function validateBusForm({ plate, routeId, driverId }) {
  const errors = {}
  const trimmed = typeof plate === 'string' ? plate.trim() : ''
  if (trimmed === '') {
    errors.plate = 'Enter a plate number.'
  } else if ([...trimmed].length > PLATE_MAX) {
    errors.plate = `Plate must be at most ${PLATE_MAX} characters.`
  } else if (hasControlChars(trimmed)) {
    errors.plate = 'Plate cannot contain control characters.'
  }

  let parsedRoute = null
  if (routeId !== '' && routeId !== null && routeId !== undefined) {
    const n = Number(routeId)
    if (!isPositiveInt(n)) errors.routeId = 'Choose a valid route.'
    else parsedRoute = n
  }

  let parsedDriver = null
  if (driverId !== '' && driverId !== null && driverId !== undefined) {
    const n = Number(driverId)
    if (!isPositiveInt(n)) errors.driverId = 'Choose a valid driver.'
    else parsedDriver = n
  }

  if (Object.keys(errors).length > 0) return { errors }
  return { body: { plate: trimmed, route_id: parsedRoute, driver_id: parsedDriver } }
}

export function busErrorMessage(status, serverMessage) {
  if (status === 401) return null
  if (status === 403) return 'You do not have permission to change buses.'
  if (status === 404) return 'That bus no longer exists. The list has been refreshed.'
  if (status === 409) {
    if (typeof serverMessage === 'string' && serverMessage.includes('driver')) {
      return 'That driver is already assigned to another bus.'
    }
    return 'A bus with that plate already exists.'
  }
  if (status === 400) {
    if (typeof serverMessage === 'string' && serverMessage.includes('driver')) {
      return 'Selected driver account was not found.'
    }
    if (typeof serverMessage === 'string' && serverMessage.includes('route')) {
      return 'Selected route was not found.'
    }
    return 'Please check the bus details and try again.'
  }
  return 'Could not save bus. Please try again.'
}

export function busIsGone(status) {
  return status === 404
}
