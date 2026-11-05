// Температура → цвет. Стопы превращаются в MapLibre-выражение interpolate,
// которое вычисляется на GPU — ноль JS на кадр.
const COLOR_STOPS = [
  [-30, '#31369b'],
  [-20, '#3949ab'],
  [-10, '#1e88e5'],
  [-4, '#38b6e8'],
  [0, '#7fc4d9'],
  [4, '#66b8a3'],
  [10, '#7cb342'],
  [16, '#c0ca33'],
  [22, '#ffb300'],
  [28, '#fb8c00'],
  [34, '#e53935'],
  [40, '#b71c1c'],
]

export const TEMPERATURE_STOPS = COLOR_STOPS

export function temperatureColorExpression() {
  return ['interpolate', ['linear'], ['get', 'temperature'], ...COLOR_STOPS.flat()]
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
