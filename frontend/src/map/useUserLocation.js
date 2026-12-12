import { useEffect, useState } from 'react'
import { Geolocation } from '@capacitor/geolocation'
import { isCapacitorNative } from '../mobile/nativeBridge.js'

const WATCH_OPTIONS = {
  enableHighAccuracy: true,
  maximumAge: 3000,
  timeout: 15_000,
}

// Continuously tracks the user's live phone/browser GPS position so the 3D map can
// render a moving blue location dot as the user walks around campus.
// Coordinates stay strictly in memory (never logged or persisted).
export function useUserLocation(enabled = true) {
  const [position, setPosition] = useState(null) // { lat, lng, accuracy, heading }
  const [status, setStatus] = useState('idle') // 'idle' | 'watching' | 'active' | 'denied' | 'unavailable'

  useEffect(() => {
    if (!enabled) return undefined

    let cancelled = false
    let cleanup = () => {}

    function handleCoords(c) {
      if (cancelled || !c) return
      if (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) return
      setPosition({
        lat: c.latitude,
        lng: c.longitude,
        accuracy: Number.isFinite(c.accuracy) ? c.accuracy : null,
        heading: Number.isFinite(c.heading) ? c.heading : null,
      })
      setStatus('active')
    }

    if (isCapacitorNative()) {
      let capWatchId = null
      ;(async () => {
        try {
          let perm = await Geolocation.checkPermissions()
          if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
            perm = await Geolocation.requestPermissions()
          }
          if (cancelled) return
          if (perm.location === 'denied' && perm.coarseLocation === 'denied') {
            setStatus('denied')
            return
          }
          setStatus('watching')
          const id = await Geolocation.watchPosition(WATCH_OPTIONS, (pos, err) => {
            if (cancelled) return
            if (err) {
              const msg = String(err.message ?? '').toLowerCase()
              if (msg.includes('denied') || msg.includes('permission')) setStatus('denied')
              return
            }
            if (pos?.coords) handleCoords(pos.coords)
          })
          if (cancelled && id) {
            Geolocation.clearWatch({ id }).catch(() => {})
          } else {
            capWatchId = id
          }
        } catch {
          if (!cancelled) setStatus('unavailable')
        }
      })()

      cleanup = () => {
        if (capWatchId) {
          const id = capWatchId
          capWatchId = null
          Geolocation.clearWatch({ id }).catch(() => {})
        }
      }
    } else if (typeof window !== 'undefined' && window.isSecureContext && 'geolocation' in navigator) {
      const watchId = navigator.geolocation.watchPosition(
        (pos) => handleCoords(pos.coords),
        (err) => {
          if (cancelled) return
          if (err.code === err.PERMISSION_DENIED) setStatus('denied')
          else if (err.code === err.POSITION_UNAVAILABLE) setStatus('unavailable')
        },
        WATCH_OPTIONS,
      )
      cleanup = () => navigator.geolocation.clearWatch(watchId)
    }

    return () => {
      cancelled = true
      cleanup()
    }
  }, [enabled])

  return { position, status }
}
