import { useRef, useState } from 'react'
import { clampSnap, nextCycleSnap, resolveDragSnap } from './bottomSheetLogic.js'
import { hapticTap } from './nativeBridge.js'

// Responsive panel:
// - Mobile (< 768px): Uber / Google Maps style draggable multi-snap bottom sheet ('peek' | 'half' | 'full')
// - Desktop (>= 768px): Glassmorphic floating right-hand side card (.side-panel)
export default function BottomSheet({ snap, onSnapChange, peekTitle, peekSub, children }) {
  const activeSnap = clampSnap(snap)
  const dragRef = useRef(null)
  const [dragOffsetY, setDragOffsetY] = useState(0)

  function handlePointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      lastY: e.clientY,
      lastT: performance.now(),
      velocityY: 0,
      moved: false,
    }
  }

  function handlePointerMove(e) {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    const now = performance.now()
    const dt = Math.max(1, now - d.lastT)
    const dyStep = e.clientY - d.lastY
    d.velocityY = 0.7 * (dyStep / dt) + 0.3 * d.velocityY
    d.lastY = e.clientY
    d.lastT = now
    const totalDy = e.clientY - d.startY
    if (Math.abs(totalDy) > 6) d.moved = true
    // Rubber-band clamp so user can't drag the sheet off-screen
    const clamped = Math.max(-260, Math.min(280, totalDy))
    setDragOffsetY(clamped)
  }

  function finishDrag(e) {
    const d = dragRef.current
    if (!d || (e && d.pointerId !== e.pointerId)) return
    dragRef.current = null
    const totalDy = (e ? e.clientY : d.lastY) - d.startY
    setDragOffsetY(0)

    if (!d.moved) {
      const next = nextCycleSnap(activeSnap)
      hapticTap('light')
      onSnapChange(next)
      return
    }

    const next = resolveDragSnap(activeSnap, totalDy, d.velocityY)
    if (next !== activeSnap) hapticTap('light')
    onSnapChange(next)
  }

  const dragging = dragOffsetY !== 0
  const style = dragging ? { transform: `translate3d(0, ${Math.round(dragOffsetY)}px, 0)`, transition: 'none' } : undefined

  return (
    <aside
      className={`side-panel bottom-sheet bottom-sheet--${activeSnap}`}
      style={style}
      aria-label="Shuttle trip planner"
    >
      <div
        className="bottom-sheet__grabber"
        role="button"
        tabIndex={0}
        aria-expanded={activeSnap !== 'peek'}
        aria-label={`Trip planner sheet (${activeSnap}). Activate to resize`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSnapChange(nextCycleSnap(activeSnap))
          }
        }}
      >
        <span className="bottom-sheet__pill" aria-hidden="true" />
        <div className="bottom-sheet__summary">
          <span className="bottom-sheet__summary-title">{peekTitle}</span>
          {peekSub && <span className="bottom-sheet__summary-sub">{peekSub}</span>}
        </div>
        <span className="bottom-sheet__chevron" aria-hidden="true">
          {activeSnap === 'full' ? '▾' : activeSnap === 'peek' ? '▴' : '⇅'}
        </span>
      </div>

      <div className="bottom-sheet__body">{children}</div>
    </aside>
  )
}
