import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { STATUS_INFO } from './busIcons.js'
import { isStale } from './liveBusLogic.js'
import { buildWalkGraph, findWalkPath } from './walkGraph.js'

maplibregl.setWorkerUrl(maplibreWorkerUrl)

const CAMPUS_BASE = '/campuses/vit-vellore'
const VIT_CENTER = [79.1605, 12.9712] // [lng, lat]
const DEFAULT_ZOOM = 16.0
const PITCH_3D = 60
const BEARING_3D = -20
const EARTH_R = 6371000

const VIT_LANDMARKS = [
  { name: 'Main Gate', lng: 79.155678, lat: 12.968355 },
  { name: 'Main Building (MGR)', lng: 79.155886, lat: 12.969207 },
  { name: 'G.D. Naidu (GDN)', lng: 79.15493, lat: 12.969972 },
  { name: 'Anna Auditorium', lng: 79.155674, lat: 12.969946 },
  { name: 'Central Library', lng: 79.156858, lat: 12.969328 },
  { name: 'SMV (The Hexagon)', lng: 79.157735, lat: 12.969098 },
  { name: 'Technology Tower (TT)', lng: 79.159516, lat: 12.970636 },
  { name: 'Silver Jubilee Tower (SJT)', lng: 79.163853, lat: 12.971003 },
  { name: 'Pearl Research Park (PRP)', lng: 79.166278, lat: 12.971254 },
  { name: 'MGB', lng: 79.167931, lat: 12.972075 },
  { name: 'Q & R Towers (MH)', lng: 79.16346, lat: 12.9736 },
  { name: "Ladies' Hostels", lng: 79.1618, lat: 12.9710 },
  { name: 'Outdoor Stadium', lng: 79.160074, lat: 12.975971 },
]

const ROUTE_PALETTE_LIGHT = ['#2563eb', '#7c3aed', '#0d9488', '#db2777', '#d97706', '#0284c7']
const ROUTE_PALETTE_DARK = ['#38bdf8', '#a78bfa', '#2dd4bf', '#f472b6', '#fbbf24', '#60a5fa']

const EMPTY_FC = { type: 'FeatureCollection', features: [] }

function routeColor(id, dark) {
  const pal = dark ? ROUTE_PALETTE_DARK : ROUTE_PALETTE_LIGHT
  return pal[Math.abs((id ?? 1) - 1) % pal.length]
}

function validPath(path) {
  return (
    Array.isArray(path) &&
    path.length >= 2 &&
    path.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))
  )
}

// Offset (lng, lat) by local meter offsets (eastM, northM).
function offsetMeters(lng, lat, eastM, northM) {
  const dLat = (northM / EARTH_R) * (180 / Math.PI)
  const dLng = (eastM / (EARTH_R * Math.cos((lat * Math.PI) / 180))) * (180 / Math.PI)
  return [lng + dLng, lat + dLat]
}

// Build a 3D oriented rectangle polygon around (lng, lat) rotated by headingRad (0 = East, pi/2 = North).
function orientedBox(lng, lat, halfLenM, halfWidM, headingRad) {
  const c = Math.cos(headingRad)
  const s = Math.sin(headingRad)
  const corners = [
    [halfLenM, halfWidM],
    [halfLenM, -halfWidM],
    [-halfLenM, -halfWidM],
    [-halfLenM, halfWidM],
  ]
  const ring = corners.map(([lx, ly]) => offsetMeters(lng, lat, lx * c - ly * s, lx * s + ly * c))
  ring.push(ring[0])
  return ring
}

// Build 3D volumetric WebGL features for all active shuttles (chassis + roof AC pod + ground halo).
function buildBuses3DGeoJSON(records, topBusId, clockSkewMs) {
  const now = Date.now() + clockSkewMs
  const features = []
  const haloFeatures = []

  for (const rec of records) {
    const { bus, curLng, curLat, heading } = rec
    const stale = isStale(bus, now)
    const isTop = bus.bus_id === topBusId

    let bodyColor = '#10b981' // on_route emerald shuttle
    if (bus.status === 'delayed') bodyColor = '#f59e0b'
    else if (bus.status === 'break') bodyColor = '#6366f1'
    else if (bus.status === 'out_of_service') bodyColor = '#64748b'
    if (stale) bodyColor = '#94a3b8'

    haloFeatures.push({
      type: 'Feature',
      properties: { bus_id: bus.bus_id, top: isTop, color: isTop ? '#f97316' : bodyColor },
      geometry: { type: 'Point', coordinates: [curLng, curLat] },
    })

    // 1. Main 3D bus body (12m x 3.8m, height 0.35m -> 3.9m)
    features.push({
      type: 'Feature',
      properties: {
        bus_id: bus.bus_id,
        color: bodyColor,
        base: 0.35,
        height: 3.9,
      },
      geometry: { type: 'Polygon', coordinates: [orientedBox(curLng, curLat, 6.0, 1.9, heading)] },
    })

    // 2. White/silver 3D roof cap & AC pod (8.4m x 2.8m, height 3.9m -> 4.45m)
    features.push({
      type: 'Feature',
      properties: {
        bus_id: bus.bus_id,
        color: isTop ? '#fff7ed' : '#f8fafc',
        base: 3.9,
        height: 4.45,
      },
      geometry: { type: 'Polygon', coordinates: [orientedBox(curLng, curLat, 4.2, 1.4, heading)] },
    })

    // 3. Front windshield hood accent so direction of travel is unmistakable
    const frontCenter = offsetMeters(curLng, curLat, Math.cos(heading) * 4.7, Math.sin(heading) * 4.7)
    features.push({
      type: 'Feature',
      properties: {
        bus_id: bus.bus_id,
        color: '#0f172a',
        base: 1.9,
        height: 3.55,
      },
      geometry: { type: 'Polygon', coordinates: [orientedBox(frontCenter[0], frontCenter[1], 1.35, 1.95, heading)] },
    })
  }

  return {
    meshes: { type: 'FeatureCollection', features },
    halos: { type: 'FeatureCollection', features: haloFeatures },
  }
}

