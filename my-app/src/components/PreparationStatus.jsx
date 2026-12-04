import { useForecastMetadata } from '../hooks/useForecastMetadata.js'
import { formatForecastTime } from '../lib/forecastTime.js'

const LABELS = {
  missing: 'Нет кадров',
  running: 'Загрузка кадров',
  ready: 'Готово',
  stale: 'Архив',
  paused: 'Пауза по лимиту',
  failed: 'Ошибка загрузки',
  interrupted: 'Прервано',
}

const FORECAST_SOURCES = [
  { key: 'world', title: 'Весь мир' },
  { key: 'icon-eu', title: 'Европа · ICON-EU' },
]

export default function PreparationStatus() {
  const { ready, data } = useForecastMetadata('/forecast/preparation', 15_000)

  return (
    <details className="preparation-status">
      <summary>Подготовка кадров</summary>
      {!data && <p>{ready ? 'Статус недоступен' : 'Загружаем статус…'}</p>}
      {data && (
        <dl>
          {FORECAST_SOURCES.map(({ key, title }) => {
            const forecast = data[key]
            return (
              <div key={key}>
                <dt>{title}</dt>
                <dd>
                  {LABELS[forecast?.status] ?? 'Статус недоступен'}
                  {forecast?.validUntil && (
                    <small>
                      {forecast.dataStatus === 'stale' ? 'Архив до' : 'Кадры до'} {formatForecastTime(forecast.validUntil)}
                    </small>
                  )}
                </dd>
              </div>
            )
          })}
        </dl>
      )}
    </details>
  )
}
