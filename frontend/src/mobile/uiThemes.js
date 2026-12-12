// UI Theme registry & persistence for SCMTS.
// Themes apply via <html data-ui-theme="..."> using CSS custom properties in theme.css.

const STORAGE_KEY = 'scmts.uiTheme'

export const UI_THEMES = [
  { id: 'coastal', label: 'Classic', swatch: '#1d4ed8', hud: '#111827' },
  { id: 'greenery', label: 'Greenery', swatch: '#2d6a4f', hud: '#14281d' },
  { id: 'scenery', label: 'Scenery', swatch: '#b85d3b', hud: '#1e2936' },
  { id: 'grass', label: 'Grass', swatch: '#3a7d2c', hud: '#1a3318' },
  { id: 'space', label: 'Space', swatch: '#60a5fa', hud: '#090d16' },
  { id: 'wooden', label: 'Wooden', swatch: '#9a5528', hud: '#2b1e16' },
]

const VALID_IDS = new Set(UI_THEMES.map((t) => t.id))

export function loadUiTheme() {
  try {
    const saved = globalThis?.localStorage?.getItem(STORAGE_KEY)
    if (saved && VALID_IDS.has(saved)) return saved
  } catch {
    // ignore storage errors
  }
  return 'coastal'
}

export function applyUiTheme(themeId) {
  const id = VALID_IDS.has(themeId) ? themeId : 'coastal'
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.uiTheme = id
    const meta = document.querySelector('meta[name="theme-color"]')
    const entry = UI_THEMES.find((t) => t.id === id)
    if (meta && entry) meta.setAttribute('content', entry.hud)
  }
  return id
}

export function saveUiTheme(themeId) {
  const id = applyUiTheme(themeId)
  try {
    globalThis?.localStorage?.setItem(STORAGE_KEY, id)
  } catch {
    // ignore storage errors
  }
  return id
}