// Animated directional dash frames for highlighted shuttle routes.
const FLOW_DASH_SEQ = [
  [0, 3, 2],
  [0.5, 3, 1.5],
  [1, 3, 1],
  [1.5, 3, 0.5],
  [2, 3, 0],
  [0, 0.5, 2, 2.5],
  [0, 1, 2, 2],
  [0, 1.5, 2, 1.5],
  [0, 2, 2, 1],
  [0, 2.5, 2, 0.5],
]

// Pure custom 3D VIT Vellore Campus World style (supports 'light', 'golden', 'satellite', and 'dark').
function buildCampusWorldStyle(theme, data) {
  const dark = theme === 'dark'
  const sat = theme === 'satellite'
  const golden = theme === 'golden'

  const sources = {
    ground: { type: 'geojson', data: data.ground },
    greenery: { type: 'geojson', data: data.greenery },
    roads: { type: 'geojson', data: data.roads },
    walkways: { type: 'geojson', data: data.walkways },
    shuttleRoutes: { type: 'geojson', data: data.routes },
    walkRoute: { type: 'geojson', data: data.walkRoute },
    stops: { type: 'geojson', data: data.stops },
    busHalos: { type: 'geojson', data: EMPTY_FC },
    trees3d: { type: 'geojson', data: data.trees3d },
    buildings: { type: 'geojson', data: data.buildings },
    buildingDetails: { type: 'geojson', data: data.buildingDetails },
    buses3d: { type: 'geojson', data: EMPTY_FC },
  }

  if (sat) {
    sources.satellite = {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imagery &copy; Esri',
    }
  }

  const baseLayers = [
    {
      id: 'world-bg',
      type: 'background',
      paint: { 'background-color': dark ? '#090f1d' : sat ? '#1a241e' : golden ? '#efe6d5' : '#e2e8dc' },
    },
  ]

  if (sat) {
    baseLayers.push({
      id: 'satellite-ground',
      type: 'raster',
      source: 'satellite',
      paint: { 'raster-opacity': 0.94, 'raster-contrast': 0.08 },
    })
  } else {
    baseLayers.push(
      {
        id: 'ground-fill',
        type: 'fill',
        source: 'ground',
        paint: {
          'fill-color': [
            'match',
            ['get', 'zone'],
            'campus',
            dark ? '#111a2e' : golden ? '#f6efe2' : '#edf2e6',
            dark ? '#090f1d' : golden ? '#e7dcc8' : '#dfe7d7',
          ],
        },
      },
      {
        id: 'campus-border',
        type: 'line',
        source: 'ground',
        filter: ['==', ['get', 'zone'], 'campus'],
        paint: {
          'line-color': dark ? '#1e3a5f' : golden ? '#d4bfa0' : '#cbd5c0',
          'line-width': 2,
          'line-dasharray': [4, 3],
        },
      },
    )
  }

  return {
    version: 8,
    sky: dark
      ? {
          'sky-color': '#070d1a',
          'sky-horizon-blend': 0.45,
          'horizon-color': '#1e293b',
          'horizon-fog-blend': 0.52,
          'fog-color': '#0f172a',
          'fog-ground-blend': 0.38,
        }
      : golden
        ? {
            'sky-color': '#3b82f6',
            'sky-horizon-blend': 0.62,
            'horizon-color': '#fdba74',
            'horizon-fog-blend': 0.65,
            'fog-color': '#fef3c7',
            'fog-ground-blend': 0.34,
          }
        : {
            'sky-color': '#60a5fa',
            'sky-horizon-blend': 0.48,
            'horizon-color': '#e0f2fe',
            'horizon-fog-blend': 0.56,
            'fog-color': '#f1f5f9',
            'fog-ground-blend': 0.32,
          },
    light: {
      anchor: 'map',
      color: dark ? '#c7d2fe' : golden ? '#fed7aa' : '#fff9eb',
      intensity: dark ? 0.54 : golden ? 0.68 : 0.6,
      position: golden ? [1.65, 248, 24] : [1.38, 138, 40],
    },
    sources,
    layers: [
      ...baseLayers,

      // 2. Campus lawns, gardens, Outdoor Stadium pitch, and VIT Lake
      {
        id: 'greenery-fill',
        type: 'fill',
        source: 'greenery',
        paint: {
          'fill-color': [
            'match',
            ['get', 'kind'],
            'water',
            dark ? '#0369a1' : '#38bdf8',
            'pitch',
            dark ? '#065f46' : '#86efac',
            dark ? '#064e3b' : '#bbf7d0',
          ],
          'fill-opacity': sat ? 0.25 : dark ? 0.72 : 0.9,
        },
      },
      {
        id: 'greenery-border',
        type: 'line',
        source: 'greenery',
        paint: {
          'line-color': [
            'match',
            ['get', 'kind'],
            'water',
            dark ? '#0ea5e9' : '#0284c7',
            dark ? '#047857' : '#4ade80',
          ],
          'line-width': 1.2,
          'line-opacity': 0.55,
        },
      },

      // 3. Student Pedestrian Pathways (warm brick/stone walkways that scale in meters!)
      {
        id: 'walkways-casing',
        type: 'line',
        source: 'walkways',
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' },
        paint: {
          'line-color': dark ? '#1e293b' : '#d6d3c9',
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 1.4, 18, 12],
          'line-opacity': 0.85,
        },
      },
      {
        id: 'walkways-surface',
        type: 'line',
        source: 'walkways',
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' },
        paint: {
          'line-color': dark ? '#334155' : '#f5ebe0',
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 0.9, 18, 8],
          'line-opacity': 0.95,
        },
      },

      // 4. Physical Asphalt Campus Roads (meters-scaled curbs + asphalt + center lane markings!)
      {
        id: 'roads-curb',
        type: 'line',
        source: 'roads',
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' },
        paint: {
          'line-color': dark ? '#0f172a' : '#94a3b8',
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 3.2, 18, 34],
        },
      },
      {
        id: 'roads-asphalt',
        type: 'line',
        source: 'roads',
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' },
        paint: {
          'line-color': dark ? '#1e293b' : '#475569',
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 2.4, 18, 28],
        },
      },
      {
        id: 'roads-centerline',
        type: 'line',
        source: 'roads',
        layout: { 'line-cap': 'butt', 'line-join': 'round', visibility: 'visible' },
        paint: {
          'line-color': dark ? '#475569' : '#cbd5e1',
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, 0.5, 18, 2],
          'line-dasharray': [3, 3],
          'line-opacity': 0.75,
        },
      },

      // 5. Color-coded Shuttle Route Ribbons on the Roads.
      // When a shuttle is clicked, its route gets a wide luminous halo + full opacity
      // while non-selected routes dim so the bus's full path stands out clearly.
      // NOTE: MapLibre requires ['zoom'] to be in a top-level interpolate expression.
      {
        id: 'shuttle-routes-glow',
        type: 'line',
        source: 'shuttleRoutes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': [
            'interpolate',
            ['exponential', 2],
            ['zoom'],
            14,
            ['case', ['==', ['get', 'highlighted'], true], 12, 5],
            18,
            ['case', ['==', ['get', 'highlighted'], true], 38, 22],
          ],
          'line-blur': ['case', ['==', ['get', 'highlighted'], true], 6, 4],
          'line-opacity': [
            'case',
            ['==', ['get', 'highlighted'], true],
            0.72,
            ['==', ['get', 'dimmed'], true],
            0.06,
            dark ? 0.45 : 0.3,
          ],
        },
      },
      {
        id: 'shuttle-routes-highlight-casing',
        type: 'line',
        source: 'shuttleRoutes',
        filter: ['==', ['get', 'highlighted'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 7, 18, 18],
          'line-opacity': 0.95,
        },
      },
      {
        id: 'shuttle-routes-core',
        type: 'line',
        source: 'shuttleRoutes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': [
            'interpolate',
            ['exponential', 2],
            ['zoom'],
            14,
            ['case', ['==', ['get', 'highlighted'], true], 4.5, 2.2],
            18,
            ['case', ['==', ['get', 'highlighted'], true], 12, 8],
          ],
          'line-opacity': [
            'case',
            ['==', ['get', 'highlighted'], true],
            1.0,
            ['==', ['get', 'dimmed'], true],
            0.16,
            0.9,
          ],
        },
      },
      {
        id: 'shuttle-routes-flow',
        type: 'line',
        source: 'shuttleRoutes',
        filter: ['==', ['get', 'highlighted'], true],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': 'rgba(255, 255, 255, 0.88)',
          'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 2.0, 18, 5.2],
          'line-dasharray': FLOW_DASH_SEQ[0],
          'line-opacity': 0.85,
        },
      },

      // 6. Active Student Walking Path (glowing emerald guide)
      {
        id: 'walk-route-glow',
        type: 'line',
        source: 'walkRoute',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#10b981',
          'line-width': 10,
          'line-blur': 4,
          'line-opacity': 0.45,
        },
      },
      {
        id: 'walk-route-line',
        type: 'line',
        source: 'walkRoute',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': dark ? '#34d399' : '#059669',
          'line-width': 4,
          'line-dasharray': [2, 1.5],
        },
      },

      // 7. Shuttle Stop Pads & Bus Ground Halos
      {
        id: 'stops-halo',
        type: 'circle',
        source: 'stops',
        paint: {
          'circle-radius': [
            'case',
            ['==', ['get', 'selected'], true],
            15,
            ['==', ['get', 'onHighlightedRoute'], true],
            13,
            9,
          ],
          'circle-color': [
            'case',
            ['==', ['get', 'selected'], true],
            '#f97316',
            ['==', ['get', 'onHighlightedRoute'], true],
            ['coalesce', ['get', 'routeColor'], '#2563eb'],
            dark ? '#38bdf8' : '#2563eb',
          ],
          'circle-opacity': ['case', ['==', ['get', 'onHighlightedRoute'], true], 0.42, 0.28],
          'circle-pitch-alignment': 'map',
        },
      },
      {
        id: 'stops-dot',
        type: 'circle',
        source: 'stops',
        paint: {
          'circle-radius': [
            'case',
            ['==', ['get', 'selected'], true],
            7.5,
            ['==', ['get', 'onHighlightedRoute'], true],
            6.5,
            5,
          ],
          'circle-color': ['case', ['==', ['get', 'selected'], true], '#fb923c', '#ffffff'],
          'circle-stroke-width': ['case', ['==', ['get', 'onHighlightedRoute'], true], 3, 2.5],
          'circle-stroke-color': [
            'case',
            ['==', ['get', 'selected'], true],
            '#ea580c',
            ['==', ['get', 'onHighlightedRoute'], true],
            ['coalesce', ['get', 'routeColor'], '#1d4ed8'],
            dark ? '#38bdf8' : '#1d4ed8',
          ],
          'circle-pitch-alignment': 'map',
        },
      },
      {
        id: 'bus-ground-halo',
        type: 'circle',
        source: 'busHalos',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'top'], true], 18, 11],
          'circle-color': ['get', 'color'],
          'circle-opacity': ['case', ['==', ['get', 'top'], true], 0.42, 0.22],
          'circle-blur': 0.4,
          'circle-pitch-alignment': 'map',
        },
      },

      // 8. True 3D Volumetric Trees (Brown Trunks + Layered Green Foliage Crowns!)
      {
        id: 'trees-3d',
        type: 'fill-extrusion',
        source: 'trees3d',
        paint: {
          'fill-extrusion-color': [
            'match',
            ['get', 'part'],
            'trunk',
            dark ? '#5c4033' : '#78350f',
            'crown',
            [
              'match',
              ['get', 'shade'],
              0,
              dark ? '#10b981' : '#4ade80',
              1,
              dark ? '#059669' : '#22c55e',
              dark ? '#34d399' : '#86efac',
            ],
            [
              'match',
              ['get', 'shade'],
              0,
              dark ? '#047857' : '#16a34a',
              1,
              dark ? '#065f46' : '#15803d',
              dark ? '#059669' : '#22c55e',
            ],
          ],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-opacity': 0.95,
          'fill-extrusion-vertical-gradient': true,
        },
      },

      // 9. Multi-Story Architectural 3D VIT Buildings (podiums, floor slabs, glass curtain walls, courtyards & domes!)
      {
        id: 'buildings-3d-details',
        type: 'fill-extrusion',
        source: 'buildingDetails',
        layout: { visibility: 'visible' },
        paint: {
          'fill-extrusion-color': [
            'match',
            ['get', 'part'],
            'podium',
            dark ? '#1e293b' : '#475569',
            'green_roof',
            dark ? '#059669' : '#16a34a',
            'penthouse',
            dark ? '#334155' : '#64748b',
            'dome_base',
            dark ? '#cbd5e1' : '#ffffff',
            'dome_cap',
            '#d97706',
            'slab',
            [
              'match',
              ['get', 'facade'],
              'glass_terraced',
              dark ? '#94a3b8' : '#e2e8f0',
              'glass_modern',
              dark ? '#94a3b8' : '#f1f5f9',
              'tower_modern',
              dark ? '#a5b4fc' : '#e0e7ff',
              'heritage_dome',
              '#cbd5e1',
              'hostel_highrise',
              dark ? '#64748b' : '#fef3c7',
              dark ? '#475569' : '#fff7ed',
            ],
            // 'story' (window / wall bands per floor!)
            [
              'match',
              ['get', 'facade'],
              'glass_terraced', // PRP: sleek corporate teal-blue glass curtain wall
              dark ? '#0284c7' : '#0ea5e9',
              'glass_modern', // SJT & MGB: deep sapphire architectural glazing
              dark ? '#3730a3' : '#3b82f6',
              'tower_modern', // TT: iconic indigo-titanium tower glazing
              dark ? '#4338ca' : '#6366f1',
              'courtyard_academic', // SMV Hexagon & GDN: warm ochre-sandstone academic stone
              dark ? '#0f766e' : '#fcd34d',
              'heritage_dome', // Dr. M.G.R. Main Building: crisp white heritage facade
              dark ? '#cbd5e1' : '#ffffff',
              'landmark_hall', // Anna Auditorium & Periyar Library
              dark ? '#0369a1' : '#bae6fd',
              'hostel_highrise', // Q, R, K, L, M, N, P, S, T High-Rise Hostels: warm terracotta
              dark ? '#334155' : '#ea580c',
              'hostel_midrise', // Mid-rise Men's & Ladies' Hostels: warm sandstone
              dark ? '#334155' : '#fb923c',
              dark ? '#1e293b' : '#f1f5f9',
            ],
          ],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-opacity': 0.97,
          'fill-extrusion-vertical-gradient': true,
        },
      },
      // Hit-target shell for rich whole-building click popups
      {
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'buildings',
        layout: { visibility: 'visible' },
        paint: {
          'fill-extrusion-color': '#ffffff',
          'fill-extrusion-height': ['coalesce', ['get', 'height'], 12],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.01,
        },
      },

      // 10. True 3D Oriented Shuttle Buses Gliding Along the Lanes!
      {
        id: 'buses-3d',
        type: 'fill-extrusion',
        source: 'buses3d',
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-opacity': 1,
          'fill-extrusion-vertical-gradient': true,
        },
      },
    ],
  }
}

