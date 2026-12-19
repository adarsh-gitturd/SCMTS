import { NavLink } from 'react-router-dom'
import { useAuth } from '../auth/useAuth.js'
import ThemeDotPicker from '../mobile/ThemeDotPicker.jsx'

// Shared admin header + nav. NavLink sets aria-current="page" on the current link.
export default function AdminLayout({ title, children }) {
  const { user, logout } = useAuth()

  return (
    <main className="app admin">
      <header className="app-header app-header--admin app-header--safe-top">
        <div className="brand">
          <span className="brand__badge brand__badge--admin" aria-hidden="true">
            VIT
          </span>
          <div className="admin-header__titles">
            <h1>{title}</h1>
            <p className="admin-header__hello">{user?.name} · Admin Console</p>
          </div>
        </div>
        <div className="app-header__actions">
          <ThemeDotPicker />
          <button type="button" className="btn-driver-logout" onClick={logout}>
            Sign Out
          </button>
        </div>
      </header>
      <nav className="admin-nav" aria-label="Admin">
        <NavLink to="/admin/twin">Digital Twin</NavLink>
        <NavLink to="/admin/stops">Stops</NavLink>
        <NavLink to="/admin/routes">Routes</NavLink>
        <NavLink to="/admin/buses">Buses</NavLink>
        <NavLink to="/admin/fleet">Fleet</NavLink>
        <NavLink to="/admin/analytics">Analytics</NavLink>
        <NavLink to="/admin" end>
          Overview
        </NavLink>
      </nav>
      <div className="admin-body">{children}</div>
    </main>
  )
}
