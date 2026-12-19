import { useState } from 'react'
import { useAuth } from '../auth/useAuth.js'
import { hapticTap } from '../mobile/nativeBridge.js'
import { loadUiTheme, saveUiTheme, UI_THEMES } from '../mobile/uiThemes.js'

function loginErrorMessage(err) {
  switch (err?.status) {
    case 401:
      return 'Invalid email or password.'
    case 400:
      return 'Please enter your email and password.'
    case 0:
      return 'Cannot reach the SCMTS server. Please check your internet connection.'
    default:
      return "Couldn't sign in right now. Please try again."
  }
}

export default function LoginPage() {
  const { login, loginGuest } = useAuth()
  const [uiTheme, setUiTheme] = useState(() => loadUiTheme())
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [staffOpen, setStaffOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [guestRole, setGuestRole] = useState(null) // 'student' | 'driver' | 'admin' | null
  const [error, setError] = useState('')
  const [guestError, setGuestError] = useState('')

  const busy = loading || guestRole !== null
  const activeThemeMeta = UI_THEMES.find((t) => t.id === uiTheme) ?? UI_THEMES[0]

  function handleSelectTheme(id) {
    hapticTap('light')
    setUiTheme(saveUiTheme(id))
  }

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

  return (
    <main className="login-screen">
      {/* Theme-reactive ambient atmospheric orbs */}
      <div
        className="login-orb login-orb--a"
        style={{ background: activeThemeMeta.swatch }}
        aria-hidden="true"
      />
      <div
        className="login-orb login-orb--b"
        style={{ background: activeThemeMeta.swatch }}
        aria-hidden="true"
      />

      {/* Architectural VIT Vellore blueprint grid, landmarks, shuttle corridors & glowing beacons */}
      <svg
        className="login-backdrop"
        viewBox="0 0 1200 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <pattern id="vitGrid" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
          </pattern>
          <radialGradient id="vitGridFade" cx="50%" cy="46%" r="58%">
            <stop offset="0%" stopColor="white" stopOpacity="1" />
            <stop offset="72%" stopColor="white" stopOpacity="0.35" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <mask id="vitGridMask">
            <rect width="1200" height="900" fill="url(#vitGridFade)" />
          </mask>
          <filter id="beaconGlow" x="-120%" y="-120%" width="340%" height="340%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Faded architectural coordinate grid */}
        <rect width="1200" height="900" fill="url(#vitGrid)" mask="url(#vitGridMask)" />

        {/* Topographic campus elevation rings */}
        <g fill="none" stroke="rgba(255,255,255,0.065)" strokeWidth="1.2">
          <ellipse cx="600" cy="460" rx="560" ry="320" />
          <ellipse cx="600" cy="460" rx="430" ry="240" />
          <ellipse cx="600" cy="460" rx="300" ry="162" />
          <ellipse cx="600" cy="460" rx="180" ry="96" strokeDasharray="3 7" />
        </g>

        {/* Stylized architectural footprints (VIT Lake, TT, SJT, PRP, Main Building) */}
        <g fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.11)" strokeWidth="1.1">
          <path d="M 420 555 C 470 520, 560 525, 610 562 C 635 585, 590 618, 520 612 C 455 608, 395 582, 420 555 Z" />
          <rect x="200" y="476" width="76" height="40" rx="6" transform="rotate(-14 238 496)" />
          <rect x="430" y="388" width="96" height="42" rx="6" transform="rotate(-8 478 409)" />
          <rect x="748" y="352" width="84" height="52" rx="7" transform="rotate(10 790 378)" />
          <rect x="920" y="274" width="94" height="46" rx="7" transform="rotate(-12 967 297)" />
        </g>

        {/* Campus shuttle corridors */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="M -40 620 C 170 595, 290 480, 460 450 S 760 440, 910 340 S 1110 250, 1250 280"
            stroke="rgba(255,255,255,0.2)"
            strokeWidth="2.6"
          />
          <path
            d="M 130 870 C 260 660, 410 540, 560 430 S 810 240, 970 60"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="1.9"
            strokeDasharray="6 8"
          />
          <path
            d="M 70 205 C 290 250, 460 350, 640 460 S 940 630, 1240 685"
            stroke="rgba(255,255,255,0.13)"
            strokeWidth="1.7"
          />
          <path
            d="M -30 390 C 210 370, 390 265, 610 245 S 950 220, 1230 140"
            stroke="rgba(255,255,255,0.09)"
            strokeWidth="1.4"
            strokeDasharray="4 9"
          />
        </g>

        {/* Stop nodes with delicate rings */}
        <g>
          {[
            [245, 542],
            [460, 450],
            [678, 422],
            [910, 340],
            [560, 430],
            [775, 252],
            [385, 285],
          ].map(([cx, cy]) => (
            <g key={`${cx}-${cy}`}>
              <circle cx={cx} cy={cy} r="9" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
              <circle cx={cx} cy={cy} r="3.8" fill="rgba(255,255,255,0.52)" />
            </g>
          ))}
        </g>

        {/* Softly glowing live shuttle beacons gliding along the campus corridors */}
        <g filter="url(#beaconGlow)">
          <circle r="5.5" fill="#34d399" opacity="0.95">
            <animateMotion
              dur="22s"
              repeatCount="indefinite"
              path="M -40 620 C 170 595, 290 480, 460 450 S 760 440, 910 340 S 1110 250, 1250 280"
            />
          </circle>
          <circle r="5" fill="#38bdf8" opacity="0.9">
            <animateMotion
              dur="26s"
              begin="-9s"
              repeatCount="indefinite"
              path="M 130 870 C 260 660, 410 540, 560 430 S 810 240, 970 60"
            />
          </circle>
          <circle r="4.8" fill="#fbbf24" opacity="0.88">
            <animateMotion
              dur="29s"
              begin="-14s"
              repeatCount="indefinite"
              path="M 70 205 C 290 250, 460 350, 640 460 S 940 630, 1240 685"
            />
          </circle>
          <circle r="4.2" fill="#f472b6" opacity="0.82">
            <animateMotion
              dur="24s"
              begin="-5s"
              repeatCount="indefinite"
              path="M -30 390 C 210 370, 390 265, 610 245 S 950 220, 1230 140"
            />
          </circle>
        </g>
      </svg>

      <div className="login-shell">
        <div className="login-hero">
          <div className="login-hero__badges">
            <span className="login-hero__badge">VIT VELLORE</span>
            <span className="login-hero__live">
              <i className="login-hero__pulse" aria-hidden="true" />
              3D Live Twin
            </span>
          </div>
          <h1>SCMTS Transit</h1>
          <p>Real-time 3D campus shuttles, calibrated AI arrival intervals &amp; Digital Twin analytics</p>
          <div className="login-hero__pills" aria-hidden="true">
            <span>6 Shuttle Corridors</span>
            <span>90% Conformal ETA</span>
            <span>What-If Twin</span>
          </div>
        </div>

        <div className="login-card">
          <div className="login-student-hero">
            <button
              type="button"
              className="login-submit login-submit--student"
              onClick={() => handleGuestLogin('student')}
              disabled={busy}
            >
              <svg className="login-btn-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M10 2.5a5.25 5.25 0 0 0-5.25 5.25c0 3.94 5.25 9.75 5.25 9.75s5.25-5.81 5.25-9.75A5.25 5.25 0 0 0 10 2.5Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <circle cx="10" cy="7.75" r="1.9" fill="currentColor" />
              </svg>
              <span>{guestRole === 'student' ? 'Opening Student Map…' : 'Open Live Campus Map (Student)'}</span>
            </button>

            <div className="login-role-row" role="group" aria-label="Quick role preview">
              <button
                type="button"
                className="login-guest"
                onClick={() => handleGuestLogin('driver')}
                disabled={busy}
              >
                <svg className="login-btn-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <rect x="3" y="4" width="14" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
                  <path d="M3 9.5h14M6.5 14v2M13.5 14v2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
                <span>{guestRole === 'driver' ? 'Opening Driver…' : 'Driver Mode'}</span>
              </button>
              <button
                type="button"
                className="login-guest"
                onClick={() => handleGuestLogin('admin')}
                disabled={busy}
              >
                <svg className="login-btn-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path
                    d="M10 2.5 16.5 6.2v7.6L10 17.5 3.5 13.8V6.2L10 2.5Z"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path d="M10 10v7.5M10 10 16.5 6.2M10 10 3.5 6.2" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                <span>{guestRole === 'admin' ? 'Opening Admin…' : 'Admin Mode'}</span>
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
            <span>Sign in with VIT Account</span>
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

        {/* Landing Page Multi-Theme Switcher */}
        <div className="login-theme-bar" role="group" aria-label="Choose app theme">
          {UI_THEMES.map((t) => {
            const active = uiTheme === t.id
            return (
              <button
                key={t.id}
                type="button"
                className={`login-theme-chip${active ? ' login-theme-chip--active' : ''}`}
                aria-pressed={active}
                onClick={() => handleSelectTheme(t.id)}
              >
                <span
                  className="login-theme-chip__dot"
                  style={{ background: `linear-gradient(135deg, ${t.hud} 50%, ${t.swatch} 50%)` }}
                  aria-hidden="true"
                />
                <span>{t.label}</span>
              </button>
            )
          })}
        </div>
      </div>
    </main>
  )
}
