import { useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { hapticTap } from '../mobile/nativeBridge.js'
import {
  getApiBaseUrl,
  getCustomServerUrl,
  isNativeApp,
  normalizeBaseUrl,
  setCustomServerUrl,
} from '../mobile/platform.js'

function loginErrorMessage(err) {
  switch (err?.status) {
    case 401:
      return 'Invalid email or password.'
    case 400:
      return 'Please enter your email and password.'
    case 0:
      return 'Cannot reach the SCMTS server. Check your network or Server URL below.'
    default:
      return "Couldn't sign in right now. Please try again."
  }
}

export default function LoginPage() {
  const { login, loginGuest } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [staffOpen, setStaffOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [guestRole, setGuestRole] = useState(null) // 'student' | 'driver' | 'admin' | null
  const [error, setError] = useState('')
  const [guestError, setGuestError] = useState('')
  const [serverOpen, setServerOpen] = useState(false)
  const [serverInput, setServerInput] = useState(() => getCustomServerUrl())
  const [serverSaved, setServerSaved] = useState('')

  const busy = loading || guestRole !== null

  async function handleSubmit(e) {
    e.preventDefault()
    if (busy) return
    hapticTap('medium')
    setError('')
    setGuestError('')
    setLoading(true)
    try {
      await login(email.trim(), password)
      // Success: RedirectIfAuthed sends the user on.
    } catch (err) {
      setError(loginErrorMessage(err))
      setLoading(false)
    }
  }

  async function handleGuestLogin(role = 'student') {
    if (busy) return
    hapticTap('medium')
    setError('')
    setGuestError('')
    setGuestRole(role)
    try {
      await loginGuest(role)
      // Success: RedirectIfAuthed sends the user to the role's home page.
    } catch (err) {
      setGuestError(loginErrorMessage(err))
      setGuestRole(null)
    }
  }

  function handleSaveServer(e) {
    e.preventDefault()
    const trimmed = serverInput.trim()
    if (trimmed !== '' && !normalizeBaseUrl(trimmed)) {
      setServerSaved('Enter a valid http:// or https:// URL (e.g. http://192.168.1.10:8080)')
      return
    }
    const clean = setCustomServerUrl(trimmed)
    setServerInput(clean)
    setServerSaved(clean ? `Using ${clean}` : `Reset to default (${getApiBaseUrl() || 'same origin'})`)
  }

  const native = isNativeApp()

  return (
    <main className="login-screen">
      {/* Bespoke VIT Vellore architectural road-network & contour line-art backdrop */}
      <svg
        className="login-backdrop"
        viewBox="0 0 1200 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="loginGlowA" cx="24%" cy="28%" r="48%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.16)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </radialGradient>
          <radialGradient id="loginGlowB" cx="80%" cy="76%" r="52%">
            <stop offset="0%" stopColor="rgba(56,189,248,0.16)" />
            <stop offset="100%" stopColor="rgba(56,189,248,0)" />
          </radialGradient>
        </defs>
        <rect width="1200" height="900" fill="url(#loginGlowA)" />
        <rect width="1200" height="900" fill="url(#loginGlowB)" />

        {/* Subtle topographic elevation contours */}
        <g fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1.2">
          <ellipse cx="620" cy="460" rx="540" ry="310" />
          <ellipse cx="620" cy="460" rx="410" ry="230" />
          <ellipse cx="620" cy="460" rx="280" ry="150" />
        </g>

        {/* Stylized VIT campus main shuttle loop & cross-corridors */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            id="vitLoopMain"
            d="M -40 610 C 170 590, 290 480, 460 450 S 760 440, 910 340 S 1110 250, 1250 280"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="2.4"
          />
          <path
            id="vitLoopNorth"
            d="M 140 860 C 260 660, 410 540, 560 430 S 810 240, 960 70"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1.8"
            strokeDasharray="6 8"
          />
          <path
            id="vitLoopEast"
            d="M 80 210 C 290 250, 460 350, 640 460 S 940 630, 1230 680"
            stroke="rgba(255,255,255,0.11)"
            strokeWidth="1.6"
          />
        </g>

        {/* Subtle stop nodes */}
        <g fill="rgba(255,255,255,0.34)">
          <circle cx="245" cy="542" r="4.5" />
          <circle cx="460" cy="450" r="5" />
          <circle cx="678" cy="422" r="4.5" />
          <circle cx="910" cy="340" r="5" />
          <circle cx="560" cy="430" r="4" />
          <circle cx="775" cy="252" r="4" />
        </g>

        {/* Gently gliding shuttle beacons along the campus corridors */}
        <circle r="5.5" fill="#34d399" opacity="0.85">
          <animateMotion dur="22s" repeatCount="indefinite" path="M -40 610 C 170 590, 290 480, 460 450 S 760 440, 910 340 S 1110 250, 1250 280" />
        </circle>
        <circle r="4.5" fill="#60a5fa" opacity="0.8">
          <animateMotion dur="26s" begin="-9s" repeatCount="indefinite" path="M 140 860 C 260 660, 410 540, 560 430 S 810 240, 960 70" />
        </circle>
        <circle r="4.5" fill="#fbbf24" opacity="0.78">
          <animateMotion dur="29s" begin="-14s" repeatCount="indefinite" path="M 80 210 C 290 250, 460 350, 640 460 S 940 630, 1230 680" />
        </circle>
      </svg>

      <div className="login-shell">
        <div className="login-hero">
          <span className="login-hero__badge">VIT VELLORE</span>
          <h1>SCMTS Transit</h1>
          <p>Live 3D shuttle tracking, AI arrival forecasts &amp; driver telemetry</p>
        </div>

        <div className="login-card">
          <div className="login-student-hero">
            <button
              type="button"
              className="login-submit login-submit--student"
              onClick={() => handleGuestLogin('student')}
              disabled={busy}
            >
              {guestRole === 'student' ? 'Opening Student Map…' : 'Open Live Campus Map (Student)'}
            </button>
            <div className="login-role-row" role="group" aria-label="Quick role preview">
              <button
                type="button"
                className="login-guest"
                onClick={() => handleGuestLogin('driver')}
                disabled={busy}
              >
                {guestRole === 'driver' ? 'Opening Driver…' : 'Driver Mode'}
              </button>
              <button
                type="button"
                className="login-guest"
                onClick={() => handleGuestLogin('admin')}
                disabled={busy}
              >
                {guestRole === 'admin' ? 'Opening Admin…' : 'Admin Mode'}
              </button>
            </div>
            <p className="login-guest__hint">
              One-tap access to Student 3D Map, Driver Cockpit, or Admin Digital Twin — no password needed.
            </p>
            {guestError && (
              <p className="login-error" role="alert">
                {guestError}
              </p>
            )}
          </div>

          <div className="login-divider" aria-hidden="true">
            <span>or</span>
          </div>

          <button
            type="button"
            className={`login-staff-toggle${staffOpen ? ' login-staff-toggle--open' : ''}`}
            aria-expanded={staffOpen}
            onClick={() => {
              hapticTap('light')
              setStaffOpen((o) => !o)
            }}
          >
            <span>Driver, Admin &amp; Student Sign In</span>
            <span className="login-staff-toggle__chev" aria-hidden="true">
              {staffOpen ? '▴' : '▾'}
            </span>
          </button>

          {staffOpen && (
            <form className="login-staff-form" onSubmit={handleSubmit}>
              <label htmlFor="login-email">
                Campus Email
                <input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="username"
                  placeholder="you@vit.ac.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={busy}
                />
              </label>

              <label htmlFor="login-password">
                Password
                <div className="login-pass-wrap">
                  <input
                    id="login-password"
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className="login-pass-toggle"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPass((v) => !v)}
                  >
                    {showPass ? 'Hide' : 'Show'}
                  </button>
                </div>
              </label>

              {error && (
                <p className="login-error" role="alert">
                  {error}
                </p>
              )}

              <button type="submit" className="login-submit login-submit--staff" disabled={busy}>
                {loading ? 'Signing in…' : 'Sign in with Email'}
              </button>
            </form>
          )}
        </div>

        {(native || serverOpen || getCustomServerUrl() !== '') && (
          <div className="login-server">
            <button
              type="button"
              className="login-server__toggle"
              aria-expanded={serverOpen}
              onClick={() => setServerOpen((o) => !o)}
            >
              ⚙ Server connection ({getApiBaseUrl() || 'same-origin'})
            </button>
            {serverOpen && (
              <form className="login-server__form" onSubmit={handleSaveServer}>
                <label htmlFor="server-url-input">
                  Backend URL (for LAN / cloud phone testing)
                  <input
                    id="server-url-input"
                    type="url"
                    placeholder="http://192.168.1.10:8080"
                    value={serverInput}
                    onChange={(e) => setServerInput(e.target.value)}
                  />
                </label>
                <div className="login-server__actions">
                  <button type="submit" className="btn-secondary">
                    Save URL
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => {
                      setCustomServerUrl('')
                      setServerInput('')
                      setServerSaved('Reset to default')
                    }}
                  >
                    Reset
                  </button>
                </div>
                {serverSaved && <p className="login-server__note">{serverSaved}</p>}
              </form>
            )}
          </div>
        )}

        {!native && !serverOpen && getCustomServerUrl() === '' && (
          <button type="button" className="login-server__link" onClick={() => setServerOpen(true)}>
            Configure custom server URL
          </button>
        )}
      </div>
    </main>
  )
}
