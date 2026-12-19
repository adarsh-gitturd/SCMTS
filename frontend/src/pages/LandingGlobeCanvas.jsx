import { useEffect, useRef } from 'react'

// Pure 60fps 3D Fibonacci-sphere dotted globe with inclined great-circle transit arcs.
// Zero external dependencies; tints dynamically from the active UI theme.
const THEME_GLOBE_PALETTE = {
  coastal: { dot: '20, 24, 32', ring: '20, 24, 32', accent: '#1d4ed8', secondary: '#d94826' },
  greenery: { dot: '16, 36, 24', ring: '22, 56, 38', accent: '#2d6a4f', secondary: '#c96a2b' },
  scenery: { dot: '30, 41, 54', ring: '30, 41, 54', accent: '#b85d3b', secondary: '#2b5f82' },
  grass: { dot: '24, 43, 21', ring: '28, 56, 24', accent: '#2f7224', secondary: '#ca6702' },
  space: { dot: '226, 232, 240', ring: '148, 163, 184', accent: '#60a5fa', secondary: '#fbbf24' },
  wooden: { dot: '43, 30, 22', ring: '66, 46, 34', accent: '#9a5528', secondary: '#2c6e58' },
}

// Precompute 220 evenly distributed points on a unit sphere (Fibonacci lattice).
const SPHERE_POINTS = (() => {
  const n = 220
  const pts = []
  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i += 1) {
    const y = 1 - (i / (n - 1)) * 2
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = goldenAngle * i
    pts.push([Math.cos(theta) * r, y, Math.sin(theta) * r])
  }
  return pts
})()

// Three inclined orbital rings around the globe (radius multiplier, x-tilt, z-tilt, speed, phase, colorKey).
const ORBITS = [
  { r: 1.24, tiltX: 0.42, tiltZ: -0.28, speed: 0.34, phase: 0.2, accent: true },
  { r: 1.4, tiltX: -0.55, tiltZ: 0.36, speed: -0.24, phase: 2.4, accent: false },
  { r: 1.12, tiltX: 0.92, tiltZ: 0.14, speed: 0.28, phase: 4.1, accent: true },
]

function rotatePoint(x, y, z, rotY, rotX) {
  const cy = Math.cos(rotY)
  const sy = Math.sin(rotY)
  const x1 = x * cy + z * sy
  const z1 = -x * sy + z * cy

  const cx = Math.cos(rotX)
  const sx = Math.sin(rotX)
  const y2 = y * cx - z1 * sx
  const z2 = y * sx + z1 * cx
  return [x1, y2, z2]
}

function orbitPoint(angle, r, tiltX, tiltZ) {
  let x = Math.cos(angle) * r
  let y = 0
  let z = Math.sin(angle) * r

  // Tilt around X
  const cx = Math.cos(tiltX)
  const sx = Math.sin(tiltX)
  const y1 = y * cx - z * sx
  const z1 = y * sx + z * cx

  // Tilt around Z
  const cz = Math.cos(tiltZ)
  const sz = Math.sin(tiltZ)
  const x2 = x * cz - y1 * sz
  const y2 = x * sz + y1 * cz
  return [x2, y2, z1]
}

