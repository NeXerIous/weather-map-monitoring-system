const formatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZoneName: 'short',
})

export function forecastTimestamp(value) {
  if (!value) return NaN

  return Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`)
}

export function formatForecastTime(value) {
  const timestamp = forecastTimestamp(value)

  return Number.isFinite(timestamp) ? formatter.format(timestamp) : 'Время неизвестно'
}

export function defaultFrameIndex(times, now) {
  const currentHour = Math.floor(now / 3_600_000) * 3_600_000
  const next = times.findIndex((time) => forecastTimestamp(time) >= currentHour)

  return next >= 0 ? next : Math.max(0, times.length - 1)
}
