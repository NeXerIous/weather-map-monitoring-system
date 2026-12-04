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
}) {
  return (
    <header className="topbar">
      <h1 className="brand">
        <img src={`${import.meta.env.BASE_URL}weather-mark.png`} width="34" height="34" alt="" />
        <span>Погодная карта</span>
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
      </div>
    </header>
  )
}
