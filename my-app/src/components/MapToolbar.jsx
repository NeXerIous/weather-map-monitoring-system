import SearchBox from './SearchBox.jsx'

export default function MapToolbar({
  mapReady,
  placesOpen,
  placesButtonRef,
  onTogglePlaces,
  searchOpen,
  onSearchOpenChange,
  onSelectPlace,
  locationOpen,
  locationButtonRef,
  onToggleLocation,
  accountOpen,
  accountButtonRef,
  onToggleAccount,
  signedIn,
  alertsOpen,
  alertsButtonRef,
  unreadAlerts,
  onToggleAlerts,
}) {
  return (
    <header className="topbar">
      <h1 className="brand">
        <a href={import.meta.env.BASE_URL} aria-label="Погодная карта, на главную">
          <img src={`${import.meta.env.BASE_URL}weather-mark.png`} width="34" height="34" alt="" />
          <span>Погодная карта</span>
        </a>
      </h1>
      <div className="map-search">
        <SearchBox disabled={!mapReady} open={searchOpen} onOpenChange={onSearchOpenChange} onSelect={onSelectPlace} />
      </div>
      <div className="map-actions">
        <button
          type="button"
          className="locate-button"
          disabled={!mapReady}
          aria-expanded={locationOpen}
          aria-controls="location-panel"
          aria-label="Моё местоположение"
          title="Моё местоположение"
          ref={locationButtonRef}
          onClick={onToggleLocation}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <circle cx="12" cy="12" r="7" />
            <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
            <path d="M12 2v3m0 14v3M2 12h3m14 0h3" strokeLinecap="round" />
          </svg>
        </button>
        <button
          type="button"
          className="toolbar-button"
          disabled={!mapReady}
          aria-expanded={placesOpen}
          aria-controls="saved-places"
          aria-label="Сохранённые города"
          title="Сохранённые города"
          ref={placesButtonRef}
          onClick={onTogglePlaces}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M6 4.5h12v15l-6-4-6 4z" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {signedIn && (
          <button
            type="button"
            className="toolbar-button alert-toolbar-button"
            aria-expanded={alertsOpen}
            aria-controls="alerts-panel"
            aria-label={unreadAlerts > 0 ? `Погодные алерты · непрочитанных: ${unreadAlerts}` : 'Погодные алерты'}
            title="Погодные алерты"
            ref={alertsButtonRef}
            onClick={onToggleAlerts}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
              <path d="M5 17h14c-2-2-2.5-3.5-2.5-7a4.5 4.5 0 0 0-9 0c0 3.5-.5 5-2.5 7zM10 20h4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {unreadAlerts > 0 && <span className="alert-unread-count" aria-hidden="true">{unreadAlerts}</span>}
          </button>
        )}
        <button
          type="button"
          className="toolbar-button"
          aria-expanded={accountOpen}
          aria-controls="account-panel"
          aria-label={signedIn ? 'Аккаунт' : 'Вход или регистрация'}
          title={signedIn ? 'Аккаунт' : 'Вход или регистрация'}
          ref={accountButtonRef}
          onClick={onToggleAccount}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <circle cx="12" cy="8" r="3.2" />
            <path d="M5.5 19.5c0-3.3 2.8-5.5 6.5-5.5s6.5 2.2 6.5 5.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </header>
  )
}
