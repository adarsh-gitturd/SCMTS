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
    } catch (err) {
      setGuestError(loginErrorMessage(err))
      setGuestRole(null)
    }
  }

  return (
    <main className="landing">
      {/* Left / Top Editorial Transit Poster (Swiss / Vignelli Subway Diagram Craft) */}
      <section className="landing-poster" aria-label="VIT Vellore Campus Transit Overview">
        <div className="landing-poster__top">
          <div className="landing-wordmark">
            <span className="landing-wordmark__code">VIT</span>
            <span className="landing-wordmark__sep" aria-hidden="true">/</span>
            <span className="landing-wordmark__name">VELLORE CAMPUS TRANSIT</span>
          </div>
          <span className="landing-coords">12.97°N · 79.16°E</span>
        </div>

        <div className="landing-poster__headline">
          <h1>
            Campus shuttles,
            <br />
            <em>mapped in real time.</em>
          </h1>
          <p>
            Track every VIT shuttle in 3D, check calibrated arrival windows, and pick the fastest walk-plus-ride route across campus.
          </p>
        </div>

        {/* Crisp Vignelli-inspired VIT Vellore Schematic Route Diagram */}
        <div className="landing-diagram" aria-hidden="true">
          <svg viewBox="0 0 560 220" className="landing-diagram__svg" preserveAspectRatio="xMidYMid meet">
            {/* Corridor 1 — Grand Campus Loop (Cobalt) */}
            <path
              d="M 24 148 L 138 148 L 194 92 L 368 92 L 424 148 L 536 148"
              fill="none"
              stroke="var(--landing-line-1)"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Corridor 2 — Men's Hostels to PRP (Vermilion) */}
            <path
              d="M 90 48 L 222 48 L 266 92 L 410 92 L 468 48 L 536 48"
              fill="none"
              stroke="var(--landing-line-2)"
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Corridor 3 — Ladies' Hostels Express (Emerald) */}
            <path
              d="M 24 182 L 240 182 L 292 130 L 392 130 L 444 182 L 512 182"
              fill="none"
              stroke="var(--landing-line-3)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Interchange & Station Nodes */}
            {[
              { x: 56, y: 148, label: 'MAIN GATE', dy: 20, major: true },
              { x: 138, y: 148, label: 'LIBRARY', dy: -14, major: false },
              { x: 228, y: 92, label: 'TT', dy: -16, major: true },
              { x: 344, y: 92, label: 'SJT', dy: -16, major: true },
              { x: 424, y: 148, label: 'LH', dy: 20, major: false },
              { x: 496, y: 48, label: 'PRP', dy: -14, major: true },
              { x: 142, y: 48, label: 'MEN’S HOSTELS', dy: -14, major: true },
            ].map((st) => (
              <g key={st.label}>
                <circle
                  cx={st.x}
                  cy={st.y}
                  r={st.major ? 6.5 : 4.8}
                  fill="var(--landing-poster-bg)"
                  stroke="var(--landing-poster-ink)"
                  strokeWidth={st.major ? 3 : 2.2}
                />
                <text
                  x={st.x}
                  y={st.y + st.dy}
                  textAnchor="middle"
                  className={`landing-station-label${st.major ? ' landing-station-label--major' : ''}`}
                >
                  {st.label}
                </text>
              </g>
            ))}

            {/* Subtle, crisp moving shuttle markers (zero neon blur) */}
            <g className="landing-train">
              <circle r="5" fill="var(--landing-poster-ink)">
                <animateMotion
                  dur="18s"
                  repeatCount="indefinite"
                  path="M 24 148 L 138 148 L 194 92 L 368 92 L 424 148 L 536 148"
                />
              </circle>
              <circle r="4.5" fill="var(--landing-line-2)">
                <animateMotion
                  dur="21s"
                  begin="-7s"
                  repeatCount="indefinite"
                  path="M 90 48 L 222 48 L 266 92 L 410 92 L 468 48 L 536 48"
                />
              </circle>
            </g>
          </svg>
        </div>

        {/* Route Key & Tactile Theme Swatch Strip */}
        <div className="landing-poster__foot">
          <div className="landing-route-key" aria-hidden="true">
            <span>
              <i style={{ background: 'var(--landing-line-1)' }} /> S1 Loop
            </span>
            <span>
              <i style={{ background: 'var(--landing-line-2)' }} /> S2 MH–PRP
            </span>
            <span>
              <i style={{ background: 'var(--landing-line-3)' }} /> S3 LH Express
            </span>
          </div>

          <div className="landing-palette" role="group" aria-label="Choose app theme">
            <span className="landing-palette__label">{activeThemeMeta.label}</span>
            <div className="landing-palette__dots">
              {UI_THEMES.map((t) => {
                const active = uiTheme === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`landing-swatch${active ? ' landing-swatch--active' : ''}`}
                    aria-label={`${t.label} theme`}
                    aria-pressed={active}
                    title={t.label}
                    onClick={() => handleSelectTheme(t.id)}
                  >
                    <span
                      className="landing-swatch__fill"
                      style={{ background: `linear-gradient(135deg, ${t.hud} 50%, ${t.swatch} 50%)` }}
                    />
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Right / Bottom Crisp Boarding-Pass Action Panel */}
      <section className="landing-panel" aria-label="Enter SCMTS">
        <div className="landing-panel__inner">
          <div className="landing-panel__head">
            <span className="landing-kicker">SCMTS · LIVE EDITION</span>
            <h2>Choose your view</h2>
          </div>

          {/* Primary Student Action */}
          <button
            type="button"
            className="landing-cta"
            onClick={() => handleGuestLogin('student')}
            disabled={busy}
          >
            <div className="landing-cta__copy">
              <span className="landing-cta__title">
                {guestRole === 'student' ? 'Opening Student Map…' : 'Open Live Campus Map'}
              </span>
              <span className="landing-cta__sub">Student view · 3D shuttles &amp; AI arrival times</span>
            </div>
            <span className="landing-cta__arrow" aria-hidden="true">
              →
            </span>
          </button>

          {/* Clean Swiss Directory Rows for Driver & Admin */}
          <div className="landing-directory" role="group" aria-label="Operations modes">
            <button
              type="button"
              className="landing-row"
              onClick={() => handleGuestLogin('driver')}
              disabled={busy}
            >
              <span className="landing-row__index">01</span>
              <span className="landing-row__body">
                <strong>{guestRole === 'driver' ? 'Opening Driver Cockpit…' : 'Driver Cockpit'}</strong>
                <span>Broadcast live GPS, status &amp; passenger load</span>
              </span>
              <span className="landing-row__arrow" aria-hidden="true">
                →
              </span>
            </button>

            <button
              type="button"
              className="landing-row"
              onClick={() => handleGuestLogin('admin')}
              disabled={busy}
            >
              <span className="landing-row__index">02</span>
              <span className="landing-row__body">
                <strong>{guestRole === 'admin' ? 'Opening Admin Twin…' : 'Admin Digital Twin'}</strong>
                <span>Fleet control, Trust Gate &amp; What-If simulator</span>
              </span>
              <span className="landing-row__arrow" aria-hidden="true">
                →
              </span>
            </button>
          </div>

          {guestError && (
            <p className="login-error" role="alert">
              {guestError}
            </p>
          )}

          {/* Collapsible VIT Credentials Sign-In */}
          <div className="landing-auth">
            <button
              type="button"
              className="landing-auth__toggle"
              aria-expanded={staffOpen}
              onClick={() => {
                hapticTap('light')
                setStaffOpen((o) => !o)
              }}
            >
              <span>Sign in with VIT email &amp; password</span>
              <span aria-hidden="true">{staffOpen ? '−' : '+'}</span>
            </button>

            {staffOpen && (
              <form className="landing-auth__form" onSubmit={handleSubmit}>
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

                <button type="submit" className="landing-auth__submit" disabled={busy}>
                  {loading ? 'Signing in…' : 'Sign in'}
                </button>
              </form>
            )}
          </div>
        </div>
      </section>
    </main>
  )
}
