import { App as CapApp } from '@capacitor/app'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { StatusBar, Style as StatusBarStyle } from '@capacitor/status-bar'

const BackgroundGeolocation = registerPlugin('BackgroundGeolocation')

export function isCapacitorNative() {
  return Capacitor.isNativePlatform()
}

// Configures native status bar and Android hardware back-button navigation.
// Returns a cleanup callback.
export function initNativeShell(onBack) {
  if (!Capacitor.isNativePlatform()) return () => {}

  StatusBar.setStyle({ style: StatusBarStyle.Dark }).catch(() => {})
  if (Capacitor.getPlatform() === 'android') {
    StatusBar.setBackgroundColor({ color: '#0f172a' }).catch(() => {})
  }

  let listenerHandle = null
  let disposed = false

  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (typeof onBack === 'function' && onBack(canGoBack)) return
    if (canGoBack) {
      window.history.back()
    } else {
      CapApp.minimizeApp().catch(() => {})
    }
  })
    .then((handle) => {
      if (disposed) handle.remove()
      else listenerHandle = handle
    })
    .catch(() => {})

  return () => {
    disposed = true
    if (listenerHandle) listenerHandle.remove()
  }
}

export function hapticTap(level = 'light') {
  if (!Capacitor.isNativePlatform()) return
  const style =
    level === 'heavy' ? ImpactStyle.Heavy : level === 'medium' ? ImpactStyle.Medium : ImpactStyle.Light
  Haptics.impact({ style }).catch(() => {})
}

export function hapticSuccess() {
  if (!Capacitor.isNativePlatform()) return
  Haptics.notification({ type: NotificationType.Success }).catch(() => {})
}

export function hapticWarning() {
  if (!Capacitor.isNativePlatform()) return
  Haptics.notification({ type: NotificationType.Warning }).catch(() => {})
}

// One-shot native GPS fix for Student "Find my bus". Rejects with err.reason in
// 'denied' | 'timeout' | 'unavailable' matching frontend/src/trip/geolocation.js.
export async function nativeGetCurrentPosition(timeoutMs = 10_000, maxAgeMs = 60_000) {
  const fail = (reason) => {
    const err = new Error(`location ${reason}`)
    err.reason = reason
    throw err
  }

  try {
    let perm = await Geolocation.checkPermissions()
    if (perm.location !== 'granted' && perm.coarseLocation !== 'granted') {
      perm = await Geolocation.requestPermissions()
    }
    if (perm.location === 'denied' && perm.coarseLocation === 'denied') {
      fail('denied')
    }
  } catch (err) {
    if (err?.reason) throw err
    const msg = String(err?.message ?? '').toLowerCase()
    if (msg.includes('denied') || msg.includes('permission')) fail('denied')
  }

  try {
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: timeoutMs,
      maximumAge: maxAgeMs,
    })
    return { lat: pos.coords.latitude, lng: pos.coords.longitude }
  } catch (err) {
    const msg = String(err?.message ?? '').toLowerCase()
    if (msg.includes('denied') || msg.includes('permission')) fail('denied')
    if (msg.includes('timeout') || msg.includes('timed out')) fail('timeout')
    fail('unavailable')
  }
}

// Continuous Driver GPS watcher.
// On native Android/iOS, runs an OS-level Background Geolocation Foreground Service
// so shuttle GPS keeps broadcasting even when the driver locks the phone screen.
// On Web, uses standard navigator.geolocation.watchPosition.
// Returns a stop() function that terminates the watcher cleanly.
export function startDriverGpsWatch({ onFix, onDenied, onWaiting, watchOptions }) {
  if (Capacitor.isNativePlatform()) {
    let watcherId = null
    let stopped = false

    BackgroundGeolocation.addWatcher(
      {
        backgroundTitle: 'SCMTS Shuttle · Live GPS Active',
        backgroundMessage: 'Broadcasting shuttle location to VIT campus students.',
        requestPermissions: true,
        stale: false,
        distanceFilter: 3,
      },
      (location, error) => {
        if (stopped) return
        if (error) {
          const code = String(error.code ?? '').toUpperCase()
          if (code === 'NOT_AUTHORIZED') {
            onDenied?.()
          } else {
            onWaiting?.()
          }
          return
        }
        if (location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude)) {
          onFix({
            latitude: location.latitude,
            longitude: location.longitude,
            speed: Number.isFinite(location.speed) ? location.speed : null,
          })
        }
      },
    )
      .then((id) => {
        if (stopped && id) {
          BackgroundGeolocation.removeWatcher({ id }).catch(() => {})
        } else {
          watcherId = id
        }
      })
      .catch((err) => {
        if (stopped) return
        const msg = String(err?.message ?? '').toLowerCase()
        if (msg.includes('denied') || msg.includes('authorized') || msg.includes('permission')) {
          onDenied?.()
        } else {
          onWaiting?.()
        }
      })

    return () => {
      stopped = true
      if (watcherId) {
        const id = watcherId
        watcherId = null
        BackgroundGeolocation.removeWatcher({ id }).catch(() => {})
      }
    }
  }

  // Web browser fallback: navigator.geolocation.watchPosition
  const id = navigator.geolocation.watchPosition(
    (pos) => {
      const c = pos.coords
      onFix({ latitude: c.latitude, longitude: c.longitude, speed: c.speed })
    },
    (err) => {
      if (err.code === err.PERMISSION_DENIED) onDenied?.()
      else onWaiting?.()
    },
    watchOptions,
  )

  return () => {
    navigator.geolocation.clearWatch(id)
  }
}
