import { NavLink } from 'react-router-dom'
import { hapticTap } from './nativeBridge.js'

// Fixed bottom navigation bar for Student mobile viewports (< 768px).
// Padded by env(safe-area-inset-bottom) for iPhone home indicator & Android gesture bar.
export default function MobileTabBar({ userName, onLogout }) {
  return (
    <nav className="mobile-tabs" aria-label="Student navigation">
      <NavLink
        to="/"
        end
        className={({ isActive }) => `mobile-tabs__item${isActive ? ' mobile-tabs__item--active' : ''}`}
        onClick={() => hapticTap('light')}
      >
        <svg className="mobile-tabs__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l5.447 2.724A1 1 0 0021 18.882V8.118a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
        </svg>
        <span>Campus Map</span>
      </NavLink>

      <NavLink
        to="/history"
        className={({ isActive }) => `mobile-tabs__item${isActive ? ' mobile-tabs__item--active' : ''}`}
        onClick={() => hapticTap('light')}
      >
        <svg className="mobile-tabs__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <span>My Trips</span>
      </NavLink>

      <button
        type="button"
        className="mobile-tabs__item mobile-tabs__item--button"
        aria-label={`Sign out ${userName || ''}`.trim()}
        onClick={() => {
          hapticTap('medium')
          onLogout()
        }}
      >
        <svg className="mobile-tabs__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2h5a2 2 0 012 2v1" />
        </svg>
        <span>Sign Out</span>
      </button>
    </nav>
  )
}
