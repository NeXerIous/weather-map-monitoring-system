import { forecastTimestamp, formatForecastTime } from '../lib/forecastTime.js'

const clock = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' })

function formatTick(value) {
  const timestamp = forecastTimestamp(value)
  return Number.isFinite(timestamp) ? clock.format(timestamp) : ''
}

export default function TimeSlider({ times, index, source, archived, onChange, currentWeather }) {
  if (!times.length) {
    return currentWeather ? <p className="time-slider-current">Текущая погода · Open-Meteo</p> : null
  }

  const label = formatForecastTime(times[index])
  const last = times.length - 1
  const middle = Math.floor(last / 2)

  return (
    <div className="time-slider" role="group" aria-label="Время прогноза">
      <span className="time-slider-label">
        <strong>{label}</strong>
        <small>{archived && <span className="time-slider-archive">Архив · </span>}{source}</small>
      </span>
      {last > 0 && (
        <div className="time-slider-controls">
          <button type="button" disabled={index === 0} onClick={() => onChange(index - 1)} aria-label="Предыдущий кадр">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>
          </button>
          <div className="time-slider-track">
            <input
              className="time-slider-range"
              type="range"
              min={0}
              max={last}
              value={index}
              onChange={(event) => onChange(Number(event.target.value))}
              aria-label="Срок прогноза"
              aria-valuetext={label}
            />
            <div className="time-slider-ticks" aria-hidden="true">
              <span>{formatTick(times[0])}</span>
              {middle > 0 && <span>{formatTick(times[middle])}</span>}
              <span>{formatTick(times[last])}</span>
            </div>
          </div>
          <button type="button" disabled={index === last} onClick={() => onChange(index + 1)} aria-label="Следующий кадр">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
          </button>
        </div>
      )}
    </div>
  )
}
