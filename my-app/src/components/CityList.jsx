import { useRef, useState } from 'react'
import MapPanelHeader from './MapPanelHeader.jsx'

export default function CityList({ cities, status, error, onSelect, onRemove, onReload, onClose, onSignIn }) {
  const [removingId, setRemovingId] = useState(null)
  const [removalError, setRemovalError] = useState(null)
  const closeButton = useRef(null)

  async function removeCity(city, button) {
    if (removingId !== null) return

    const { id, name } = city.properties
    const restoreFocus = document.activeElement === button
    setRemovalError(null)
    setRemovingId(id)

    try {
      await onRemove(id)
      if (restoreFocus && (document.activeElement === button || document.activeElement === document.body)) {
        closeButton.current?.focus()
      }
    } catch (deleteError) {
      setRemovalError(`Не удалось удалить «${name}». ${deleteError.message}`)
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <>
      <MapPanelHeader
        title="Сохранённые города"
        closeLabel="Закрыть сохранённые города"
        closeButtonRef={closeButton}
        onClose={onClose}
      >
        <span className="city-panel-count">{cities.length}</span>
      </MapPanelHeader>

      {status === 'loading' && <p className="city-panel-note" role="status">Загружаем города…</p>}
      {status === 'guest' && (
        <div className="city-panel-note">
          <p>Войдите, чтобы сохранять города в своём аккаунте.</p>
          <button type="button" className="account-button" onClick={onSignIn}>Войти</button>
        </div>
      )}

      {status === 'error' && (
        <div className="city-panel-note is-error">
          <p>{error}</p>
          <button type="button" onClick={() => onReload()}>Повторить</button>
        </div>
      )}

      {removalError && <p className="city-panel-note is-error" role="alert">{removalError}</p>}

      {status === 'ready' && cities.length === 0 && (
        <p className="city-panel-note">Найди город и сохрани его в карточке прогноза.</p>
      )}

      {cities.length > 0 && (
        <ul className="city-list">
          {cities.map((city) => {
            const region = [city.properties.admin1, city.properties.country].filter(Boolean).join(', ')
            return (
              <li key={city.properties.id}>
                <button
                  className="city-item"
                  type="button"
                  onClick={() => onSelect(city)}
                  title={`Перейти к ${city.properties.name}`}
                >
                  <svg className="city-item-mark" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 1 1 14 0Z" />
                    <circle cx="12" cy="10" r="2" />
                  </svg>
                  <span className="city-item-copy">
                    <strong>{city.properties.name}</strong>
                    {region && <small>{region}</small>}
                    {city.properties.alertsEnabled && <small>Алерты включены</small>}
                  </span>
                </button>
                <button
                  className="city-item-remove"
                  type="button"
                  aria-label={removingId === city.properties.id ? `Удаляем ${city.properties.name}` : `Удалить ${city.properties.name}`}
                  disabled={removingId !== null}
                  onClick={(event) => removeCity(city, event.currentTarget)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
