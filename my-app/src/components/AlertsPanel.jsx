import { useState } from 'react'
import { alertDetails, alertTitle } from '../lib/alertFormat.js'
import MapPanelHeader from './MapPanelHeader.jsx'

export default function AlertsPanel({ inbox, onClose, onShowCity, canShowCity }) {
  const [actionError, setActionError] = useState(null)

  async function changeSound() {
    setActionError(null)
    try {
      await inbox.toggleSound()
    } catch (error) {
      setActionError(error.message)
    }
  }

  const empty = !inbox.loading && !inbox.error && inbox.alerts.length === 0

  return (
    <>
      <MapPanelHeader title="Погодные алерты" closeLabel="Закрыть алерты" onClose={onClose}>
        <button
          type="button"
          className="panel-close alert-sound-toggle"
          aria-label="Звук новых алертов"
          aria-pressed={inbox.soundEnabled}
          title={inbox.soundEnabled ? 'Выключить звук' : 'Включить звук'}
          onClick={changeSound}
          disabled={inbox.soundPending}
        >
          <svg
            key={inbox.soundEnabled ? 'on' : 'off'}
            className="alert-sound-bell"
            viewBox="0 0 448 512"
            aria-hidden="true"
          >
            {inbox.soundEnabled
              ? <path d="M224 0c-17.7 0-32 14.3-32 32V51.2C119 66 64 130.6 64 208v18.8c0 47-17.3 92.4-48.5 127.6l-7.4 8.3c-8.4 9.4-10.4 22.9-5.3 34.4S19.4 416 32 416H416c12.6 0 24-7.4 29.2-18.9s3.1-25-5.3-34.4l-7.4-8.3C401.3 319.2 384 273.9 384 226.8V208c0-77.4-55-142-128-156.8V32c0-17.7-14.3-32-32-32zm45.3 493.3c12-12 18.7-28.3 18.7-45.3H224 160c0 17 6.7 33.3 18.7 45.3s28.3 18.7 45.3 18.7s33.3-6.7 45.3-18.7z" />
              : <path d="M224 0c-17.7 0-32 14.3-32 32V49.9C119.5 61.4 64 124.2 64 200v33.4c0 45.4-15.5 89.5-43.8 124.9L5.3 377c-5.8 7.2-6.9 17.1-2.9 25.4S14.8 416 24 416H424c9.2 0 17.6-5.3 21.6-13.6s2.9-18.2-2.9-25.4l-14.9-18.6C399.5 322.9 384 278.8 384 233.4V200c0-75.8-55.5-138.6-128-150.1V32c0-17.7-14.3-32-32-32zm0 96h8c57.4 0 104 46.6 104 104v33.4c0 47.9 13.9 94.6 39.7 134.6H72.3C98.1 328 112 281.3 112 233.4V200c0-57.4 46.6-104 104-104h8zm64 352H224 160c0 17 6.7 33.3 18.7 45.3s28.3 18.7 45.3 18.7s33.3-6.7 45.3-18.7s18.7-28.3 18.7-45.3z" />}
          </svg>
        </button>
        {inbox.unread > 0 && <span className="city-panel-count alert-panel-count">Новых: {inbox.unread}</span>}
      </MapPanelHeader>
      {(inbox.loading || inbox.error || actionError || empty) && (
        <div className="account-content">
          {inbox.loading && <p role="status">Загружаем алерты…</p>}
          {inbox.error && (
            <div className="alert-load-error">
              <p role="alert">{inbox.error}</p>
              <button type="button" className="account-button" onClick={inbox.reload}>Повторить</button>
            </div>
          )}
          {actionError && <p className="city-panel-note is-error" role="alert">{actionError}</p>}
          {empty && (
            <p>Включите алерты в карточке сохранённого города. Здесь появятся уведомления о ливнях и порывах ветра.</p>
          )}
        </div>
      )}
      {inbox.alerts.length > 0 && (
        <ul className="alert-list">
          {inbox.alerts.map((alert) => (
            <li key={alert.id} className={alert.readAt ? '' : 'alert-unread'}>
              <strong className="alert-entry-title">
                {canShowCity?.(alert)
                  ? <button type="button" className="alert-city-link" onClick={() => onShowCity(alert)}>{alert.cityName}</button>
                  : alert.cityName}
                {' · '}{alertTitle(alert)}
                {alert.source === 'demo' && <span className="alert-demo">Демо</span>}
              </strong>
              <p>{alertDetails(alert)}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
