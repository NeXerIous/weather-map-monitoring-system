import WEATHER_PALETTES from './weatherPalettes.json'

// Каталог слоёв «какой параметр погоды рисовать на карте».
// Все слои рендерятся сервером в PNG-тайлы (/forecast/tiles/:layer/...),
// палитры лежат в weatherPalettes.json — общий файл сервера и клиента.
export const WEATHER_LAYERS = {
  temperature: {
    label: 'Температура',
    unit: '°C',
    property: 'temperature',
    stops: WEATHER_PALETTES.temperature,
  },
  wind: {
    label: 'Ветер',
    unit: 'км/ч',
    property: 'windSpeed',
    stops: WEATHER_PALETTES.wind,
  },
  humidity: {
    label: 'Влажность',
    unit: '%',
    property: 'humidity',
    stops: WEATHER_PALETTES.humidity,
  },
  pressure: {
    label: 'Давление',
    unit: 'гПа',
    property: 'pressure',
    stops: WEATHER_PALETTES.pressure,
  },
  cloudCover: {
    label: 'Облачность',
    unit: '%',
    property: 'cloudCover',
    stops: WEATHER_PALETTES.cloudCover,
  },
  precipitation: {
    label: 'Осадки · модель',
    unit: 'мм',
    property: 'precipitation',
    stops: WEATHER_PALETTES.precipitation,
  },
}

export const DEFAULT_WEATHER_LAYER = 'temperature'
