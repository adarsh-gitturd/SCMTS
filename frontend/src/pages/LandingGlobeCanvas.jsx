import { useEffect, useRef } from 'react'
import { hapticTap } from '../mobile/nativeBridge.js'

// Interactive 60fps 3D Transit Globe + Theme-Specific Ambient Animations.
// Supports drag-to-rotate with inertial momentum and tap-to-spark/ripple effects.
const THEME_PALETTE = {
  coastal: { dot: '20, 24, 32', line: '29, 78, 216', accent: '#1d4ed8', secondary: '#d94826', mote: '29, 78, 216' },
  greenery: { dot: '16, 36, 24', line: '45, 106, 79', accent: '#2d6a4f', secondary: '#c96a2b', mote: '45, 106, 79' },
  scenery: { dot: '30, 41, 54', line: '184, 93, 59', accent: '#b85d3b', secondary: '#2b5f82', mote: '184, 93, 59' },
  grass: { dot: '24, 43, 21', line: '47, 114, 36', accent: '#2f7224', secondary: '#ca6702', mote: '58, 125, 44' },
  space: { dot: '226, 232, 240', line: '96, 165, 250', accent: '#60a5fa', secondary: '#fbbf24', mote: '226, 232, 240' },
  wooden: { dot: '43, 30, 22', line: '154, 85, 40', accent: '#9a5528', secondary: '#2c6e58', mote: '154, 85, 40' },
}

const SPHERE_POINTS = (() => {
  const n = 260
  const pts = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < n; i += 1) {
    const y = 1 - (i / (n - 1)) * 2
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = golden * i
    pts.push([Math.cos(theta) * r, y, Math.sin(theta) * r])
  }
  return pts
})()

const HUBS = [
  [0.72, 0.28, 0.63],
  [-0.58, 0.48, 0.65],
  [0.18, -0.55, 0.81],
  [-0.76, -0.22, -0.61],
  [0.44, 0.64, -0.63],
  [0.68, -0.38, -0.63],
].map(([x, y, z]) => {
  const m = Math.hypot(x, y, z)
  return [x / m, y / m, z / m]
})

const ARCS = [
  { from: 0, to: 1, speed: 0.28, phase: 0.0, alt: 0.32, primary: true },
  { from: 1, to: 2, speed: 0.24, phase: 0.35, alt: 0.28, primary: false },
  { from: 2, to: 5, speed: 0.26, phase: 0.65, alt: 0.34, primary: true },
  { from: 0, to: 4, speed: 0.22, phase: 0.18, alt: 0.3, primary: false },
  { from: 3, to: 1, speed: 0.25, phase: 0.5, alt: 0.35, primary: true },
  { from: 4, to: 3, speed: 0.21, phase: 0.8, alt: 0.29, primary: false },
]

const ORBITS = [
  { r: 1.24, tiltX: 0.44, tiltZ: -0.26, speed: 0.36, phase: 0.2, primary: true },
  { r: 1.4, tiltX: -0.56, tiltZ: 0.34, speed: -0.25, phase: 2.3, primary: false },
  { r: 1.13, tiltX: 0.88, tiltZ: 0.16, speed: 0.3, phase: 4.2, primary: true },
]

const AMBIENT_SEEDS = Array.from({ length: 56 }, (_, i) => {
  const s1 = Math.sin(i * 12.9898 + 1.23) * 43758.5453
  const s2 = Math.sin(i * 78.233 + 4.56) * 43758.5453
  const s3 = Math.sin(i * 45.164 + 7.89) * 43758.5453
  return {
    x: s1 - Math.floor(s1),
    y: s2 - Math.floor(s2),
    size: 0.6 + (s3 - Math.floor(s3)) * 2.1,
    speed: 0.015 + ((i % 7) / 7) * 0.035,
    phase: (i * 1.37) % (Math.PI * 2),
  }
})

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
  const x = Math.cos(angle) * r
  const z = Math.sin(angle) * r
  const cx = Math.cos(tiltX)
  const sx = Math.sin(tiltX)
  const y1 = -z * sx
  const z1 = z * cx
  const cz = Math.cos(tiltZ)
  const sz = Math.sin(tiltZ)
  return [x * cz - y1 * sz, x * sz + y1 * cz, z1]
}