async function fetchJson(url) {
  try {
    const res = await fetch(url)
    if (!res.ok) return EMPTY_FC
    return (await res.json()) ?? EMPTY_FC
  } catch {
    return EMPTY_FC
  }
}

export default function CampusMap3D({
  routes,
  stops,
  buses,
  busRoutes,
  routeNames,
  selectedStopId,
  highlightedRouteId = null,
  topBusId,
  clockSkewMs,
  focus,
  theme, // 'light' | 'dark'
  is3D,
  layers, // { buildings, roads, walkways }
  walkFrom,
  walkTo,
  userLocation = null,
  flyToUserSignal = 0,
  recenterSignal,
  onSelectStop,
  onSelectBus,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const [webglEpoch, setWebglEpoch] = useState(0) // bumped if iOS/mobile drops WebGL context on app resume
  const campusDataRef = useRef({
    ground: EMPTY_FC,
    buildings: EMPTY_FC,
    buildingDetails: EMPTY_FC,
    greenery: EMPTY_FC,
    trees3d: EMPTY_FC,
    roads: EMPTY_FC,
    walkways: EMPTY_FC,
  })
  // Bus glide registry: bus_id -> { bus, marker, el, popup, curLng, curLat, startLng, startLat, targetLng, targetLat, heading, t0 }
  const busStatesRef = useRef(new Map())
  const userMarkerRef = useRef(null)
  const hasFlownInRef = useRef(false)
  const userLocRef = useRef(userLocation)
  userLocRef.current = userLocation
  const latestPropsRef = useRef({ topBusId, clockSkewMs, onSelectStop, onSelectBus })
  latestPropsRef.current = { topBusId, clockSkewMs, onSelectStop, onSelectBus }

  const dark = theme === 'dark'

  const routesGeoJSON = useMemo(() => {
    const byId = new Map(stops.map((s) => [s.id, s]))
    const features = routes
      .map((r) => {
        const pts = validPath(r.path)
          ? r.path.map(([lat, lng]) => [lng, lat])
          : [...(r.stops ?? [])]
              .sort((a, b) => a.order - b.order)
              .map((rs) => byId.get(rs.stop_id))
              .filter(Boolean)
              .map((s) => [s.lng, s.lat])
        if (pts.length < 2) return null
        const highlighted = highlightedRouteId !== null && r.id === highlightedRouteId
        const dimmed = highlightedRouteId !== null && r.id !== highlightedRouteId
        return {
          type: 'Feature',
          properties: { id: r.id, name: r.name, color: routeColor(r.id, dark), highlighted, dimmed },
          geometry: { type: 'LineString', coordinates: pts },
        }
      })
      .filter(Boolean)
      // Draw the highlighted route last so it renders on top of overlapping corridors.
      .sort((a, b) => Number(a.properties.highlighted) - Number(b.properties.highlighted))
    return { type: 'FeatureCollection', features }
  }, [routes, stops, dark, highlightedRouteId])

  const stopsGeoJSON = useMemo(() => {
    const highlightedRoute =
      highlightedRouteId !== null ? routes.find((r) => r.id === highlightedRouteId) : null
    const highlightedStopIds = new Set((highlightedRoute?.stops ?? []).map((rs) => rs.stop_id))
    const hColor = highlightedRoute ? routeColor(highlightedRoute.id, dark) : null

    return {
      type: 'FeatureCollection',
      features: stops.map((s) => ({
        type: 'Feature',
        properties: {
          id: s.id,
          name: s.name,
          selected: s.id === selectedStopId,
          onHighlightedRoute: highlightedStopIds.has(s.id),
          routeColor: hColor,
        },
        geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
      })),
    }
  }, [stops, routes, selectedStopId, highlightedRouteId, dark])

  const syncStaticSources = (map) => {
    if (!map) return
    const d = campusDataRef.current
    map.getSource('ground')?.setData(d.ground)
    map.getSource('buildings')?.setData(d.buildings)
    map.getSource('buildingDetails')?.setData(d.buildingDetails)
    map.getSource('greenery')?.setData(d.greenery)
    map.getSource('trees3d')?.setData(d.trees3d)
    map.getSource('roads')?.setData(d.roads)
    map.getSource('walkways')?.setData(d.walkways)
  }

  // 1. Load VIT Vellore 3D world GeoJSON assets once and push immediately.
  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetchJson(`${CAMPUS_BASE}/ground.geojson`),
      fetchJson(`${CAMPUS_BASE}/buildings.geojson`),
      fetchJson(`${CAMPUS_BASE}/building_details.geojson`),
      fetchJson(`${CAMPUS_BASE}/greenery.geojson`),
      fetchJson(`${CAMPUS_BASE}/trees3d.geojson`),
      fetchJson(`${CAMPUS_BASE}/roads.geojson`),
      fetchJson(`${CAMPUS_BASE}/walkways.geojson`),
    ]).then(([ground, buildings, buildingDetails, greenery, trees3d, roads, walkways]) => {
      if (cancelled) return
      campusDataRef.current = { ground, buildings, buildingDetails, greenery, trees3d, roads, walkways }
      syncStaticSources(mapRef.current)
      updateWalkRoute(mapRef.current)
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 2. Initialize pure 3D MapLibre Campus World.
  useEffect(() => {
    if (!containerRef.current) return undefined
    const d = campusDataRef.current
    const shouldFlyIn = !hasFlownInRef.current && is3D
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildCampusWorldStyle(theme, {
        ...d,
        routes: routesGeoJSON,
        stops: stopsGeoJSON,
        walkRoute: EMPTY_FC,
      }),
      center: VIT_CENTER,
      zoom: shouldFlyIn ? 14.85 : DEFAULT_ZOOM,
      pitch: shouldFlyIn ? 38 : is3D ? PITCH_3D : 0,
      bearing: shouldFlyIn ? -36 : is3D ? BEARING_3D : 0,
      maxPitch: 72,
      antialias: true,
    })
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')

    const onReady = () => {
      syncStaticSources(map)
      map.getSource('shuttleRoutes')?.setData(routesGeoJSON)
      map.getSource('stops')?.setData(stopsGeoJSON)
      applyLayerVisibility(map, layers)
      updateWalkRoute(map)
      if (!hasFlownInRef.current) {
        hasFlownInRef.current = true
        if (shouldFlyIn) {
          map.flyTo({
            center: VIT_CENTER,
            zoom: DEFAULT_ZOOM,
            pitch: PITCH_3D,
            bearing: BEARING_3D,
            duration: 1250,
            essential: true,
          })
        }
      }
    }
    map.on('style.load', onReady)
    map.on('load', onReady)

    // Clickable 3D buildings, stops, and 3D buses
    map.on('click', 'buildings-3d', (e) => {
      const feat = e.features?.[0]
      if (!feat) return
      const name = feat.properties?.name || 'VIT Campus Building'
      const official = feat.properties?.official_name
      const levels = Number(feat.properties?.levels) || 0
      const height = feat.properties?.height
      const courtyards = Number(feat.properties?.courtyards) || 0
      const subParts = []
      if (levels > 0) subParts.push(`${levels} floors`)
      if (height) subParts.push(`~${Math.round(height)}m`)
      if (courtyards > 0) subParts.push(`${courtyards} courtyard${courtyards > 1 ? 's' : ''}`)
      new maplibregl.Popup({ closeButton: true, className: 'ml-popup' })
        .setLngLat(e.lngLat)
        .setHTML(
          `<div class="ml-popup__card">
            <strong>${escapeHtml(name)}</strong>
            ${official ? `<div class="ml-popup__sub">${escapeHtml(official)}</div>` : ''}
            <div class="ml-popup__sub">${escapeHtml(subParts.join(' · ') || 'Campus structure')}</div>
          </div>`,
        )
        .addTo(map)
    })

    map.on('click', 'stops-dot', (e) => {
      const feat = e.features?.[0]
      if (!feat) return
      const stopId = Number(feat.properties?.id)
      const name = feat.properties?.name || 'Shuttle Stop'
      if (Number.isInteger(stopId) && latestPropsRef.current.onSelectStop) {
        latestPropsRef.current.onSelectStop(stopId)
      }
      new maplibregl.Popup({ closeButton: true, className: 'ml-popup' })
        .setLngLat(feat.geometry.coordinates)
        .setHTML(`<div class="ml-popup__card"><strong>${escapeHtml(name)}</strong><div class="ml-popup__sub">VIT Shuttle Stop · Selected</div></div>`)
        .addTo(map)
    })

    map.on('click', 'buses-3d', (e) => {
      const busId = Number(e.features?.[0]?.properties?.bus_id)
      const rec = busStatesRef.current.get(busId)
      if (Number.isInteger(busId)) {
        latestPropsRef.current.onSelectBus?.(busId)
      }
      if (rec && !rec.popup.isOpen()) rec.marker.togglePopup()
    })

    for (const lyr of ['buildings-3d', 'stops-dot', 'buses-3d']) {
      map.on('mouseenter', lyr, () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', lyr, () => {
        map.getCanvas().style.cursor = ''
      })
    }

    // Floating VIT Vellore landmark pills (strictly zero CSS transform transition!)
    const landmarkMarkers = VIT_LANDMARKS.map((lm) => {
      const el = document.createElement('div')
      el.className = `vit-landmark vit-landmark--${dark ? 'dark' : 'light'}`
      el.textContent = lm.name
      return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([lm.lng, lm.lat]).addTo(map)
    })

    // Re-attach existing bus label tags onto the new map instance on theme toggle
    const busStates = busStatesRef.current
    for (const rec of busStates.values()) {
      rec.marker.addTo(map)
    }
    // Re-attach live user location marker if we already have a GPS fix
    if (userMarkerRef.current) {
      userMarkerRef.current.addTo(map)
    }

    // Recover gracefully when iOS standalone PWA / mobile Safari reclaims the WebGL context on app resume.
    const canvas = map.getCanvas()
    const onContextLost = (ev) => {
      ev.preventDefault()
      setWebglEpoch((n) => n + 1)
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        map.resize()
        map.triggerRepaint()
      }
    }
    canvas.addEventListener('webglcontextlost', onContextLost)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pageshow', onVisibility)

    mapRef.current = map
    return () => {
      canvas.removeEventListener('webglcontextlost', onContextLost)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', onVisibility)
      for (const lm of landmarkMarkers) lm.remove()
      for (const rec of busStates.values()) rec.marker.remove()
      if (userMarkerRef.current) userMarkerRef.current.remove()
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, webglEpoch])

  // 3. Smooth 2D / 3D pitch toggle & Recenter.
  useEffect(() => {
    mapRef.current?.easeTo({ pitch: is3D ? PITCH_3D : 0, bearing: is3D ? BEARING_3D : 0, duration: 650 })
  }, [is3D])

  useEffect(() => {
    if (!recenterSignal) return
    mapRef.current?.flyTo({
      center: VIT_CENTER,
      zoom: DEFAULT_ZOOM,
      pitch: is3D ? PITCH_3D : 0,
      bearing: is3D ? BEARING_3D : 0,
      duration: 850,
    })
  }, [recenterSignal, is3D])

  // 4. Layer visibility toggles.
  function applyLayerVisibility(map, l) {
    if (!map || !map.getLayer('buildings-3d')) return
    const vis = (on) => (on ? 'visible' : 'none')
    map.setLayoutProperty('buildings-3d', 'visibility', vis(l.buildings))
    map.setLayoutProperty('buildings-3d-details', 'visibility', vis(l.buildings))
    map.setLayoutProperty('trees-3d', 'visibility', vis(l.buildings))
    map.setLayoutProperty('roads-curb', 'visibility', vis(l.roads))
    map.setLayoutProperty('roads-asphalt', 'visibility', vis(l.roads))
    map.setLayoutProperty('roads-centerline', 'visibility', vis(l.roads))
    map.setLayoutProperty('walkways-casing', 'visibility', vis(l.walkways))
    map.setLayoutProperty('walkways-surface', 'visibility', vis(l.walkways))
  }

  useEffect(() => {
    applyLayerVisibility(mapRef.current, layers)
  }, [layers])

  // 5. Update routes, stops, and student walking path whenever props change.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.getSource('shuttleRoutes')) return
    map.getSource('shuttleRoutes').setData(routesGeoJSON)
    map.getSource('stops').setData(stopsGeoJSON)
  }, [routesGeoJSON, stopsGeoJSON])

  function updateWalkRoute(map) {
    if (!map || !map.getSource('walkRoute')) return
    if (!walkFrom || !walkTo) {
      map.getSource('walkRoute').setData(EMPTY_FC)
      return
    }
    const g = buildWalkGraph(campusDataRef.current.walkways)
    const res = findWalkPath(g, walkFrom, walkTo)
    const coords =
      res && res.path.length >= 2
        ? res.path.map(([lat, lng]) => [lng, lat])
        : [
            [walkFrom.lng, walkFrom.lat],
            [walkTo.lng, walkTo.lat],
          ]
    map.getSource('walkRoute').setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            distanceM: res?.distanceM ?? 0,
            walkMinutes: res?.walkMinutes ?? 0,
          },
          geometry: { type: 'LineString', coordinates: coords },
        },
      ],
    })
  }

  useEffect(() => {
    updateWalkRoute(mapRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walkFrom, walkTo])

  // 6. Update bus targets & roof label pills when WS bus positions arrive.
  useEffect(() => {
    const map = mapRef.current
    const perfNow = performance.now()
    const now = Date.now() + clockSkewMs
    const seen = new Set()

    for (const bus of buses.values()) {
      seen.add(bus.bus_id)
      const stale = isStale(bus, now)
      const isTop = bus.bus_id === topBusId
      const info = STATUS_INFO[bus.status] ?? STATUS_INFO.unknown

      let rec = busStatesRef.current.get(bus.bus_id)
      if (!rec) {
        // Wrapper element has ZERO CSS transition so MapLibre zoom/pan never lags or flies!
        const wrap = document.createElement('div')
        wrap.className = 'bus-tag-anchor'
        const badge = document.createElement('button')
        badge.type = 'button'
        badge.setAttribute('aria-label', `Shuttle ${bus.bus_id}`)
        // Clicking the floating roof pill highlights the shuttle's full route on the map.
        badge.addEventListener('click', () => {
          latestPropsRef.current.onSelectBus?.(bus.bus_id)
        })
        wrap.appendChild(badge)

        const popup = new maplibregl.Popup({ offset: 22, closeButton: true, className: 'ml-popup' })
        // Closing the bus popup clears the route highlight if this bus was active.
        popup.on('close', () => {
          latestPropsRef.current.onSelectBus?.(null, bus.bus_id)
        })
        const marker = new maplibregl.Marker({ element: wrap, anchor: 'bottom' })
          .setLngLat([bus.lng, bus.lat])
          .setPopup(popup)
        if (map) marker.addTo(map)

        rec = {
          bus,
          marker,
          badge,
          popup,
          curLng: bus.lng,
          curLat: bus.lat,
          startLng: bus.lng,
          startLat: bus.lat,
          targetLng: bus.lng,
          targetLat: bus.lat,
          heading: 0.25,
          t0: perfNow,
        }
        busStatesRef.current.set(bus.bus_id, rec)
      } else {
        rec.bus = bus
        const dLng = (bus.lng - rec.curLng) * Math.cos((bus.lat * Math.PI) / 180)
        const dLat = bus.lat - rec.curLat
        if (Math.hypot(dLng, dLat) > 1e-6) {
          rec.heading = Math.atan2(dLat, dLng)
          rec.startLng = rec.curLng
          rec.startLat = rec.curLat
          rec.targetLng = bus.lng
          rec.targetLat = bus.lat
          rec.t0 = perfNow
        }
      }

      rec.badge.className = `bus-roof-pill bus-roof-pill--${bus.status}${stale ? ' bus-roof-pill--stale' : ''}${isTop ? ' bus-roof-pill--top' : ''}`
      rec.badge.textContent = `B${bus.bus_id}`
      const routeId = busRoutes?.get(bus.bus_id)
      const routeName = routeId !== undefined ? routeNames?.get(routeId) : null
      rec.popup.setHTML(
        `<div class="bus-popup">
          <div class="bus-popup__head">
            <strong>Shuttle #${bus.bus_id}</strong>
            <span class="status-pill status-pill--${escapeHtml(bus.status)}">${escapeHtml(info.label)}</span>
          </div>
          ${routeName ? `<div class="bus-popup__route">${escapeHtml(routeName)}</div>` : ''}
          ${stale ? '<div class="bus-popup__stale">Not reporting recently</div>' : ''}
          <div class="bus-popup__meta">
            <span>Speed: ${bus.speed === null ? 'n/a' : `${Math.round(bus.speed)} km/h`}</span>
            <span>Updated: ${escapeHtml(new Date(bus.ts).toLocaleTimeString())}</span>
          </div>
        </div>`,
      )
    }

    for (const [id, rec] of busStatesRef.current.entries()) {
      if (!seen.has(id)) {
        rec.marker.remove()
        busStatesRef.current.delete(id)
      }
    }
  }, [buses, busRoutes, routeNames, topBusId, clockSkewMs])

  // 7. 60 fps WebGL 3D bus mesh + roof-tag glide loop + animated directional route flow.
  useEffect(() => {
    const GLIDE_MS = 2700
    let animId = null
    let running = true
    let lastFlowStep = -1

    function tick(now) {
      if (!running) return
      const map = mapRef.current
      const records = [...busStatesRef.current.values()]
      for (const rec of records) {
        if (rec.curLng !== rec.targetLng || rec.curLat !== rec.targetLat) {
          const p = Math.min(1, (now - rec.t0) / GLIDE_MS)
          rec.curLng = rec.startLng + (rec.targetLng - rec.startLng) * p
          rec.curLat = rec.startLat + (rec.targetLat - rec.startLat) * p
          rec.marker.setLngLat([rec.curLng, rec.curLat])
        }
      }
      if (map && map.getSource('buses3d')) {
        const { topBusId: topId, clockSkewMs: skew } = latestPropsRef.current
        const { meshes, halos } = buildBuses3DGeoJSON(records, topId, skew)
        map.getSource('buses3d').setData(meshes)
        map.getSource('busHalos')?.setData(halos)
      }
      if (map && map.getLayer('shuttle-routes-flow')) {
        const step = Math.floor(now / 85) % FLOW_DASH_SEQ.length
        if (step !== lastFlowStep) {
          lastFlowStep = step
          map.setPaintProperty('shuttle-routes-flow', 'line-dasharray', FLOW_DASH_SEQ[step])
        }
      }
      animId = requestAnimationFrame(tick)
    }

    animId = requestAnimationFrame(tick)
    return () => {
      running = false
      if (animId) cancelAnimationFrame(animId)
    }
  }, [])

  // 8. Fly to focused shuttle on demand.
  useEffect(() => {
    if (!focus) return
    const map = mapRef.current
    const rec = busStatesRef.current.get(focus.busId)
    if (!map || !rec) return
    map.flyTo({ center: [rec.curLng, rec.curLat], zoom: Math.max(map.getZoom(), 17.2), duration: 750 })
    if (!rec.popup.isOpen()) rec.marker.togglePopup()
  }, [focus])

  // 9. Live user GPS location marker (moves continuously as the user walks).
  // Outer anchor has ZERO CSS transition so MapLibre zoom/pan never lags; pulse runs on inner span.
  useEffect(() => {
    const map = mapRef.current
    if (!userLocation) {
      if (userMarkerRef.current) {
        userMarkerRef.current.remove()
        userMarkerRef.current = null
      }
      return
    }
    if (!userMarkerRef.current) {
      const wrap = document.createElement('div')
      wrap.className = 'user-loc-anchor'
      wrap.setAttribute('role', 'img')
      wrap.setAttribute('aria-label', 'Your current location')
      const pulse = document.createElement('span')
      pulse.className = 'user-loc-pulse'
      const dot = document.createElement('span')
      dot.className = 'user-loc-dot'
      wrap.appendChild(pulse)
      wrap.appendChild(dot)
      userMarkerRef.current = new maplibregl.Marker({ element: wrap, anchor: 'center' }).setLngLat([
        userLocation.lng,
        userLocation.lat,
      ])
      if (map) userMarkerRef.current.addTo(map)
    } else {
      userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat])
      if (map && !userMarkerRef.current._map) userMarkerRef.current.addTo(map)
    }
  }, [userLocation])

  // 10. Fly camera to the user's live blue dot on demand.
  useEffect(() => {
    if (!flyToUserSignal) return
    const map = mapRef.current
    const loc = userLocRef.current
    if (!map || !loc) return
    map.flyTo({ center: [loc.lng, loc.lat], zoom: Math.max(map.getZoom(), 17.0), duration: 750 })
  }, [flyToUserSignal])

  return <div ref={containerRef} className="map map--3d" aria-label="VIT Vellore 3D campus world" />
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
