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
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [serverOpen, setServerOpen] = useState(false)
  const [serverInput, setServerInput] = useState(() => getCustomServerUrl())
  const [serverSaved, setServerSaved] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (loading) return
    hapticTap('medium')
    setError('')
    setLoading(true)
    try {
      await login(email.trim(), password)
      // Success: RedirectIfAuthed sends the user on.
    } catch (err) {
      setError(loginErrorMessage(err))
      setLoading(false)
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
      <div className="login-shell">
        <div className="login-hero">
          <span className="login-hero__badge">VIT VELLORE</span>
          <h1>SCMTS Transit</h1>
          <p>Live 3D shuttle tracking, AI arrival forecasts &amp; driver telemetry</p>
        </div>

        <form className="login-card" onSubmit={handleSubmit}>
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
              disabled={loading}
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
                disabled={loading}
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

          <button type="submit" className="login-submit" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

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
