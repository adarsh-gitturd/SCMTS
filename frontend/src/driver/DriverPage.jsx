import { Navigate } from 'react-router-dom'
import { homePathFor } from '../auth/homePath.js'
import { useAuth } from '../auth/useAuth.js'
import ThemeDotPicker from '../mobile/ThemeDotPicker.jsx'
import DriverRoute from './DriverRoute.jsx'

export default function DriverPage() {
  const { user, logout } = useAuth()

  // Drivers only; anyone else goes to their own home. Checked before DriverRoute
  // mounts, so non-drivers never call /driver/route.
  if (user?.role !== 'driver') return <Navigate to={homePathFor(user?.role)} replace />

  return (
    <main className="app driver-page">
      <header className="app-header app-header--driver app-header--safe-top">
        <div className="brand">
          <span className="brand__badge brand__badge--driver" aria-hidden="true">
            DRV
          </span>
          <div className="brand__text">
            <h1>Driver Cockpit</h1>
            <span className="brand__sub">{user.name} · VIT Shuttle</span>
          </div>
        </div>
        <div className="app-header__actions">
          <ThemeDotPicker />
          <button type="button" className="btn-driver-logout" onClick={logout}>
            Sign Out
          </button>
        </div>
      </header>
      <DriverRoute />
    </main>
  )
}
