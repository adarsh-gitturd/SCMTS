import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import { hapticTap } from '../mobile/nativeBridge.js'
import { loadUiTheme, saveUiTheme, UI_THEMES } from '../mobile/uiThemes.js'
import LandingGlobeCanvas from './LandingGlobeCanvas.jsx'

function loginErrorMessage(err) {
  switch (err?.status) {
    case 401:
      return 'Invalid email or password.'
    case 400:
      return 'Enter your email and password.'
    case 0:
      return 'Server unreachable.'
    default:
      return 'Could not sign in.'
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
    <main className="landing-min">
      {/* Subtle 60fps 3D rotating dotted globe + orbital shuttle arcs */}
      <LandingGlobeCanvas themeId={uiTheme} />

      <div className="landing-min__chrome">
        <header className="landing-min__top">
          <div className="landing-min__top-left">
            <span className="landing-min__brand">VIT · SCMTS</span>
            <Link
              to="/research"
              className="landing-min__research-btn"
              aria-label="View implemented research gaps, novelties, and Phase 9 benchmarks"
              title="Research Gaps & Novelties (Temporary)"
            >
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path
                  d="M7.5 3h5M8.5 3v4.4l-3.8 6.9A1.5 1.5 0 0 0 6 16.5h8a1.5 1.5 0 0 0 1.3-2.2l-3.8-6.9V3"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="M6.8 12.2h6.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </Link>
          </div>
          <div className="landing-palette__dots" role="group" aria-label="Theme">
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
        </header>

        <section className="landing-min__stage" aria-label="Enter SCMTS">
          <div className="landing-min__heading">
            <h1 className="landing-min__title">
              VIT <em>Transit</em>
            </h1>
            <span className="landing-min__rule" aria-hidden="true" />
          </div>

          <div className="landing-min__actions">
            <button
              type="button"
              className="landing-min__cta"
              onClick={() => handleGuestLogin('student')}
              disabled={busy}
            >
              <span className="landing-min__cta-left">
                <svg className="landing-min__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path
                    d="M10 2.5a5.25 5.25 0 0 0-5.25 5.25c0 3.94 5.25 9.75 5.25 9.75s5.25-5.81 5.25-9.75A5.25 5.25 0 0 0 10 2.5Z"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <circle cx="10" cy="7.75" r="1.8" fill="currentColor" />
                </svg>
                <span>{guestRole === 'student' ? 'Opening…' : 'Student Map'}</span>
              </span>
              <span className="landing-min__cta-arrow" aria-hidden="true">
                →
              </span>
            </button>

            <div className="landing-min__roles" role="group" aria-label="Other modes">
              <button
                type="button"
                className="landing-min__secondary"
                onClick={() => handleGuestLogin('driver')}
                disabled={busy}
              >
                <svg className="landing-min__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <rect x="3" y="4" width="14" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.7" />
                  <path d="M3 9.5h14M6.5 14v2M13.5 14v2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
                <span>{guestRole === 'driver' ? 'Opening…' : 'Driver'}</span>
              </button>
              <button
                type="button"
                className="landing-min__secondary"
                onClick={() => handleGuestLogin('admin')}
                disabled={busy}
              >
                <svg className="landing-min__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path
                    d="M10 2.5 16.5 6.2v7.6L10 17.5 3.5 13.8V6.2L10 2.5Z"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path d="M10 10v7.5M10 10 16.5 6.2M10 10 3.5 6.2" stroke="currentColor" strokeWidth="1.5" />
                </svg>
                <span>{guestRole === 'admin' ? 'Opening…' : 'Admin'}</span>
              </button>
            </div>

            {guestError && (
              <p className="login-error" role="alert">
                {guestError}
              </p>
            )}

            <button
              type="button"
              className="landing-min__signin-link"
              aria-expanded={staffOpen}
              onClick={() => {
                hapticTap('light')
                setStaffOpen((o) => !o)
              }}
            >
              <span>{staffOpen ? 'Close' : 'Sign in'}</span>
              <span aria-hidden="true">{staffOpen ? '×' : '↗'}</span>
            </button>

            {staffOpen && (
              <form className="landing-auth__form" onSubmit={handleSubmit}>
                <label htmlFor="login-email">
                  Email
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
                      placeholder="Password"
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
        </section>
      </div>
    </main>
  )
}
