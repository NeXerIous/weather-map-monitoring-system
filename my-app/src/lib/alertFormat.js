const formatNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })

export function alertTitle(alert) {
  return alert.type === 'heavy_rain' ? 'Сильный дождь' : 'Сильные порывы ветра'
}

export function alertDetails(alert) {
  const start = new Date(alert.startsAt)
  const formatter = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: alert.timezone,
  })
  const amount = formatNumber.format(alert.value)
  const description = alert.type === 'heavy_rain'
    ? `${amount} мм за час. Возьмите зонт.`
    : `До ${amount} км/ч. Избегайте деревьев и незакреплённых предметов.`

  return `По прогнозу с ${formatter.format(start)} по местному времени. ${description}`
}
