import { useSyncExternalStore } from 'react'
import { Bell, Bookmark } from 'lucide-react'
import { useForecastSwipe } from '../hooks/useForecastSwipe.js'
import { describeWeatherCode, windDirectionLabel } from '../lib/wmo.js'
import { formatForecastTime } from '../lib/forecastTime.js'
import './WeatherPopup.css'

const weatherAssets = `${import.meta.env.BASE_URL}weather`
const measurement = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
const timeOfDay = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' })
const compactForecastQuery = '(max-width: 720px), (max-width: 960px) and (max-height: 500px) and (pointer: coarse)'

function subscribeToLayout(onChange) {
  const media = window.matchMedia?.(compactForecastQuery)
  media?.addEventListener('change', onChange)
  return () => media?.removeEventListener('change', onChange)
}

function isCompactForecast() {
  return window.matchMedia?.(compactForecastQuery).matches ?? false
}

function formatMeasurement(value, unit) {
  return Number.isFinite(value) ? `${measurement.format(value)}${unit}` : '—'
}

function formatTemperature(value) {
  return Number.isFinite(value) ? formatMeasurement(Math.round(value), '°') : '—'
}

function formatUpdatedTime(value) {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp) ? timeOfDay.format(timestamp) : null
}

function WeatherIcon({ name, animated = false, size, alt = '' }) {
  if (!name) return null

  const stillImage = `${weatherAssets}/static/${name}.svg`
  const movingImage = `${weatherAssets}/animated/${name}.svg`
  const image = <img src={stillImage} width={size} height={size} alt={alt} decoding="async" />

  return animated ? (
    <picture className="weather-popup-icon">
      <source media="(prefers-reduced-motion: no-preference)" srcSet={movingImage} />
      {image}
    </picture>
  ) : image
}

