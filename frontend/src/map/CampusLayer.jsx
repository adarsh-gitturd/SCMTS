import { memo, useEffect, useMemo, useState } from 'react'
import { Polygon, Polyline, Popup } from 'react-leaflet'
import { buildWalkGraph, findWalkPath } from './walkGraph.js'

const CAMPUS_BASE = '/campuses/vit-vellore'

const BUILDING_STYLE = { color: '#64748b', weight: 1, fillColor: '#cbd5e1', fillOpacity: 0.35 }
const ROAD_STYLE = { color: '#475569', weight: 3, opacity: 0.45 }
const WALKWAY_STYLE = { color: '#16a34a', weight: 2, opacity: 0.55, dashArray: '4 4' }
const WALK_ROUTE_STYLE = { color: '#059669', weight: 4, opacity: 0.9, dashArray: '6 6' }

function toLatLngLine(coords) {
  return coords.map(([lng, lat]) => [lat, lng])
}

function toLatLngPoly(rings) {
  return rings.map((ring) => ring.map(([lng, lat]) => [lat, lng]))
}

async function fetchJson(url) {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

// Optional campus map overlays (buildings, drivable shuttle roads, pedestrian
// walkways) plus shortest walking path from the student's origin to their
// recommended boarding stop.
function CampusLayer({ showBuildings, showRoads, showWalkways, walkFrom, walkTo }) {
  const [buildings, setBuildings] = useState(null)
  const [roads, setRoads] = useState(null)
  const [walkways, setWalkways] = useState(null)

  useEffect(() => {
    if (!showBuildings || buildings !== null) return undefined
    let cancelled = false
    fetchJson(`${CAMPUS_BASE}/buildings.geojson`).then((data) => {
      if (!cancelled) setBuildings(data?.features ?? [])
    })
    return () => {
      cancelled = true
    }
  }, [showBuildings, buildings])

  useEffect(() => {
    if (!showRoads || roads !== null) return undefined
    let cancelled = false
    fetchJson(`${CAMPUS_BASE}/roads.geojson`).then((data) => {
      if (!cancelled) setRoads(data?.features ?? [])
    })
    return () => {
      cancelled = true
    }
  }, [showRoads, roads])

  const needWalkways = showWalkways || (walkFrom != null && walkTo != null)
  useEffect(() => {
    if (!needWalkways || walkways !== null) return undefined
    let cancelled = false
    fetchJson(`${CAMPUS_BASE}/walkways.geojson`).then((data) => {
      if (!cancelled) setWalkways(data ?? { features: [] })
    })
    return () => {
      cancelled = true
    }
  }, [needWalkways, walkways])

  const walkGraph = useMemo(() => (walkways ? buildWalkGraph(walkways) : null), [walkways])
  const walkPath = useMemo(() => {
    if (!walkGraph || !walkFrom || !walkTo) return null
    return findWalkPath(walkGraph, walkFrom, walkTo)
  }, [walkGraph, walkFrom, walkTo])

  return (
    <>
      {showBuildings &&
        (buildings ?? []).map((f, idx) => {
          const rings = f?.geometry?.type === 'Polygon' ? f.geometry.coordinates : null
          if (!rings) return null
          const name = f.properties?.name || 'Campus building'
          return (
            <Polygon key={f.properties?.osm_id ?? idx} positions={toLatLngPoly(rings)} pathOptions={BUILDING_STYLE}>
              <Popup>{name}</Popup>
            </Polygon>
          )
        })}

      {showRoads &&
        (roads ?? []).map((f, idx) => {
          const coords = f?.geometry?.type === 'LineString' ? f.geometry.coordinates : null
          if (!coords || coords.length < 2) return null
          return (
            <Polyline key={f.properties?.osm_id ?? idx} positions={toLatLngLine(coords)} pathOptions={ROAD_STYLE}>
              {f.properties?.name && <Popup>{f.properties.name} (Bus road)</Popup>}
            </Polyline>
          )
        })}

      {showWalkways &&
        (walkways?.features ?? []).map((f, idx) => {
          const coords = f?.geometry?.type === 'LineString' ? f.geometry.coordinates : null
          if (!coords || coords.length < 2) return null
          return (
            <Polyline key={f.properties?.osm_id ?? idx} positions={toLatLngLine(coords)} pathOptions={WALKWAY_STYLE} />
          )
        })}

      {walkPath && walkPath.path.length >= 2 && (
        <Polyline positions={walkPath.path} pathOptions={WALK_ROUTE_STYLE}>
          <Popup>
            Walk to boarding stop: {walkPath.distanceM} m (~{walkPath.walkMinutes} min)
          </Popup>
        </Polyline>
      )}
    </>
  )
}

export default memo(CampusLayer)
