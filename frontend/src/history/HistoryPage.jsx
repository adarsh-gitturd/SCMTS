import { Link, Navigate } from 'react-router-dom'
import { homePathFor } from '../auth/homePath.js'
import { useAuth } from '../auth/useAuth.js'
import MobileTabBar from '../mobile/MobileTabBar.jsx'
import TripCard from './TripCard.jsx'
import { useTripHistory } from './useTripHistory.js'

export default function HistoryPage() {
  const { user, logout } = useAuth()
  const { state, submitRating, retry } = useTripHistory()

  // Students only; anyone else goes straight to their own home (one hop, no loop).
  if (user?.role !== 'student') return <Navigate to={homePathFor(user?.role)} replace />

  const { phase, error, trips, routesById, stopsById, atLimit } = state

  return (
    <main className="app app--student app--with-tabs">
      <header className="app-header app-header--student app-header--safe-top">
        <div className="brand">
          <span className="brand__badge" aria-hidden="true">
            VIT
          </span>
          <div className="brand__text">
            <h1>My Shuttle Trips</h1>
            <span className="brand__sub">{user.name} · Ride log &amp; ratings</span>
          </div>
        </div>
        <div className="app-header__actions app-header__actions--desktop-only">
          <Link to="/" className="nav-pill">
            Back to map
          </Link>
          <button type="button" className="btn-ghost" onClick={logout}>
            Logout
          </button>
        </div>
      </header>

      <section className="history history--mobile-padded">
        {phase === 'loading' && <p className="history-empty">Loading your trips…</p>}

        {phase === 'error' && (
          <div className="history-error">
            <p className="error" aria-live="polite">
              {error}
            </p>
            <button type="button" onClick={retry}>
              Retry
            </button>
          </div>
        )}

        {phase === 'ready' && trips.length === 0 && (
          <div className="history-empty-card">
            <p className="history-empty">No trips yet.</p>
            <p className="history-note">Request a shuttle from the Campus Map tab to see your ride history and rate trips.</p>
            <Link to="/" className="btn-inline-primary">
              Open Campus Map
            </Link>
          </div>
        )}

        {phase === 'ready' && trips.length > 0 && (
          <>
            {atLimit && <p className="history-note">Showing your latest 50 trips</p>}
            <ol className="trip-list">
              {trips.map((trip) => (
                <TripCard
                  key={trip.id}
                  trip={trip}
                  routesById={routesById}
                  stopsById={stopsById}
                  onRate={submitRating}
                />
              ))}
            </ol>
          </>
        )}
      </section>

      <MobileTabBar userName={user.name} onLogout={logout} />
    </main>
  )
}
