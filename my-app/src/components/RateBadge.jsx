import { useEffect, useState } from 'react'
import { request } from '../api/client.js'

const WINDOW_LABELS = {
  minute: 'Минута',
  hour: 'Час',
  day: 'Сутки',
}
const PROVIDER_WINDOW_LABELS = { 60: 'минута', 3600: 'час', 86400: 'сутки' }
const numbers = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
const times = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
})

function formatUnits(value) {
  return Number.isFinite(value) ? numbers.format(value) : '—'
}

function formatTime(timestamp) {
  return Number.isFinite(timestamp) ? times.format(timestamp) : '—'
}

function ProviderObservation({ provider, checkedAt }) {
  if (!provider) return <p>Показаний от Open-Meteo пока нет.</p>

  const windowLabel = PROVIDER_WINDOW_LABELS[provider.windowSeconds]
  const expired = Number.isFinite(provider.resetAt) && provider.resetAt <= checkedAt

  return (
    <>
      {Number.isFinite(provider.observedAt) ? (
        <p>
          <strong>Последний ответ Open-Meteo{windowLabel && ` · ${windowLabel}`}</strong><br />
          Остаток {formatUnits(provider.remaining)} из {formatUnits(provider.limit)}<br />
          Получен {formatTime(provider.observedAt)} · {expired ? 'окно завершилось' : 'сброс'} {formatTime(provider.resetAt)}
        </p>
      ) : <p>Показаний об остатке от Open-Meteo пока нет.</p>}
      {provider.blockedUntil > checkedAt && (
        <p>Пауза поставщика до {formatTime(provider.blockedUntil)}</p>
      )}
    </>
  )
}

function QuotaDetails({ pollMs }) {
  const [snapshot, setSnapshot] = useState()

  useEffect(() => {
    const controller = new AbortController()
    let timer

    async function refresh() {
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
        const data = await request('/forecast/rate-limit', { signal, cache: 'no-store' })
        if (!controller.signal.aborted) setSnapshot(data)
      } catch {
        if (!controller.signal.aborted) setSnapshot(null)
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, pollMs)
      }
    }

    refresh()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [pollMs])

  if (!snapshot?.windows) {
    return (
      <div className="rate-badge-panel" role="status">
        {snapshot === undefined ? 'Читаем счётчик…' : 'Счётчик пока недоступен.'}
      </div>
    )
  }

  return (
    <div className="rate-badge-panel">
      <table>
        <caption>Расчёт по запросам проекта</caption>
        <thead>
          <tr>
            <th scope="col">Окно</th>
            <th scope="col">Расход / лимит</th>
            <th scope="col">Остаток</th>
            <th scope="col">Сброс</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(WINDOW_LABELS).map(([key, title]) => {
            const window = snapshot.windows[key]
            return (
              <tr key={key}>
                <th scope="row">{title}</th>
                <td>{formatUnits(window?.used)} / {formatUnits(window?.limit)}</td>
                <td>{formatUnits(window?.remaining)}</td>
                <td>{formatTime(window?.resetsAt)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p>Проверено {formatTime(snapshot.checkedAt)} по местному времени.</p>
      {Number.isFinite(snapshot.worldWarmupCost) && (
        <p>Полный прогрев мира - около {formatUnits(snapshot.worldWarmupCost)} ед. несколькими запросами.</p>
      )}
      <ProviderObservation provider={snapshot.provider} checkedAt={snapshot.checkedAt} />
    </div>
  )
}

export default function RateBadge({ pollMs = 10_000 }) {
  const [open, setOpen] = useState(false)

  if (!import.meta.env.DEV) return null

  return (
    <details className="rate-badge" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Квота Open-Meteo</summary>
      {open && <QuotaDetails pollMs={pollMs} />}
    </details>
  )
}
