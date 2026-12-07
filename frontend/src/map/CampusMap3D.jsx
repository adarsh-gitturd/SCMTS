import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { STATUS_INFO } from './busIcons.js'
import { isStale } from './liveBusLogic.js'
import { buildWalkGraph, findWalkPath } from './walkGraph.js'

const CAMPUS_BASE = '/campuses/vit-vellore'
const VIT_CENTER = [79.1605, 12.9712] // [lng, lat]
const DEFAULT_ZOOM = 15.65
const PITCH_3D = 56
const BEARING_3D = -18

const VIT_LANDMARKS = [
  { name: 'Main Gate', lng: 79.155678, lat: 12.968355 },
  { name: 'Anna Auditorium', lng: 79.155674, lat: 12.969946 },
  { name: 'Central Library', lng: 79.156858, lat: 12.969328 },
  { name: 'Technology Tower (TT)', lng: 79.160199, lat: 12.970874 },
  { name: 'Silver Jubilee Tower (SJT)', lng: 79.163211, lat: 12.971476 },
  { name: 'Pearl Research Park (PRP)', lng: 79.166278, lat: 12.971254 },
  { name: 'MGB', lng: 79.167931, lat: 12.972075 },
  { name: "Men's Hostels", lng: 79.162216, lat: 12.973551 },
  { name: "Ladies' Hostels", lng: 79.159508, lat: 12.968366 },
  { name: 'Outdoor Stadium', lng: 79.160074, lat: 12.975971 },
]

const ROUTE_PALETTE_DARK = ['#38bdf8', '#a78bfa', '#2dd4bf', '#f472b6', '#fbbf24', '#60a5fa']
const ROUTE_PALETTE_LIGHT = ['#2563eb', '#7c3aed', '#0d9488', '#db2777', '#d97706', '#0284c7']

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

