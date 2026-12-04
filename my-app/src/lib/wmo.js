// Коды Open-Meteo и имена соответствующих SVG в public/weather.
const WEATHER_CODES = {
  0: { label: 'Ясно', icon: 'day' },
  1: { label: 'Преимущественно ясно', icon: 'cloudy-day-2' },
  2: { label: 'Переменная облачность', icon: 'cloudy-day-2' },
  3: { label: 'Пасмурно', icon: 'cloudy' },
  45: { label: 'Туман', icon: 'cloudy' },
  48: { label: 'Изморозь', icon: 'cloudy' },
  51: { label: 'Слабая морось', icon: 'rainy-4' },
  53: { label: 'Морось', icon: 'rainy-4' },
  55: { label: 'Сильная морось', icon: 'rainy-6' },
  56: { label: 'Ледяная морось', icon: 'rainy-4' },
  57: { label: 'Сильная ледяная морось', icon: 'rainy-6' },
  61: { label: 'Небольшой дождь', icon: 'rainy-4' },
  63: { label: 'Дождь', icon: 'rainy-6' },
  65: { label: 'Сильный дождь', icon: 'rainy-6' },
  66: { label: 'Ледяной дождь', icon: 'rainy-4' },
  67: { label: 'Сильный ледяной дождь', icon: 'rainy-6' },
  71: { label: 'Небольшой снег', icon: 'snowy-4' },
  73: { label: 'Снег', icon: 'snowy-6' },
  75: { label: 'Сильный снег', icon: 'snowy-6' },
  77: { label: 'Снежные зёрна', icon: 'snowy-4' },
  80: { label: 'Небольшой ливень', icon: 'rainy-4' },
  81: { label: 'Ливень', icon: 'rainy-6' },
  82: { label: 'Сильный ливень', icon: 'rainy-6' },
  85: { label: 'Снежный ливень', icon: 'snowy-4' },
  86: { label: 'Сильный снежный ливень', icon: 'snowy-6' },
  95: { label: 'Гроза', icon: 'thunder' },
  96: { label: 'Гроза с градом', icon: 'thunder' },
  99: { label: 'Сильная гроза с градом', icon: 'thunder' },
}

const UNKNOWN_WEATHER = { label: 'Нет данных', icon: null }

const NIGHT_ICONS = {
  0: 'night',
  1: 'cloudy-night-2',
  2: 'cloudy-night-2',
}

const WIND_DIRECTIONS = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ']

export function describeWeatherCode(code, isDay = 1) {
  const condition = WEATHER_CODES[code] ?? UNKNOWN_WEATHER
  const nightIcon = isDay === 0 ? NIGHT_ICONS[code] : null
  return nightIcon ? { ...condition, icon: nightIcon } : condition
}

export function windDirectionLabel(degrees) {
  if (!Number.isFinite(degrees)) return null

  const index = Math.round(degrees / 45)
  return WIND_DIRECTIONS[((index % 8) + 8) % 8]
}
