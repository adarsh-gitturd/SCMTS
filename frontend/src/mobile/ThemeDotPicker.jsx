import { useEffect, useRef, useState } from 'react'
import { hapticTap } from './nativeBridge.js'
import { loadUiTheme, saveUiTheme, UI_THEMES } from './uiThemes.js'

// Compact header theme switcher button with 6-theme 2-tone swatch popover.
export default function ThemeDotPicker() {
  const [uiTheme, setUiTheme] = useState(() => loadUiTheme())
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)

  const current = UI_THEMES.find((t) => t.id === uiTheme) ?? UI_THEMES[0]

  useEffect(() => {
    if (!open) return undefined
    function onDocPointerDown(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onDocPointerDown)
    return () => document.removeEventListener('pointerdown', onDocPointerDown)
  }, [open])

  function choose(id) {
    hapticTap('light')
    setUiTheme(saveUiTheme(id))
    setOpen(false)
  }

  return (
    <div className="hdr-theme" ref={wrapRef}>
      <button
        type="button"
        className="hdr-theme__btn"
        aria-expanded={open}
        aria-label={`Theme: ${current.label}. Switch theme`}
        onClick={() => {
          hapticTap('light')
          setOpen((o) => !o)
        }}
      >
        <span
          className="hdr-theme__dot"
          style={{ background: `linear-gradient(135deg, ${current.hud} 50%, ${current.swatch} 50%)` }}
          aria-hidden="true"
        />
        <span className="hdr-theme__label">{current.label}</span>
      </button>

      {open && (
        <div className="hdr-theme__popover" role="dialog" aria-label="Choose app theme">
          <div className="hdr-theme__grid" role="group" aria-label="App themes">
            {UI_THEMES.map((t) => {
              const active = uiTheme === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`hdr-theme__opt${active ? ' hdr-theme__opt--active' : ''}`}
                  aria-pressed={active}
                  onClick={() => choose(t.id)}
                >
                  <span
                    className="hdr-theme__dot"
                    style={{ background: `linear-gradient(135deg, ${t.hud} 50%, ${t.swatch} 50%)` }}
                    aria-hidden="true"
                  />
                  <span>{t.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
