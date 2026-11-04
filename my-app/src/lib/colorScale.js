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

export function temperatureColorExpression() {
  return ['interpolate', ['linear'], ['get', 'temperature'], ...COLOR_STOPS.flat()]
}
