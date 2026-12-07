// Pure-JS pedestrian walkway graph and shortest-path router (Dijkstra) for
// campus GeoJSON packs (e.g. /campuses/vit-vellore/walkways.geojson).
// No React or browser dependencies; verifiable with: node src/map/walkGraph.check.js

const EARTH_R = 6371000
const WALK_M_PER_MIN = 80 // ~4.8 km/h walking speed

export function haversineM(lat1, lng1, lat2, lng2) {
  const toRad = Math.PI / 180
  const p1 = lat1 * toRad
  const p2 = lat2 * toRad
  const dp = (lat2 - lat1) * toRad
  const dl = (lng2 - lng1) * toRad
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2
  return 2 * EARTH_R * Math.asin(Math.sqrt(Math.min(1, a)))
}

function nodeKey(lat, lng) {
  return `${lat.toFixed(6)},${lng.toFixed(6)}`
}

// Builds an undirected weighted graph from a GeoJSON FeatureCollection of LineStrings.
export function buildWalkGraph(geojson) {
  const nodes = new Map() // key -> [lat, lng]
  const adj = new Map() // key -> Array<{ to, w }>

  const features = Array.isArray(geojson?.features) ? geojson.features : []
  for (const f of features) {
    const coords = f?.geometry?.type === 'LineString' ? f.geometry.coordinates : null
    if (!Array.isArray(coords) || coords.length < 2) continue
    for (let i = 0; i < coords.length - 1; i += 1) {
      const [lng1, lat1] = coords[i]
      const [lng2, lat2] = coords[i + 1]
      if (!Number.isFinite(lat1) || !Number.isFinite(lng1) || !Number.isFinite(lat2) || !Number.isFinite(lng2)) {
        continue
      }
      const k1 = nodeKey(lat1, lng1)
      const k2 = nodeKey(lat2, lng2)
      if (k1 === k2) continue
      if (!nodes.has(k1)) nodes.set(k1, [lat1, lng1])
      if (!nodes.has(k2)) nodes.set(k2, [lat2, lng2])
      const w = haversineM(lat1, lng1, lat2, lng2)
      if (!adj.has(k1)) adj.set(k1, [])
      if (!adj.has(k2)) adj.set(k2, [])
      adj.get(k1).push({ to: k2, w })
      adj.get(k2).push({ to: k1, w })
    }
  }
  return { nodes, adj }
}

function nearestNode(graph, lat, lng) {
  let bestKey = null
  let bestD = Infinity
  for (const [k, [nLat, nLng]] of graph.nodes) {
    const d = haversineM(lat, lng, nLat, nLng)
    if (d < bestD) {
      bestD = d
      bestKey = k
    }
  }
  return bestKey
}

// Computes the shortest pedestrian path between two { lat, lng } points.
// Returns { path: [[lat, lng], ...], distanceM, walkMinutes } or null if unreachable.
export function findWalkPath(graph, from, to) {
  if (!graph || graph.nodes.size === 0 || !from || !to) return null
  const start = nearestNode(graph, from.lat, from.lng)
  const goal = nearestNode(graph, to.lat, to.lng)
  if (!start || !goal) return null

  const dist = new Map([[start, 0]])
  const prev = new Map()
  const visited = new Set()

  // Simple priority queue via array (campus graphs have ~1-3k nodes; runs in <5ms).
  const heap = [[0, start]]
  const push = (item) => {
    heap.push(item)
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p][0] <= heap[i][0]) break
      ;[heap[p], heap[i]] = [heap[i], heap[p]]
      i = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()
    if (heap.length > 0) {
      heap[0] = last
      let i = 0
      while (true) {
        let s = i
        const l = 2 * i + 1
        const r = 2 * i + 2
        if (l < heap.length && heap[l][0] < heap[s][0]) s = l
        if (r < heap.length && heap[r][0] < heap[s][0]) s = r
        if (s === i) break
        ;[heap[s], heap[i]] = [heap[i], heap[s]]
        i = s
      }
    }
    return top
  }

  while (heap.length > 0) {
    const [d, u] = pop()
    if (visited.has(u)) continue
    visited.add(u)
    if (u === goal) break
    const edges = graph.adj.get(u)
    if (!edges) continue
    for (const { to: v, w } of edges) {
      if (visited.has(v)) continue
      const nd = d + w
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd)
        prev.set(v, u)
        push([nd, v])
      }
    }
  }

  if (start !== goal && !prev.has(goal)) return null

  const path = []
  let cur = goal
  while (cur !== undefined) {
    path.push(graph.nodes.get(cur))
    cur = prev.get(cur)
  }
  path.reverse()

  const distanceM = Math.round(dist.get(goal) ?? 0)
  return {
    path,
    distanceM,
    walkMinutes: Math.max(1, Math.ceil(distanceM / WALK_M_PER_MIN)),
  }
}
