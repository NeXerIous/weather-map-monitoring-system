import { useEffect, useState } from 'react'
import { API_BASE_URL } from '../api/client.js'

// Счётчик лимитов Open-Meteo (только dev): опрашивает наш сервер,
// который отдаёт заголовки x-ratelimit-* последнего апстрим-вызова
export default function RateBadge({ pollMs = 10000 }) {
  const [stats, setStats] = useState(null)

  useEffect(() => {
    if (!import.meta.env.DEV) return

    const load = () => {
      fetch(`${API_BASE_URL}/forecast/rate-limit`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) {
            setStats(null)
            return
          }

          const exhausted = data.remaining !== null && data.remaining < 25
          const recentlyThrottled = data.cooldownUntil > Date.now() - 15000

          setStats({
            ...data,
            state: exhausted || data.inCooldown ? 'bad' : recentlyThrottled ? 'warn' : 'ok',
          })
        })
        .catch(() => setStats(null))
    }

    load()
    const timer = setInterval(load, pollMs)

    return () => clearInterval(timer)
  }, [pollMs])

  if (!import.meta.env.DEV || !stats) return null

  const resetIn = stats.secondsToReset !== null ? ` · сброс ${stats.secondsToReset}с` : ''

  return (
    <div className={`rate-badge is-${stats.state}`} title="Лимиты Open-Meteo (виден только в dev)">
      <span className="rate-badge-dot" aria-hidden="true" />
      Open-Meteo: {stats.remaining ?? '—'}/{stats.limit ?? '—'}{resetIn}
      {stats.throttled > 0 && ` · 429: ${stats.throttled}`}
    </div>
  )
}
