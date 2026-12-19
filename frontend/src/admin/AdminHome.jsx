import { Link } from 'react-router-dom'
import AdminLayout from './AdminLayout.jsx'

const MODULES = [
  {
    to: '/admin/twin',
    num: '01',
    title: 'Digital Twin',
    text: '3D campus twin, What-If simulator, AI Trust Gate & demand hotspots',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M10 2.5 16.5 6.2v7.6L10 17.5 3.5 13.8V6.2L10 2.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M10 10v7.5M10 10 16.5 6.2M10 10 3.5 6.2" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    ),
  },
  {
    to: '/admin/fleet',
    num: '02',
    title: 'Live Fleet',
    text: 'Monitor every shuttle’s status, GPS position, driver & freshness',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="6.5" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="10" cy="10" r="2.2" fill="currentColor" />
        <path d="M10 3.5V6M10 14v2.5M3.5 10H6M14 10h2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/admin/analytics',
    num: '03',
    title: 'Analytics',
    text: 'Trip volume, ratings, delays per corridor & hourly demand heatmap',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M4 15.5h12M6 12.5V9M10 12.5V5.5M14 12.5V7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/admin/routes',
    num: '04',
    title: 'Routes',
    text: 'Configure campus shuttle corridors and ordered stop sequences',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="5" cy="5.5" r="2" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="15" cy="14.5" r="2" stroke="currentColor" strokeWidth="1.6" />
        <path d="M7 5.5h3.5a2.5 2.5 0 0 1 0 5h-1a2.5 2.5 0 0 0 0 5H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: '/admin/stops',
    num: '05',
    title: 'Stops',
    text: 'Manage campus boarding points and GPS coordinates',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M10 2.5a5.25 5.25 0 0 0-5.25 5.25c0 3.94 5.25 9.75 5.25 9.75s5.25-5.81 5.25-9.75A5.25 5.25 0 0 0 10 2.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <circle cx="10" cy="7.75" r="1.7" fill="currentColor" />
      </svg>
    ),
  },
  {
    to: '/admin/buses',
    num: '06',
    title: 'Buses',
    text: 'Register shuttles and assign routes and drivers',
    icon: (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="3" y="4" width="14" height="10" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
        <path d="M3 9.5h14M6.5 14v2M13.5 14v2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    ),
  },
]

export default function AdminHome() {
  return (
    <AdminLayout title="Overview">
      <div className="admin-home-wrap">
        <ul className="admin-home">
          {MODULES.map((m) => (
            <li key={m.to}>
              <Link to={m.to} className="admin-home__link">
                <div className="admin-home__top">
                  <span className="admin-home__icon">{m.icon}</span>
                  <span className="admin-home__num">{m.num}</span>
                </div>
                <span className="admin-home__title">{m.title}</span>
                <span className="admin-home__text">{m.text}</span>
                <span className="admin-home__go" aria-hidden="true">
                  Open →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </AdminLayout>
  )
}