function arcPoint(p0, p1, t, lift) {
  const x = p0[0] * (1 - t) + p1[0] * t
  const y = p0[1] * (1 - t) + p1[1] * t
  const z = p0[2] * (1 - t) + p1[2] * t
  const len = Math.hypot(x, y, z) || 1
  const r = 1 + Math.sin(t * Math.PI) * lift
  return [(x / len) * r, (y / len) * r, (z / len) * r]
}

function drawThemeAmbient(ctx, theme, pal, w, h, cx, cy, radius, t) {
  if (theme === 'space') {
    for (const st of AMBIENT_SEEDS) {
      const tw = 0.22 + 0.65 * (0.5 + 0.5 * Math.sin(t * (1.2 + st.speed * 40) + st.phase))
      ctx.beginPath()
      ctx.arc(st.x * w, st.y * h, st.size * 0.72, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(${pal.mote}, ${tw.toFixed(3)})`
      ctx.fill()
    }
    const cycle = t % 6.5
    if (cycle < 0.85) {
      const p = cycle / 0.85
      const sx = w * (0.15 + p * 0.45)
      const sy = h * (0.12 + p * 0.18)
      const grad = ctx.createLinearGradient(sx, sy, sx - 70, sy - 28)
      grad.addColorStop(0, 'rgba(255,255,255,0.65)')
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.strokeStyle = grad
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.lineTo(sx - 70, sy - 28)
      ctx.stroke()
    }
    return
  }

  if (theme === 'greenery' || theme === 'grass') {
    for (const m of AMBIENT_SEEDS.slice(0, 34)) {
      const y = (((m.y - t * m.speed * 0.9) % 1) + 1) % 1
      const sway = Math.sin(t * 0.9 + m.phase) * 18
      const x = (m.x * w + sway + w) % w
      const py = y * h
      ctx.save()
      ctx.translate(x, py)
      ctx.rotate(Math.sin(t * 0.7 + m.phase) * 0.6)
      ctx.fillStyle = `rgba(${pal.mote}, ${(0.1 + m.size * 0.05).toFixed(3)})`
      ctx.beginPath()
      ctx.ellipse(0, 0, m.size * 1.9, m.size * 0.85, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    return
  }

  if (theme === 'scenery') {
    for (let layer = 0; layer < 3; layer += 1) {
      ctx.beginPath()
      const baseY = h * (0.72 + layer * 0.08)
      for (let x = 0; x <= w; x += 24) {
        const y =
          baseY +
          Math.sin(x * 0.0045 + t * (0.35 + layer * 0.12) + layer * 1.7) * (18 - layer * 3) +
          Math.cos(x * 0.009 - t * 0.2) * 8
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.strokeStyle = `rgba(${pal.mote}, ${(0.14 - layer * 0.03).toFixed(3)})`
      ctx.lineWidth = 1.2
      ctx.stroke()
    }
    return
  }

  if (theme === 'wooden') {
    for (let ring = 0; ring < 5; ring += 1) {
      const r = radius * (1.52 + ring * 0.28) + Math.sin(t * 0.6 + ring) * 4
      ctx.beginPath()
      ctx.ellipse(cx, cy, r * 1.18, r * 0.86, -0.18, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(${pal.mote}, ${(0.08 - ring * 0.012).toFixed(3)})`
      ctx.lineWidth = 1
      ctx.stroke()
    }
    return
  }

  for (let i = 0; i < 3; i += 1) {
    const p = (t * 0.18 + i / 3) % 1
    const r = radius * (1.02 + p * 0.85)
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.strokeStyle = `rgba(${pal.line}, ${((1 - p) * 0.12).toFixed(3)})`
    ctx.lineWidth = 1
    ctx.stroke()
  }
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

    // Interactive rotation state (drag + inertial momentum)
    let userRotY = 0
    let userRotX = 0
    let velY = 0
    let velX = 0
    let dragging = false
    let activePointerId = null
    let downX = 0
    let downY = 0
    let lastX = 0
    let lastY = 0
    let movedDist = 0

    // Interactive tap ripples & sparks
    const ripples = [] // { x, y, born, color }
    const sparks = [] // { x, y, vx, vy, born, life, size, color }

    function resize() {
      const rect = canvas.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }

    function spawnTapEffect(x, y) {
      const pal = THEME_PALETTE[themeRef.current] ?? THEME_PALETTE.coastal
      const now = performance.now()
      ripples.push({ x, y, born: now, color: pal.accent, maxR: 58 })
      ripples.push({ x, y, born: now + 95, color: pal.secondary, maxR: 38 })
      for (let i = 0; i < 11; i += 1) {
        const angle = (i / 11) * Math.PI * 2 + (Math.random() - 0.5) * 0.45
        const speed = 1.1 + Math.random() * 2.1
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          born: now,
          life: 480 + Math.random() * 240,
          size: 1.4 + Math.random() * 1.4,
          color: i % 2 === 0 ? pal.accent : pal.secondary,
        })
      }
      // Subtle spin impulse on tap
      velY += 0.032
      hapticTap('light')
    }

    function onPointerDown(e) {
      if (e.button !== undefined && e.button !== 0) return
      const rect = canvas.getBoundingClientRect()
      activePointerId = e.pointerId
      dragging = true
      downX = e.clientX - rect.left
      downY = e.clientY - rect.top
      lastX = downX
      lastY = downY
      movedDist = 0
      canvas.setPointerCapture?.(e.pointerId)
    }

    function onPointerMove(e) {
      if (!dragging || e.pointerId !== activePointerId) return
      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      const dx = x - lastX
      const dy = y - lastY
      movedDist += Math.hypot(dx, dy)
      lastX = x
      lastY = y

      // Subtle, tactile 1:1 drag rotation
      const stepY = dx * 0.0068
      const stepX = dy * 0.0052
      userRotY += stepY
      userRotX = Math.max(-0.95, Math.min(0.95, userRotX + stepX))
      velY = stepY * 0.72
      velX = stepX * 0.55
    }

    function onPointerUp(e) {
      if (e.pointerId !== activePointerId) return
      const rect = canvas.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top
      dragging = false
      activePointerId = null
      if (movedDist < 9) {
        spawnTapEffect(x, y)
      }
    }

    resize()
    window.addEventListener('resize', resize)
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)

    const start = performance.now()

    function render(now) {
      const t = reducedMotion ? 0 : (now - start) / 1000

      // Apply smooth inertial momentum when not dragging
      if (!dragging) {
        userRotY += velY
        userRotX = Math.max(-0.95, Math.min(0.95, userRotX + velX))
        velY *= 0.94
        velX *= 0.92
        if (Math.abs(velY) < 0.0001) velY = 0
        if (Math.abs(velX) < 0.0001) velX = 0
      }

      const theme = themeRef.current
      const pal = THEME_PALETTE[theme] ?? THEME_PALETTE.coastal
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      const wide = width >= 900
      const cx = wide ? width * 0.64 : width * 0.5
      const cy = wide ? height * 0.5 : Math.min(height * 0.3, 240)
      const radius = wide
        ? Math.min(width * 0.23, height * 0.34, 240)
        : Math.min(width * 0.32, height * 0.175, 132)
      const fov = radius * 3.4

      const rotY = t * 0.2 + userRotY
      const rotX = 0.24 + Math.sin(t * 0.35) * 0.05 + userRotX

      // 0. Theme-specific living ambient animation
      drawThemeAmbient(ctx, theme, pal, width, height, cx, cy, radius, t)

      // 1. Subtle meridian wireframe rings
      for (let m = 0; m < 4; m += 1) {
        const lngOffset = (m / 4) * Math.PI
        ctx.beginPath()
        for (let i = 0; i <= 48; i += 1) {
          const lat = (i / 48) * Math.PI * 2
          const x = Math.cos(lat) * Math.cos(lngOffset)
          const y = Math.sin(lat)
          const z = Math.cos(lat) * Math.sin(lngOffset)
          const [rx, ry, rz] = rotatePoint(x, y, z, rotY, rotX)
          const scale = fov / (fov + rz * radius)
          const px = cx + rx * radius * scale
          const py = cy + ry * radius * scale
          if (i === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.strokeStyle = `rgba(${pal.dot}, 0.055)`
        ctx.lineWidth = 0.9
        ctx.stroke()
      }

      // 2. Inclined orbital rings
      for (const orb of ORBITS) {
        ctx.beginPath()
        const steps = 90
        for (let i = 0; i <= steps; i += 1) {
          const a = (i / steps) * Math.PI * 2
          const [ox, oy, oz] = orbitPoint(a, orb.r, orb.tiltX, orb.tiltZ)
          const [rx, ry, rz] = rotatePoint(ox, oy, oz, rotY * 0.4, rotX * 0.55)
          const scale = fov / (fov + rz * radius)
          const px = cx + rx * radius * scale
          const py = cy + ry * radius * scale
          if (i === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.strokeStyle = `rgba(${pal.dot}, 0.11)`
        ctx.lineWidth = 1
        ctx.stroke()
      }

      // 3. Depth-sorted Fibonacci sphere dots
      for (const [x, y, z] of SPHERE_POINTS) {
        const [rx, ry, rz] = rotatePoint(x, y, z, rotY, rotX)
        const depth = (1 - rz) * 0.5
        const scale = fov / (fov + rz * radius)
        const px = cx + rx * radius * scale
        const py = cy + ry * radius * scale
        ctx.beginPath()
        ctx.arc(px, py, 0.8 + depth * 1.45, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(${pal.dot}, ${(0.05 + depth * 0.36).toFixed(3)})`
        ctx.fill()
      }

      // 4. Elevated 3D geodesic transit arcs + traveling pulses + arrival ripples
      for (const arc of ARCS) {
        const p0 = HUBS[arc.from]
        const p1 = HUBS[arc.to]
        const color = arc.primary ? pal.accent : pal.secondary
        const segs = 28

        ctx.beginPath()
        for (let s = 0; s <= segs; s += 1) {
          const [ax, ay, az] = arcPoint(p0, p1, s / segs, arc.alt)
          const [rx, ry, rz] = rotatePoint(ax, ay, az, rotY, rotX)
          const scale = fov / (fov + rz * radius)
          const px = cx + rx * radius * scale
          const py = cy + ry * radius * scale
          if (s === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.strokeStyle = color
        ctx.globalAlpha = 0.2
        ctx.lineWidth = 1.2
        ctx.stroke()

        const head = (t * arc.speed + arc.phase) % 1
        const tail = Math.max(0, head - 0.24)
        const pulseSegs = 12
        for (let s = 0; s < pulseSegs; s += 1) {
          const u0 = tail + ((head - tail) * s) / pulseSegs
          const u1 = tail + ((head - tail) * (s + 1)) / pulseSegs
          const [a0x, a0y, a0z] = arcPoint(p0, p1, u0, arc.alt)
          const [a1x, a1y, a1z] = arcPoint(p0, p1, u1, arc.alt)
          const [r0x, r0y, r0z] = rotatePoint(a0x, a0y, a0z, rotY, rotX)
          const [r1x, r1y, r1z] = rotatePoint(a1x, a1y, a1z, rotY, rotX)
          if (r1z > 0.45) continue
          const s0 = fov / (fov + r0z * radius)
          const s1 = fov / (fov + r1z * radius)
          ctx.beginPath()
          ctx.moveTo(cx + r0x * radius * s0, cy + r0y * radius * s0)
          ctx.lineTo(cx + r1x * radius * s1, cy + r1y * radius * s1)
          ctx.strokeStyle = color
          ctx.globalAlpha = ((s + 1) / pulseSegs) * 0.85
          ctx.lineWidth = 2.2
          ctx.stroke()
        }

        if (head > 0.86) {
          const rp = (head - 0.86) / 0.14
          const [hrx, hry, hrz] = rotatePoint(p1[0], p1[1], p1[2], rotY, rotX)
          if (hrz < 0.35) {
            const hs = fov / (fov + hrz * radius)
            ctx.beginPath()
            ctx.arc(cx + hrx * radius * hs, cy + hry * radius * hs, (3 + rp * 11) * hs, 0, Math.PI * 2)
            ctx.strokeStyle = color
            ctx.globalAlpha = (1 - rp) * 0.7
            ctx.lineWidth = 1.4
            ctx.stroke()
          }
        }
        ctx.globalAlpha = 1
      }

      // 5. Campus hub markers
      for (const [hx, hy, hz] of HUBS) {
        const [rx, ry, rz] = rotatePoint(hx, hy, hz, rotY, rotX)
        if (rz > 0.35) continue
        const scale = fov / (fov + rz * radius)
        ctx.beginPath()
        ctx.arc(cx + rx * radius * scale, cy + ry * radius * scale, 2.8 * scale, 0, Math.PI * 2)
        ctx.fillStyle = pal.accent
        ctx.globalAlpha = Math.max(0.2, 0.9 - rz)
        ctx.fill()
        ctx.globalAlpha = 1
      }

      // 6. Orbiting satellites
      for (const orb of ORBITS) {
        const headAngle = orb.phase + t * orb.speed
        const trailLen = 0.48
        const trailSteps = 18
        const color = orb.primary ? pal.accent : pal.secondary

        for (let s = 0; s < trailSteps; s += 1) {
          const t0 = s / trailSteps
          const t1 = (s + 1) / trailSteps
          const a0 = headAngle - Math.sign(orb.speed) * trailLen * (1 - t0)
          const a1 = headAngle - Math.sign(orb.speed) * trailLen * (1 - t1)
          const [x0, y0, z0] = orbitPoint(a0, orb.r, orb.tiltX, orb.tiltZ)
          const [x1, y1, z1] = orbitPoint(a1, orb.r, orb.tiltX, orb.tiltZ)
          const [rx0, ry0, rz0] = rotatePoint(x0, y0, z0, rotY * 0.4, rotX * 0.55)
          const [rx1, ry1, rz1] = rotatePoint(x1, y1, z1, rotY * 0.4, rotX * 0.55)
          const s0 = fov / (fov + rz0 * radius)
          const s1 = fov / (fov + rz1 * radius)
          ctx.beginPath()
          ctx.moveTo(cx + rx0 * radius * s0, cy + ry0 * radius * s0)
          ctx.lineTo(cx + rx1 * radius * s1, cy + ry1 * radius * s1)
          ctx.strokeStyle = color
          ctx.globalAlpha = t1 * 0.65
          ctx.lineWidth = 1.8
          ctx.stroke()
        }

        const [hx, hy, hz] = orbitPoint(headAngle, orb.r, orb.tiltX, orb.tiltZ)
        const [hrx, hry, hrz] = rotatePoint(hx, hy, hz, rotY * 0.4, rotX * 0.55)
        const hs = fov / (fov + hrz * radius)
        ctx.globalAlpha = 0.95
        ctx.beginPath()
        ctx.arc(cx + hrx * radius * hs, cy + hry * radius * hs, 3.4 * hs, 0, Math.PI * 2)
        ctx.fillStyle = color
        ctx.fill()
        ctx.globalAlpha = 1
      }

      // 7. Interactive tap shockwave ripples
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const rp = ripples[i]
        const age = now - rp.born
        if (age < 0) continue
        const p = age / 620
        if (p >= 1) {
          ripples.splice(i, 1)
          continue
        }
        const ease = 1 - (1 - p) * (1 - p)
        ctx.beginPath()
        ctx.arc(rp.x, rp.y, 4 + ease * rp.maxR, 0, Math.PI * 2)
        ctx.strokeStyle = rp.color
        ctx.globalAlpha = (1 - p) * 0.65
        ctx.lineWidth = 1.6 * (1 - p * 0.5)
        ctx.stroke()
        ctx.globalAlpha = 1
      }

      // 8. Interactive tap sparks
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const sp = sparks[i]
        const age = now - sp.born
        const p = age / sp.life
        if (p >= 1) {
          sparks.splice(i, 1)
          continue
        }
        sp.x += sp.vx
        sp.y += sp.vy
        sp.vx *= 0.94
        sp.vy *= 0.94
        ctx.beginPath()
        ctx.arc(sp.x, sp.y, sp.size * (1 - p * 0.4), 0, Math.PI * 2)
        ctx.fillStyle = sp.color
        ctx.globalAlpha = (1 - p) * 0.9
        ctx.fill()
        ctx.globalAlpha = 1
      }

      if (!reducedMotion || ripples.length > 0 || sparks.length > 0 || dragging || Math.abs(velY) > 0) {
        rafId = requestAnimationFrame(render)
      }
    }

    rafId = requestAnimationFrame(render)

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
    }
  }, [])

  return <canvas ref={canvasRef} className="landing-globe landing-globe--interactive" aria-hidden="true" />
}