export default function LandingGlobeCanvas({ themeId = 'coastal' }) {
  const canvasRef = useRef(null)
  const themeRef = useRef(themeId)

  useEffect(() => {
    themeRef.current = themeId
  }, [themeId])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    let rafId = null
    let width = 0
    let height = 0
    let dpr = 1
    let pointerX = 0
    let pointerY = 0
    let smoothPX = 0
    let smoothPY = 0

    function resize() {
      const rect = canvas.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }

    function onPointerMove(e) {
      if (width <= 0 || height <= 0) return
      pointerX = (e.clientX / width - 0.5) * 0.28
      pointerY = (e.clientY / height - 0.5) * 0.22
    }

    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onPointerMove, { passive: true })

    const start = performance.now()

    function render(now) {
      const elapsed = reducedMotion ? 0 : (now - start) / 1000
      smoothPX += (pointerX - smoothPX) * 0.04
      smoothPY += (pointerY - smoothPY) * 0.04

      const pal = THEME_GLOBE_PALETTE[themeRef.current] ?? THEME_GLOBE_PALETTE.coastal
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      // Position globe gracefully in the upper-center on mobile, or right-center on wide desktop.
      const wide = width >= 900
      const cx = wide ? width * 0.64 : width * 0.5
      const cy = wide ? height * 0.5 : height * 0.34
      const radius = wide ? Math.min(width * 0.25, height * 0.36, 260) : Math.min(width * 0.38, height * 0.22, 165)
      const fov = radius * 3.4

      const rotY = elapsed * 0.16 + smoothPX
      const rotX = 0.24 + smoothPY

      // 1. Subtle outer latitude/meridian wireframe circle
      ctx.beginPath()
      ctx.arc(cx, cy, radius, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(${pal.ring}, 0.09)`
      ctx.lineWidth = 1
      ctx.stroke()

      // 2. Back-half of inclined orbital rings + back-hemisphere sphere dots
      for (const orb of ORBITS) {
        ctx.beginPath()
        const steps = 96
        for (let i = 0; i <= steps; i += 1) {
          const a = (i / steps) * Math.PI * 2
          const [ox, oy, oz] = orbitPoint(a, orb.r, orb.tiltX, orb.tiltZ)
          const [rx, ry, rz] = rotatePoint(ox, oy, oz, rotY * 0.35, rotX * 0.5)
          const scale = fov / (fov + rz * radius)
          const px = cx + rx * radius * scale
          const py = cy + ry * radius * scale
          if (i === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.strokeStyle = `rgba(${pal.ring}, 0.14)`
        ctx.lineWidth = 1.1
        ctx.stroke()
      }

      // 3. Depth-sorted Fibonacci sphere dots
      for (const [x, y, z] of SPHERE_POINTS) {
        const [rx, ry, rz] = rotatePoint(x, y, z, rotY, rotX)
        const depth = (1 - rz) * 0.5 // 0 (back) -> 1 (front)
        const scale = fov / (fov + rz * radius)
        const px = cx + rx * radius * scale
        const py = cy + ry * radius * scale
        const dotR = 0.85 + depth * 1.45
        const alpha = 0.06 + depth * 0.36

        ctx.beginPath()
        ctx.arc(px, py, dotR, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${pal.dot}, ${alpha.toFixed(3)})`
        ctx.fill()
      }

      // 4. Gently orbiting minimalist satellites with fading arc trails
      for (const orb of ORBITS) {
        const headAngle = orb.phase + elapsed * orb.speed
        const trailLen = 0.42
        const trailSteps = 18

        for (let s = 0; s < trailSteps; s += 1) {
          const t0 = s / trailSteps
          const t1 = (s + 1) / trailSteps
          const a0 = headAngle - Math.sign(orb.speed) * trailLen * (1 - t0)
          const a1 = headAngle - Math.sign(orb.speed) * trailLen * (1 - t1)

          const [x0, y0, z0] = orbitPoint(a0, orb.r, orb.tiltX, orb.tiltZ)
          const [x1, y1, z1] = orbitPoint(a1, orb.r, orb.tiltX, orb.tiltZ)
          const [rx0, ry0, rz0] = rotatePoint(x0, y0, z0, rotY * 0.35, rotX * 0.5)
          const [rx1, ry1, rz1] = rotatePoint(x1, y1, z1, rotY * 0.35, rotX * 0.5)

          const s0 = fov / (fov + rz0 * radius)
          const s1 = fov / (fov + rz1 * radius)

          ctx.beginPath()
          ctx.moveTo(cx + rx0 * radius * s0, cy + ry0 * radius * s0)
          ctx.lineTo(cx + rx1 * radius * s1, cy + ry1 * radius * s1)
          ctx.strokeStyle = orb.accent ? pal.accent : pal.secondary
          ctx.globalAlpha = t1 * 0.55
          ctx.lineWidth = 1.6
          ctx.stroke()
        }

        // Orbiting satellite head
        const [hx, hy, hz] = orbitPoint(headAngle, orb.r, orb.tiltX, orb.tiltZ)
        const [hrx, hry, hrz] = rotatePoint(hx, hy, hz, rotY * 0.35, rotX * 0.5)
        const hs = fov / (fov + hrz * radius)
        const hpx = cx + hrx * radius * hs
        const hpy = cy + hry * radius * hs

        ctx.globalAlpha = 0.92
        ctx.beginPath()
        ctx.arc(hpx, hpy, 3.2 * hs, 0, Math.PI * 2)
        ctx.fillStyle = orb.accent ? pal.accent : pal.secondary
        ctx.fill()
        ctx.globalAlpha = 1
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(render)
      }
    }

    rafId = requestAnimationFrame(render)

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onPointerMove)
    }
  }, [])

  return <canvas ref={canvasRef} className="landing-globe" aria-hidden="true" />
}
