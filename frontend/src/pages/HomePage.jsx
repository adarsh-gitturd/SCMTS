import { Link, Navigate } from 'react-router-dom'
import { homePathFor } from '../auth/homePath.js'
import { useAuth } from '../auth/useAuth.js'
import LiveMap from '../map/LiveMap.jsx'
import MobileTabBar from '../mobile/MobileTabBar.jsx'

export default function HomePage() {
  const { user, logout } = useAuth()

  // Roles with their own home (driver) go there before LiveMap mounts (no WebSocket).
  const home = homePathFor(user?.role)
  if (home !== '/') return <Navigate to={home} replace />

  return (
    <main className="app app--student app--with-tabs">
      <header className="app-header app-header--student app-header--desktop-only">
        <div className="brand">
          <span className="brand__badge" aria-hidden="true">
            VIT
          </span>
          <div className="brand__text">
            <h1>SCMTS Live Transit</h1>
            <span className="brand__sub">VIT Vellore Campus · {user.name}</span>
          </div>
        </div>
        <div className="app-header__actions">
          {user.role === 'student' && (
            <Link to="/history" className="nav-pill">
              Trip history
            </Link>
          )}
          <button type="button" className="btn-ghost" onClick={logout}>
            Logout
          </button>
        </div>
      </header>
      <LiveMap />
      {user.role === 'student' && <MobileTabBar userName={user.name} onLogout={logout} />}
    </main>
  )
}
