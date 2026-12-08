import { useState } from 'react'
import { hapticTap } from '../mobile/nativeBridge.js'
import DriverControls from './DriverControls.jsx'
import { driverRouteErrorMessage, driverRouteView } from './driverLogic.js'
import DriverRouteMap from './DriverRouteMap.jsx'
import PassengerLog from './PassengerLog.jsx'
import { useDriverRoute } from './useDriverRoute.js'

// Messages for 200 responses without a usable route. Error messages come from driverRouteErrorMessage.
const EMPTY_MESSAGES = {
  'no-route': 'Your bus has no route assigned yet. Ask an admin.',
  'no-stops': 'This route has no stops yet.',
}

function BusBanner({ data, routeName }) {
  return (
    <div className="driver-banner">
      <div className="driver-banner__top">
        <span className="driver-banner__plate">{data.plate}</span>
        <span className="driver-banner__id">Shuttle #{data.bus_id}</span>
      </div>
      {routeName && <p className="driver-banner__route">{routeName}</p>}
    </div>
  )
}

export default function DriverRoute() {
  const { state, retry } = useDriverRoute()
  const [tab, setTab] = useState('cockpit') // 'cockpit' | 'route'
  const view = driverRouteView(state)
  const data = state.data

  if (view === 'none') return null // 401: logout flow takes over

  if (view === 'loading') {
    return (
      <section className="driver">
        <p className="driver-loading">Loading your assigned shuttle &amp; route…</p>
      </section>
    )
  }

  if (view === 'route') {
    const { route } = data
    return (
      <section className="driver">
        <BusBanner data={data} routeName={route.name} />

        <div className="driver-tabs" role="tablist" aria-label="Driver console sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cockpit'}
            className={`driver-tab${tab === 'cockpit' ? ' driver-tab--active' : ''}`}
            onClick={() => {
              hapticTap('light')
              setTab('cockpit')
            }}
          >
            GPS &amp; Load
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'route'}
            className={`driver-tab${tab === 'route' ? ' driver-tab--active' : ''}`}
            onClick={() => {
              hapticTap('light')
              setTab('route')
            }}
          >
            Stops &amp; Map ({route.stops.length})
          </button>
        </div>

        {/* Keep DriverControls and PassengerLog mounted via hidden attribute so switching tabs
            NEVER unmounts useDriverShift() or interrupts active GPS broadcasting! */}
        <div className="driver-pane" hidden={tab !== 'cockpit'}>
          <DriverControls />
          <PassengerLog stops={route.stops} />
        </div>

        {tab === 'route' && (
          <div className="driver-pane">
            <DriverRouteMap route={route} />
            <h2 className="driver-section-title">Ordered stops · {route.name}</h2>
            <ol className="driver-stops">
              {route.stops.map((s) => (
                <li key={`${s.order}-${s.stop_id}`} className="driver-stop">
                  <span className="driver-stop__order">{s.order}</span>
                  <span className="driver-stop__name">{s.name}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>
    )
  }

  const isEmpty = view === 'no-route' || view === 'no-stops'
  const message = isEmpty ? EMPTY_MESSAGES[view] : driverRouteErrorMessage(state.status)

  return (
    <section className="driver">
      {isEmpty && <BusBanner data={data} routeName={view === 'no-stops' ? data.route.name : null} />}
      <p className={isEmpty ? 'driver-message' : 'driver-message error'} aria-live="polite">
        {message}
      </p>
      <button type="button" className="driver-retry" onClick={retry}>
        Retry
      </button>
    </section>
  )
}
