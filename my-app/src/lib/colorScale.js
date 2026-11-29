import TEMPERATURE_STOPS_JSON from './temperaturePalette.json'

// Температура → цвет. Стопы превращаются в MapLibre-выражение interpolate,
// которое вычисляется на GPU — ноль JS на кадр.
export const TEMPERATURE_STOPS = TEMPERATURE_STOPS_JSON

export function temperatureColorExpression() {
  return ['interpolate', ['linear'], ['get', 'temperature'], ...TEMPERATURE_STOPS.flat()]
}

function hexToRgb(hex) {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
}

// Линейная интерполяция значения по стопам [value, color] → [r, g, b]
export function colorForValue(stops, value) {
  if (!Number.isFinite(value)) return [200, 200, 200]

  const first = stops[0]
  const last = stops[stops.length - 1]

  if (value <= first[0]) return hexToRgb(first[1])
  if (value >= last[0]) return hexToRgb(last[1])

  for (let i = 0; i < stops.length - 1; i += 1) {
    const [fromValue, fromColor] = stops[i]
    const [toValue, toColor] = stops[i + 1]

    if (value >= fromValue && value <= toValue) {
      const t = (value - fromValue) / (toValue - fromValue)
      const from = hexToRgb(fromColor)
      const to = hexToRgb(toColor)

      return [
        Math.round(from[0] + (to[0] - from[0]) * t),
        Math.round(from[1] + (to[1] - from[1]) * t),
        Math.round(from[2] + (to[2] - from[2]) * t),
      ]
    }
  }

  return [200, 200, 200]
}
