// Pure platform & endpoint resolution helpers for Web, PWA, and Capacitor (Android / iOS).
// Safe to import in Node (.check.js tests) as well as browser/WebView runtimes.

const SERVER_URL_KEY = 'scmts.serverUrl'

// Trims and validates an http(s)://host[:port] base URL. Returns '' for empty or invalid input.
export function normalizeBaseUrl(raw) {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  try {
    const u = new URL(trimmed)
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.host) return ''
    if (u.pathname !== '/' || u.search || u.hash || u.username || u.password) {
      return `${u.protocol}//${u.host}`
    }
    return `${u.protocol}//${u.host}`
  } catch {
    return ''
  }
}

// Prepends baseUrl (if configured) to an absolute API path like '/auth/login' or '/api/stops'.
export function resolveApiUrl(baseUrl, path) {
  const base = normalizeBaseUrl(baseUrl)
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  return base ? `${base}${cleanPath}` : cleanPath
}

// Resolves { protocol, host } for WebSocket connections from baseUrl, falling back to window.location.
export function resolveWsTarget(baseUrl, fallbackProtocol = 'http:', fallbackHost = 'localhost:5173') {
  const base = normalizeBaseUrl(baseUrl)
  if (base) {
    const u = new URL(base)
    return { protocol: u.protocol, host: u.host }
  }
  return { protocol: fallbackProtocol, host: fallbackHost }
}

// Default API base URL per runtime platform when no runtime override is saved:
// - web / PWA: '' (same-origin proxy or reverse proxy)
// - android emulator default: 'http://10.0.2.2:8080' (unless VITE_API_BASE_URL overrides it)
// - ios simulator default: 'http://localhost:8080' (unless VITE_API_BASE_URL overrides it)
export function defaultApiBaseForPlatform(platform, envBaseUrl = '') {
  const envClean = normalizeBaseUrl(envBaseUrl)
  if (envClean) return envClean
  if (platform === 'android') return 'http://10.0.2.2:8080'
  if (platform === 'ios') return 'http://localhost:8080'
  return ''
}

export function getPlatform() {
  const cap = globalThis?.Capacitor
  if (cap && typeof cap.getPlatform === 'function') {
    return cap.getPlatform() // 'android' | 'ios' | 'web'
  }
  return 'web'
}

export function isNativeApp() {
  const cap = globalThis?.Capacitor
  if (cap && typeof cap.isNativePlatform === 'function') {
    return Boolean(cap.isNativePlatform())
  }
  const p = getPlatform()
  return p === 'android' || p === 'ios'
}

export function isStandaloneApp() {
  if (isNativeApp()) return true
  if (typeof window === 'undefined') return false
  const mq = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches
  return Boolean(mq || window.navigator?.standalone)
}

// Native mobile & installed standalone PWA apps persist login across app restarts;
// regular desktop browser tabs keep sessionStorage isolation.
export function shouldPersistAuth() {
  return isStandaloneApp()
}

export function getCustomServerUrl() {
  try {
    return normalizeBaseUrl(globalThis?.localStorage?.getItem(SERVER_URL_KEY) ?? '')
  } catch {
    return ''
  }
}

export function setCustomServerUrl(raw) {
  const clean = normalizeBaseUrl(raw)
  try {
    if (!clean) globalThis?.localStorage?.removeItem(SERVER_URL_KEY)
    else globalThis?.localStorage?.setItem(SERVER_URL_KEY, clean)
  } catch {
    // ignore storage quota errors
  }
  return clean
}

export function getApiBaseUrl() {
  const custom = getCustomServerUrl()
  if (custom) return custom
  const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_API_BASE_URL : ''
  return defaultApiBaseForPlatform(getPlatform(), envUrl)
}