function HourlyForecast({ hours, compact }) {
  if (!hours?.length) return null
  const visibleHours = compact ? hours.slice(0, 6) : hours

  return (
    <section className="weather-popup-next" aria-label="Почасовой прогноз">
      <h4>По часам</h4>
      <ol className="weather-popup-hourly">
        {visibleHours.map((hour) => {
          const condition = describeWeatherCode(hour.weatherCode, hour.isDay)

          return (
            <li className="hour-chip" key={hour.time}>
              <time className="hour-chip-time" dateTime={hour.time}>{hour.time.slice(11, 16)}</time>
              <div className="hour-chip-icon" title={condition.label}>
                <WeatherIcon name={condition.icon} size={32} alt={condition.label} />
              </div>
              <strong className="hour-chip-temp">{formatTemperature(hour.temperature)}</strong>
              <span className="hour-chip-pop">{formatMeasurement(hour.precipitationProbability, '%')}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function CurrentWeather({ weather }) {
  const condition = describeWeatherCode(weather.weatherCode, weather.isDay)
  const windDirection = windDirectionLabel(weather.windDirection)
  const updatedTime = formatUpdatedTime(weather.fetchedAt)
  const windSpeed = formatMeasurement(weather.windSpeed, ' км/ч')
  const measurements = [
    ['Влажность', formatMeasurement(weather.humidity, '%')],
    ['Облачность', formatMeasurement(weather.cloudCover, '%')],
    ['Осадки', formatMeasurement(weather.precipitation, ' мм')],
    ['Давление', formatMeasurement(weather.pressure, ' гПа')],
    ['Ветер', windDirection && Number.isFinite(weather.windSpeed) ? `${windSpeed} · ${windDirection}` : windSpeed],
    ['Порывы', formatMeasurement(weather.windGusts, ' км/ч')],
  ]

  return (
    <section className="weather-popup-current" aria-label="Текущая погода">
      <div className="weather-popup-label">
        <h4>Сейчас</h4>
        <span>Open-Meteo{updatedTime && ` · ${updatedTime}`}</span>
      </div>
      <div className="weather-popup-main">
        <div>
          <strong className="weather-popup-temp">{formatTemperature(weather.temperature)}</strong>
          <p className="weather-popup-desc">
            {condition.label}
            {Number.isFinite(weather.feelsLike) && <small>Ощущается как {formatTemperature(weather.feelsLike)}</small>}
          </p>
        </div>
        <WeatherIcon name={condition.icon} size={80} animated />
      </div>
      <dl className="weather-popup-stats">
        {measurements.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function LocationBreadcrumbs({ name, countryName, locationScope, onNavigate }) {
  const locations = [{ label: 'Мир', scope: 'world', title: 'Показать весь мир' }]
  if (countryName) {
    locations.push({ label: countryName, scope: 'country', title: 'Показать страну на карте' })
  }
  locations.push({ label: name, scope: 'place', title: 'Показать место на карте' })

  return (
    <nav className="weather-popup-location" aria-label="Масштаб карты по месту">
      <ol>
        {locations.map(({ label, scope, title }) => {
          const current = scope === locationScope
          const button = (
            <button
              type="button"
              data-location-scope={scope}
              title={title}
              aria-current={current ? 'location' : undefined}
              onClick={() => onNavigate(scope)}
            >
              {label}
            </button>
          )
          return <li key={scope}>{scope === 'place' ? <h3>{button}</h3> : button}</li>
        })}
      </ol>
    </nav>
  )
}

export default function WeatherPopup({
  feature,
  countryName,
  locationScope = 'place',
  weather,
  loading,
  error,
  mapReading,
  mapReadingPending,
  mapReadingError,
  saving,
  saveError,
  alertsPending,
  onClose,
  onNavigate,
  onRetry,
  onRemove,
  onSave,
  onSignIn,
  onToggleAlerts,
}) {
  const compact = useSyncExternalStore(subscribeToLayout, isCompactForecast)
  const swipe = useForecastSwipe(onClose, compact)
  const { name, admin1, country } = feature.properties
  const [longitude, latitude] = feature.geometry.coordinates
  const region = [admin1, onNavigate && countryName ? null : country]
    .filter((label) => label && label !== name)
    .join(', ')
  const showForecast = locationScope === 'place'
  const onBookmark = onRemove ?? onSave ?? onSignIn
  const alertsEnabled = Boolean(feature.properties.alertsEnabled)
  const actionsPending = saving || alertsPending
  let bookmarkLabel = 'Войти, чтобы сохранить город'
  if (onRemove) bookmarkLabel = saving ? 'Удаляем…' : 'Удалить из сохранённых'
  else if (onSave) bookmarkLabel = saving ? 'Сохраняем…' : 'Сохранить город'
  const alertTooltip = alertsEnabled ? 'Выключить алерты для города' : 'Включить алерты для города'

  return (
    <article className="weather-popup" {...(compact ? swipe : {})}>
      <header className="weather-popup-head">
        {onNavigate ? (
          <LocationBreadcrumbs
            name={name}
            countryName={countryName}
            locationScope={locationScope}
            onNavigate={onNavigate}
          />
        ) : <h3>{name}</h3>}
        <button className="weather-popup-close" type="button" aria-label="Закрыть прогноз" onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      {showForecast && (
        <>
          <div className="weather-popup-meta">
            <div>
              {region && <p className="weather-popup-region">{region}</p>}
              <span className="weather-popup-coords">{latitude.toFixed(3)}°, {longitude.toFixed(3)}°</span>
            </div>
            {(onBookmark || onToggleAlerts) && (
              <div className="weather-popup-actions" role="group" aria-label="Действия с городом">
                {onBookmark && (
                  <button
                    className={onRemove ? 'weather-popup-action is-saved' : 'weather-popup-action'}
                    type="button"
                    aria-label={bookmarkLabel}
                    data-tooltip={bookmarkLabel}
                    disabled={actionsPending}
                    onClick={onBookmark}
                  >
                    <Bookmark size={18} fill={onRemove ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                )}
                {onToggleAlerts && (
                  <button
                    className="weather-popup-action"
                    type="button"
                    aria-label="Алерты для этого города"
                    aria-pressed={alertsEnabled}
                    data-tooltip={alertsPending ? 'Сохраняем настройки алертов…' : alertTooltip}
                    disabled={actionsPending}
                    onClick={() => onToggleAlerts(!alertsEnabled)}
                  >
                    <Bell size={18} fill={alertsEnabled ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>
          {saveError && <p className="weather-popup-note is-error" role="alert">{saveError}</p>}

          <div className="weather-popup-data">
            {mapReading && (
              <section className="weather-popup-reading" aria-label="Температура на карте">
                <div>
                  <h4>На карте</h4>
                  <strong>{formatMeasurement(mapReading.temperature, ' °C')}</strong>
                </div>
                <div className="weather-popup-reading-time">
                  <span>{mapReading.model}</span>
                  <time dateTime={mapReading.validTime}>{formatForecastTime(mapReading.validTime)}</time>
                </div>
              </section>
            )}
            {mapReadingPending && <p className="weather-popup-note" role="status">Загружаем данные слоя…</p>}
            {mapReadingError && <p className="weather-popup-note is-error" role="status">{mapReadingError}</p>}
            {loading && <p className="weather-popup-note" role="status">Загружаем прогноз…</p>}
            {error && (
              <div className="weather-popup-retry">
                <p className="weather-popup-note is-error" role="status">{error}</p>
                <button type="button" onClick={onRetry}>Повторить загрузку прогноза</button>
              </div>
            )}

            {weather && (
              <>
                <CurrentWeather weather={weather} />
                <HourlyForecast hours={weather.hourly} compact={compact} />
              </>
            )}
          </div>

          {weather && !compact && (
            <a
              className="weather-popup-credit"
              href="https://www.amcharts.com/free-animated-svg-weather-icons/"
              target="_blank"
              rel="noreferrer"
            >
              Иконки amCharts
            </a>
          )}
        </>
      )}
    </article>
  )
}
