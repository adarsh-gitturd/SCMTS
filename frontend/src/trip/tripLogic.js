// Pure helpers for the trip request. No imports, no side effects, so they can be
// checked from node: node src/trip/tripLogic.check.js

export function sortStopsByName(stops) {
  return [...stops].sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? '')) || a.id - b.id)
}

// Body for POST /api/trip/create, field names as in docs/API.md.
export function buildTripRequest(origin, destStopId) {
  return { origin: { lat: origin.lat, lng: origin.lng }, destination: { stop_id: destStopId } }
}

function validRecommendation(r) {
  return (
    r !== null &&
    typeof r === 'object' &&
    Number.isInteger(r.bus_id) &&
    Number.isInteger(r.route_id) &&
    Number.isInteger(r.board_stop_id) &&
    Number.isInteger(r.eta_minutes) &&
    r.eta_minutes >= 0 &&
    Number.isInteger(r.distance_m) &&
    Number.isInteger(r.rank)
  )
}

// 201 body -> result kept in state, or null if the body is not usable.
// Recommendations keep the API's order and values; malformed entries are dropped.
export function parseTripResponse(data, destStopId) {
  if (!data || typeof data !== 'object') return null
  if (!Number.isInteger(data.trip_id) || data.trip_id <= 0) return null
  if (!Array.isArray(data.recommendations)) return null
  return {
    trip_id: data.trip_id,
    destination_stop_id: destStopId,
    recommendations: data.recommendations.filter(validRecommendation).map((r) => {
      const item = {
        bus_id: r.bus_id,
        route_id: r.route_id,
        board_stop_id: r.board_stop_id,
        eta_minutes: r.eta_minutes,
        distance_m: r.distance_m,
        rank: r.rank,
      }
      if (Number.isInteger(r.walk_distance_m) && r.walk_distance_m >= 0) item.walk_distance_m = r.walk_distance_m
      if (Number.isInteger(r.eta_low_min) && r.eta_low_min >= 0) item.eta_low_min = r.eta_low_min
      if (Number.isInteger(r.eta_high_min) && r.eta_high_min >= 0) item.eta_high_min = r.eta_high_min
      if (Number.isInteger(r.ride_minutes) && r.ride_minutes >= 0) item.ride_minutes = r.ride_minutes
      if (r.eta_source === 'ml' || r.eta_source === 'rule') item.eta_source = r.eta_source
      if (r.crowding === 'low' || r.crowding === 'moderate' || r.crowding === 'high') item.crowding = r.crowding
      return item
    }),
  }
}

// Our own wording per status; server error text is never shown.
// null = show nothing (401: the client's logout flow takes over).
export function tripErrorMessage(status) {
  switch (status) {
    case 0:
      return 'Cannot reach the server. Check your connection and try again.'
    case 400:
      return 'Your trip request was not valid. Please choose the stops again.'
    case 401:
      return null
    case 403:
      return 'Only students can request a trip.'
    case 404:
      return 'That stop no longer exists. Reload the page and choose another.'
    default:
      return 'Something went wrong on the server. Please try again.'
  }
}

// Why we fell back to picking an origin stop (reason from geolocation.js).
export function originFallbackMessage(reason) {
  switch (reason) {
    case 'denied':
      return 'Location permission is off. Choose the stop you are at instead.'
    case 'timeout':
      return 'Finding your location took too long. Choose the stop you are at instead.'
    case 'unsupported':
      return 'This browser cannot share your location here. Choose the stop you are at instead.'
    default:
      return 'Your location is not available right now. Choose the stop you are at instead.'
  }
}

export function stopLabel(stopsById, id) {
  const s = stopsById.get(id)
  return s && typeof s.name === 'string' && s.name !== '' ? s.name : `Stop #${id}`
}

const QUICK_STOP_MATCHERS = [
  { label: 'Main Gate', re: /main\s*gate/i },
  { label: 'PRP', re: /\bprp\b|pearl\s*research/i },
  { label: 'SJT', re: /\bsjt\b|silver\s*jubilee/i },
  { label: 'Tech Tower', re: /\btt\b|technology\s*tower/i },
  { label: 'SMV', re: /\bsmv\b|hexagon/i },
  { label: "Men's Hostels", re: /\bmh\b|men'?s\s*hostel|\bq[\s-]*block|\bk[\s-]*block/i },
  { label: "Ladies' Hostels", re: /ladies|lh\b/i },
  { label: 'Library', re: /library/i },
]

// Returns up to `limit` popular campus stops [{ id, label, name }] for 1-tap mobile chips.
export function quickCampusStops(stops, limit = 6) {
  if (!Array.isArray(stops) || stops.length === 0) return []
  const picked = []
  const used = new Set()
  for (const m of QUICK_STOP_MATCHERS) {
    if (picked.length >= limit) break
    const hit = stops.find((s) => s && !used.has(s.id) && m.re.test(String(s.name ?? '')))
    if (hit) {
      used.add(hit.id)
      picked.push({ id: hit.id, label: m.label, name: hit.name })
    }
  }
  return picked
}