function buildMapStyle(dark) {
  return {
    version: 8,
    light: {
      anchor: 'viewport',
      color: dark ? '#c7d2fe' : '#ffffff',
      intensity: dark ? 0.55 : 0.45,
      position: [1.4, 210, 42],
    },
    sources: {
      basemap: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        attribution: '&copy; OpenStreetMap contributors',
      },
      greenery: { type: 'geojson', data: EMPTY_FC },
      trees: { type: 'geojson', data: EMPTY_FC },
      roads: { type: 'geojson', data: EMPTY_FC },
      walkways: { type: 'geojson', data: EMPTY_FC },
      shuttleRoutes: { type: 'geojson', data: EMPTY_FC },
      walkRoute: { type: 'geojson', data: EMPTY_FC },
      buildings: { type: 'geojson', data: EMPTY_FC },
      stops: { type: 'geojson', data: EMPTY_FC },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': dark ? '#0b1120' : '#eef2f6' } },
      {
        id: 'basemap',
        type: 'raster',
        source: 'basemap',
        paint: dark
          ? {
              'raster-opacity': 0.22,
              'raster-saturation': -0.95,
              'raster-brightness-max': 0.32,
              'raster-contrast': 0.25,
            }
          : {
              'raster-opacity': 0.5,
              'raster-saturation': -0.45,
              'raster-brightness-min': 0.15,
            },
      },

      // Campus lawns, parks, stadium turf, water
      {
        id: 'greenery-fill',
        type: 'fill',
        source: 'greenery',
        paint: {
          'fill-color': [
            'match',
            ['get', 'kind'],
            'water',
            dark ? '#0c4a6e' : '#7dd3fc',
            'pitch',
            dark ? '#065f46' : '#86efac',
            dark ? '#064e3b' : '#bbf7d0',
          ],
          'fill-opacity': dark ? 0.55 : 0.72,
        },
      },
      {
        id: 'greenery-outline',
        type: 'line',
        source: 'greenery',
        paint: {
          'line-color': dark ? '#10b981' : '#22c55e',
          'line-width': 1,
          'line-opacity': 0.35,
        },
      },

      // Stylized tree canopies
      {
        id: 'trees-shadow',
        type: 'circle',
        source: 'trees',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 2.5, 17, 7],
          'circle-color': dark ? '#022c22' : '#14532d',
          'circle-opacity': 0.45,
          'circle-translate': [2, 2],
        },
      },
      {
        id: 'trees-canopy',
        type: 'circle',
        source: 'trees',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 2.2, 17, 6.2],
          'circle-color': dark ? '#10b981' : '#22c55e',
          'circle-opacity': dark ? 0.72 : 0.78,
          'circle-stroke-width': 1,
          'circle-stroke-color': dark ? '#34d399' : '#86efac',
        },
      },

      // Campus drivable roads (subtle architectural ribbons)
      {
        id: 'roads-casing',
        type: 'line',
        source: 'roads',
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' },
        paint: {
          'line-color': dark ? '#1e293b' : '#cbd5e1',
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 3, 17, 9],
          'line-opacity': 0.75,
        },
      },
      {
        id: 'roads-core',
        type: 'line',
        source: 'roads',
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'visible' },
        paint: {
          'line-color': dark ? '#334155' : '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.5, 17, 6],
          'line-opacity': 0.85,
        },
      },

      // Student pedestrian walkways (toggleable)
      {
        id: 'walkways-line',
        type: 'line',
        source: 'walkways',
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' },
        paint: {
          'line-color': dark ? '#34d399' : '#16a34a',
          'line-width': 2,
          'line-dasharray': [2, 2],
          'line-opacity': 0.7,
        },
      },

      // Glowing color-coded VIT shuttle routes
      {
        id: 'shuttle-routes-glow',
        type: 'line',
        source: 'shuttleRoutes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 7, 17, 13],
          'line-blur': 6,
          'line-opacity': dark ? 0.42 : 0.25,
        },
      },
      {
        id: 'shuttle-routes-core',
        type: 'line',
        source: 'shuttleRoutes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2.5, 17, 4.5],
          'line-opacity': 0.92,
        },
      },

      // Student shortest walking path to recommended boarding stop
      {
        id: 'walk-route-glow',
        type: 'line',
        source: 'walkRoute',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#10b981',
          'line-width': 8,
          'line-blur': 4,
          'line-opacity': 0.4,
        },
      },
      {
        id: 'walk-route-line',
        type: 'line',
        source: 'walkRoute',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': dark ? '#34d399' : '#059669',
          'line-width': 3.5,
          'line-dasharray': [2, 1.5],
        },
      },

      // True 3D Extruded VIT Buildings
      {
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'buildings',
        layout: { visibility: 'visible' },
        paint: {
          'fill-extrusion-color': [
            'match',
            ['get', 'category'],
            'academic',
            dark ? '#4f46e5' : '#6366f1',
            'landmark',
            dark ? '#0284c7' : '#0ea5e9',
            'hostel',
            dark ? '#334155' : '#94a3b8',
            'amenity',
            dark ? '#475569' : '#cbd5e1',
            dark ? '#1e293b' : '#cbd5e1',
          ],
          'fill-extrusion-height': ['coalesce', ['get', 'height'], 12],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': dark ? 0.88 : 0.86,
          'fill-extrusion-vertical-gradient': true,
        },
      },

      // Stop pads
      {
        id: 'stops-halo',
        type: 'circle',
        source: 'stops',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'selected'], true], 14, 8],
          'circle-color': ['case', ['==', ['get', 'selected'], true], '#f97316', dark ? '#38bdf8' : '#2563eb'],
          'circle-opacity': 0.25,
        },
      },
      {
        id: 'stops-dot',
        type: 'circle',
        source: 'stops',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'selected'], true], 7, 4.5],
          'circle-color': ['case', ['==', ['get', 'selected'], true], '#fb923c', '#ffffff'],
          'circle-stroke-width': 2.2,
          'circle-stroke-color': ['case', ['==', ['get', 'selected'], true], '#ffffff', dark ? '#38bdf8' : '#1e293b'],
        },
      },
    ],
  }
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

