import { describeWeatherCode, windDirectionLabel } from '../lib/wmo.js'

function formatTime(isoString) {
  return new Date(isoString).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

function formatPlace(feature) {
  const { name, admin1, country } = feature.properties
  const extra = [admin1, country].filter(Boolean).join(', ')

  return extra ? `${name} · ${extra}` : name
}

export default function WeatherPopup({ feature, weather, loading, error, onRemove }) {
  const condition = weather ? describeWeatherCode(weather.weatherCode, weather.isDay) : null
  const windDirection = weather ? windDirectionLabel(weather.windDirection) : null

  return (
    <article className="weather-popup">
      <header className="weather-popup-head">
        <h3>{formatPlace(feature)}</h3>
        <span className="weather-popup-coords">
          {feature.geometry.coordinates[1].toFixed(3)}°, {feature.geometry.coordinates[0].toFixed(3)}°
        </span>
      </header>

      {loading && <p className="weather-popup-note">Загружаем погоду…</p>}

      {error && <p className="weather-popup-note is-error">{error}</p>}

      {weather && (
        <>
          <div className="weather-popup-main">
            <span className="weather-popup-icon" aria-hidden="true">{condition.icon}</span>
            <span className="weather-popup-temp">{Math.round(weather.temperature)}°</span>
            <span className="weather-popup-desc">
              {condition.label}
              <small>Ощущается как {Math.round(weather.feelsLike)}°</small>
              <small>
                {weather.cached ? `из кэша · ${formatTime(weather.fetchedAt)}` : `обновлено ${formatTime(weather.fetchedAt)}`}
              </small>
            </span>
          </div>
          <dl className="weather-popup-stats">
            <div><dt>Влажность</dt><dd>{weather.humidity}%</dd></div>
            <div><dt>Облачность</dt><dd>{weather.cloudCover}%</dd></div>
            <div><dt>Осадки</dt><dd>{weather.precipitation} мм</dd></div>
            <div><dt>Давление</dt><dd>{weather.pressure} гПа</dd></div>
            <div>
              <dt>Ветер</dt>
              <dd>{weather.windSpeed} {windDirection && <small>{windDirection}</small>}</dd>
            </div>
            <div><dt>Порывы</dt><dd>{weather.windGusts} км/ч</dd></div>
          </dl>
        </>
      )}

      {onRemove && (
        <button className="weather-popup-remove" type="button" onClick={onRemove}>
          Удалить из сохранённых
        </button>
      )}
    </article>
  )
}
