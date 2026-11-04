export default function CityList({ cities, status, error, onSelect, onRemove, onReload }) {
  return (
    <aside className="city-panel" aria-label="Сохранённые города">
      <div className="city-panel-head">
        <h2>Сохранённые города</h2>
        <span className="city-panel-count">{cities.length}</span>
      </div>

      {status === 'loading' && <p className="city-panel-note">Загрузка…</p>}

      {status === 'error' && (
        <div className="city-panel-note is-error">
          <p>{error}</p>
          <button type="button" onClick={onReload}>Повторить</button>
        </div>
      )}

      {status === 'ready' && cities.length === 0 && (
        <p className="city-panel-note">Пока пусто. Сохраните город через поиск.</p>
      )}

      {cities.length > 0 && (
        <ul className="city-list">
          {cities.map((city) => (
            <li key={city.properties.id}>
              <button
                className="city-item"
                type="button"
                onClick={() => onSelect(city)}
                title={`Перейти к ${city.properties.name}`}
              >
                <span className="city-item-mark" aria-hidden="true">📍</span>
                <span className="city-item-copy">
                  <strong>{city.properties.name}</strong>
                  <small>
                    {[city.properties.admin1, city.properties.country].filter(Boolean).join(', ') || '—'}
                  </small>
                </span>
              </button>
              <button
                className="city-item-remove"
                type="button"
                aria-label={`Удалить ${city.properties.name}`}
                onClick={() => onRemove(city.properties.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
