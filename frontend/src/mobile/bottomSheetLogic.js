// Pure snap math for the mobile draggable BottomSheet ('peek' | 'half' | 'full').
// Safe to test directly in Node via bottomSheetLogic.check.js.

export const SNAP_ORDER = ['peek', 'half', 'full']

const DRAG_THRESHOLD_PX = 44
const FLICK_VELOCITY_PX_PER_MS = 0.45

export function clampSnap(snap) {
  return SNAP_ORDER.includes(snap) ? snap : 'half'
}

// Tapping the sheet handle cycles half -> full -> peek -> half.
export function nextCycleSnap(current) {
  switch (clampSnap(current)) {
    case 'peek':
      return 'half'
    case 'half':
      return 'full'
    case 'full':
      return 'peek'
    default:
      return 'half'
  }
}

// Resolves target snap point after a vertical drag gesture.
// deltaY > 0 means finger dragged downward (closing/shrinking);
// deltaY < 0 means finger dragged upward (expanding).
export function resolveDragSnap(startSnap, deltaY, velocityY = 0) {
  const idx = SNAP_ORDER.indexOf(clampSnap(startSnap))
  if (!Number.isFinite(deltaY)) return SNAP_ORDER[idx]

  // Fast flick overrides small displacement
  if (Number.isFinite(velocityY) && Math.abs(velocityY) >= FLICK_VELOCITY_PX_PER_MS) {
    if (velocityY < 0) return SNAP_ORDER[Math.min(SNAP_ORDER.length - 1, idx + 1)]
    return SNAP_ORDER[Math.max(0, idx - 1)]
  }

  // Large drag jumps two steps (e.g. full -> peek or peek -> full)
  if (deltaY <= -DRAG_THRESHOLD_PX * 4.5) return 'full'
  if (deltaY >= DRAG_THRESHOLD_PX * 4.5) return 'peek'

  if (deltaY <= -DRAG_THRESHOLD_PX) {
    return SNAP_ORDER[Math.min(SNAP_ORDER.length - 1, idx + 1)]
  }
  if (deltaY >= DRAG_THRESHOLD_PX) {
    return SNAP_ORDER[Math.max(0, idx - 1)]
  }
  return SNAP_ORDER[idx]
}