export default function CampusMap3D({
  routes,
  stops,
  buses,
  selectedStopId,
  topBusId,
  clockSkewMs,
  focus,
  theme, // 'dark' | 'light'
  is3D,
  layers, // { buildings, roads, walkways }
  walkFrom,
  walkTo,
  recenterSignal,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const [mapReady, setMapReady] = useState(false)
  const [campusData, setCampusData] = useState({
    buildings: EMPTY_FC,
    greenery: EMPTY_FC,
    trees: EMPTY_FC,
    roads: EMPTY_FC,
    walkways: EMPTY_FC,
  })

  // Smooth gliding marker registry: bus_id -> { marker, el, curLng, curLat, startLng, startLat, targetLng, targetLat, t0 }
  const markersRef = useRef(new Map())
  const animRef = useRef(null)
  const dark = theme === 'dark'

  // 1. Load VIT Vellore 3D campus GeoJSON pack once.
  useEffect(() => {
    let cancelled = false
    Promise.all([
      fetchJson(`${CAMPUS_BASE}/buildings.geojson`),
      fetchJson(`${CAMPUS_BASE}/greenery.geojson`),
      fetchJson(`${CAMPUS_BASE}/trees.geojson`),
      fetchJson(`${CAMPUS_BASE}/roads.geojson`),
      fetchJson(`${CAMPUS_BASE}/walkways.geojson`),
    ]).then(([buildings, greenery, trees, roads, walkways]) => {
      if (cancelled) return
      setCampusData({
        buildings: buildings ?? EMPTY_FC,
        greenery: greenery ?? EMPTY_FC,
        trees: trees ?? EMPTY_FC,
        roads: roads ?? EMPTY_FC,
        walkways: walkways ?? EMPTY_FC,
      })
    })
    return () => {
      cancelled = true
    }
  }, [])

  // 2. Initialize MapLibre GL JS instance.
  useEffect(() => {
    if (!containerRef.current) return undefined
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildMapStyle(dark),
      center: VIT_CENTER,
      zoom: DEFAULT_ZOOM,
      pitch: is3D ? PITCH_3D : 0,
      bearing: is3D ? BEARING_3D : 0,
      antialias: true,
    })
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')

    const markReady = () => setMapReady(true)
    map.on('style.load', markReady)
    map.on('load', markReady)
    if (map.isStyleLoaded()) markReady()
    map.on('error', (e) => {
      if (e?.error?.message) console.warn('[CampusMap3D]', e.error.message)
    })

    // Crisp floating VIT Vellore landmark pills
    const landmarkMarkers = VIT_LANDMARKS.map((lm) => {
      const el = document.createElement('div')
      el.className = `vit-landmark vit-landmark--${dark ? 'dark' : 'light'}`
      el.textContent = lm.name
      return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([lm.lng, lm.lat]).addTo(map)
    })

    // Clickable 3D buildings popup
    map.on('click', 'buildings-3d', (e) => {
      const feat = e.features?.[0]
      if (!feat) return
      const name = feat.properties?.name || 'VIT Campus Building'
      const height = feat.properties?.height
      const cat = feat.properties?.category || 'campus'
      new maplibregl.Popup({ closeButton: true, className: 'ml-popup' })
        .setLngLat(e.lngLat)
        .setHTML(
          `<div class="ml-popup__card"><strong>${escapeHtml(name)}</strong><div class="ml-popup__sub">${escapeHtml(cat)}${height ? ` · ~${Math.round(height)}m` : ''}</div></div>`,
        )
        .addTo(map)
    })

    // Clickable stop pads popup
    map.on('click', 'stops-dot', (e) => {
      const feat = e.features?.[0]
      if (!feat) return
      const name = feat.properties?.name || 'Shuttle Stop'
      new maplibregl.Popup({ closeButton: true, className: 'ml-popup' })
        .setLngLat(feat.geometry.coordinates)
        .setHTML(`<div class="ml-popup__card"><strong>${escapeHtml(name)}</strong><div class="ml-popup__sub">VIT Shuttle Stop</div></div>`)
        .addTo(map)
    })

    for (const lyr of ['buildings-3d', 'stops-dot']) {
      map.on('mouseenter', lyr, () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', lyr, () => {
        map.getCanvas().style.cursor = ''
      })
    }

    mapRef.current = map
    const markers = markersRef.current
    return () => {
      setMapReady(false)
      for (const lm of landmarkMarkers) lm.remove()
      for (const rec of markers.values()) rec.marker.remove()
      markers.clear()
      map.remove()
      mapRef.current = null
    }
    // Re-init cleanly only on theme switch so all layers re-style cleanly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dark])

  // 3. Smooth 2D / 3D pitch toggle (works immediately without waiting for network tiles).
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    map.easeTo({ pitch: is3D ? PITCH_3D : 0, bearing: is3D ? BEARING_3D : 0, duration: 650 })
  }, [is3D])

  // 4. Recenter camera on VIT Vellore.
  useEffect(() => {
    if (!recenterSignal) return
    const map = mapRef.current
    if (!map) return
    map.flyTo({ center: VIT_CENTER, zoom: DEFAULT_ZOOM, pitch: is3D ? PITCH_3D : 0, bearing: is3D ? BEARING_3D : 0, duration: 850 })
  }, [recenterSignal, is3D])

  // 5. Push static VIT campus GeoJSON sources + toggle visibility.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    map.getSource('buildings')?.setData(campusData.buildings)
    map.getSource('greenery')?.setData(campusData.greenery)
    map.getSource('trees')?.setData(campusData.trees)
    map.getSource('roads')?.setData(campusData.roads)
    map.getSource('walkways')?.setData(campusData.walkways)
  }, [campusData, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    const vis = (on) => (on ? 'visible' : 'none')
    map.setLayoutProperty('buildings-3d', 'visibility', vis(layers.buildings))
    map.setLayoutProperty('roads-casing', 'visibility', vis(layers.roads))
    map.setLayoutProperty('roads-core', 'visibility', vis(layers.roads))
    map.setLayoutProperty('walkways-line', 'visibility', vis(layers.walkways))
  }, [layers, mapReady])

  // 6. Push shuttle routes & stops GeoJSON.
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
        return {
          type: 'Feature',
          properties: { id: r.id, name: r.name, color: routeColor(r.id, dark) },
          geometry: { type: 'LineString', coordinates: pts },
        }
      })
      .filter(Boolean)
    return { type: 'FeatureCollection', features }
  }, [routes, stops, dark])

  const stopsGeoJSON = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: stops.map((s) => ({
        type: 'Feature',
        properties: { id: s.id, name: s.name, selected: s.id === selectedStopId },
        geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
      })),
    }),
    [stops, selectedStopId],
  )

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    map.getSource('shuttleRoutes')?.setData(routesGeoJSON)
    map.getSource('stops')?.setData(stopsGeoJSON)
  }, [routesGeoJSON, stopsGeoJSON, mapReady])

  // 7. Compute & push student walking path on VIT walkways graph.
  const walkGraph = useMemo(() => buildWalkGraph(campusData.walkways), [campusData.walkways])
  const walkRouteGeoJSON = useMemo(() => {
    if (!walkFrom || !walkTo) return EMPTY_FC
    const res = findWalkPath(walkGraph, walkFrom, walkTo)
    if (!res || res.path.length < 2) return EMPTY_FC
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { distanceM: res.distanceM, walkMinutes: res.walkMinutes },
          geometry: { type: 'LineString', coordinates: res.path.map(([lat, lng]) => [lng, lat]) },
        },
      ],
    }
  }, [walkGraph, walkFrom, walkTo])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady) return
    map.getSource('walkRoute')?.setData(walkRouteGeoJSON)
  }, [walkRouteGeoJSON, mapReady])

  // 8. Smooth gliding bus markers (requestAnimationFrame interpolation).
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const now = Date.now() + clockSkewMs
    const perfNow = performance.now()
    const seen = new Set()

    for (const bus of buses.values()) {
      seen.add(bus.bus_id)
      const stale = isStale(bus, now)
      const highlight = bus.bus_id === topBusId
      const info = STATUS_INFO[bus.status] ?? STATUS_INFO.unknown

      let rec = markersRef.current.get(bus.bus_id)
      if (!rec) {
        const el = document.createElement('button')
        el.type = 'button'
        el.setAttribute('aria-label', `Shuttle ${bus.bus_id}`)
        const popup = new maplibregl.Popup({ offset: 18, closeButton: true, className: 'ml-popup' })
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([bus.lng, bus.lat])
          .setPopup(popup)
          .addTo(map)
        rec = {
          marker,
          el,
          popup,
          curLng: bus.lng,
          curLat: bus.lat,
          startLng: bus.lng,
          startLat: bus.lat,
          targetLng: bus.lng,
          targetLat: bus.lat,
          t0: perfNow,
        }
        markersRef.current.set(bus.bus_id, rec)
      } else if (rec.targetLng !== bus.lng || rec.targetLat !== bus.lat) {
        rec.startLng = rec.curLng
        rec.startLat = rec.curLat
        rec.targetLng = bus.lng
        rec.targetLat = bus.lat
        rec.t0 = perfNow
      }

      rec.el.className = `bus-icon bus-icon--3d bus-icon--${bus.status}${stale ? ' bus-icon--stale' : ''}${highlight ? ' bus-icon--top' : ''}`
      rec.el.textContent = String(bus.bus_id)
      rec.popup.setHTML(
        `<div class="bus-popup">
          <div class="bus-popup__head">
            <strong>Shuttle #${bus.bus_id}</strong>
            <span class="status-pill status-pill--${escapeHtml(bus.status)}">${escapeHtml(info.label)}</span>
          </div>
          ${stale ? '<div class="bus-popup__stale">Not reporting recently</div>' : ''}
          <div class="bus-popup__meta">
            <span>Speed: ${bus.speed === null ? 'n/a' : `${Math.round(bus.speed)} km/h`}</span>
            <span>Updated: ${escapeHtml(new Date(bus.ts).toLocaleTimeString())}</span>
          </div>
        </div>`,
      )
    }

    for (const [id, rec] of markersRef.current.entries()) {
      if (!seen.has(id)) {
        rec.marker.remove()
        markersRef.current.delete(id)
      }
    }
  }, [buses, topBusId, clockSkewMs, mapReady])

  // Continuous lightweight interpolation loop for butter-smooth gliding.
  useEffect(() => {
    if (!mapReady) return undefined
    const GLIDE_MS = 2600
    let running = true

    function frame(now) {
      if (!running) return
      for (const rec of markersRef.current.values()) {
        if (rec.curLng === rec.targetLng && rec.curLat === rec.targetLat) continue
        const p = Math.min(1, (now - rec.t0) / GLIDE_MS)
        rec.curLng = rec.startLng + (rec.targetLng - rec.startLng) * p
        rec.curLat = rec.startLat + (rec.targetLat - rec.startLat) * p
        rec.marker.setLngLat([rec.curLng, rec.curLat])
      }
      animRef.current = requestAnimationFrame(frame)
    }
    animRef.current = requestAnimationFrame(frame)
    return () => {
      running = false
      if (animRef.current) cancelAnimationFrame(animRef.current)
    }
  }, [mapReady])

  // 9. Focus bus on demand ("Show bus on map" / clicking Nearby Bus).
  useEffect(() => {
    if (!focus) return
    const map = mapRef.current
    const rec = markersRef.current.get(focus.busId)
    if (!map || !rec) return
    map.flyTo({ center: [rec.curLng, rec.curLat], zoom: Math.max(map.getZoom(), 16.8), duration: 750 })
    if (!rec.popup.isOpen()) rec.marker.togglePopup()
  }, [focus])

  return <div ref={containerRef} className="map map--3d" aria-label="VIT Vellore 3D live campus transit map" />
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
