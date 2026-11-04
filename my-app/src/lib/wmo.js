// Единый источник описаний и иконок для WMO weather codes (Open-Meteo)
const WEATHER_CODES = {
  0: { label: 'Ясно', icon: '☀️' },
  1: { label: 'Преимущественно ясно', icon: '🌤️' },
  2: { label: 'Переменная облачность', icon: '⛅' },
  3: { label: 'Пасмурно', icon: '☁️' },
  45: { label: 'Туман', icon: '🌫️' },
  48: { label: 'Изморозь', icon: '🌫️' },
  51: { label: 'Слабая морось', icon: '🌦️' },
  53: { label: 'Морось', icon: '🌦️' },
  55: { label: 'Сильная морось', icon: '🌧️' },
  56: { label: 'Ледяная морось', icon: '🌧️' },
  57: { label: 'Сильная ледяная морось', icon: '🌧️' },
  61: { label: 'Небольшой дождь', icon: '🌦️' },
  63: { label: 'Дождь', icon: '🌧️' },
  65: { label: 'Сильный дождь', icon: '🌧️' },
  66: { label: 'Ледяной дождь', icon: '🌧️' },
  67: { label: 'Сильный ледяной дождь', icon: '🌧️' },
  71: { label: 'Небольшой снег', icon: '🌨️' },
  73: { label: 'Снег', icon: '❄️' },
  75: { label: 'Сильный снег', icon: '❄️' },
  77: { label: 'Снежные зёрна', icon: '🌨️' },
  80: { label: 'Небольшой ливень', icon: '🌦️' },
  81: { label: 'Ливень', icon: '🌧️' },
  82: { label: 'Сильный ливень', icon: '⛈️' },
  85: { label: 'Снежный ливень', icon: '🌨️' },
  86: { label: 'Сильный снежный ливень', icon: '❄️' },
  95: { label: 'Гроза', icon: '⛈️' },
  96: { label: 'Гроза с градом', icon: '⛈️' },
  99: { label: 'Сильная гроза с градом', icon: '⛈️' },
}

const UNKNOWN_WEATHER = { label: 'Нет данных', icon: '❓' }

const NIGHT_OVERRIDES = {
  0: { label: 'Ясно', icon: '🌙' },
  1: { label: 'Преимущественно ясно', icon: '🌙' },
}

const WIND_DIRECTIONS = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ']

export function describeWeatherCode(code, isDay = 1) {
  if (isDay === 0 && NIGHT_OVERRIDES[code]) {
    return NIGHT_OVERRIDES[code]
  }

  return WEATHER_CODES[code] ?? UNKNOWN_WEATHER
}

export function windDirectionLabel(degrees) {
  if (typeof degrees !== 'number' || Number.isNaN(degrees)) return null

  return WIND_DIRECTIONS[Math.round(degrees / 45) % 8]
}
