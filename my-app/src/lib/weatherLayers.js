import { TEMPERATURE_STOPS } from './colorScale.js'

// Каталог слоёв «какой параметр погоды рисовать на карте».
// getProperty читает значение из properties точки сетки (/forecast/grid),
// stops — цветовая шкала, formatLabel — подпись на карте.
export const WEATHER_LAYERS = {
  temperature: {
    label: 'Температура',
    unit: '°C',
    property: 'temperature',
    formatLabel: (value) => `${Math.round(value)}°`,
    stops: TEMPERATURE_STOPS,
  },
  wind: {
    label: 'Ветер',
    unit: 'км/ч',
    property: 'windSpeed',
    formatLabel: (value) => `${Math.round(value)}`,
    stops: [
      [0, '#43a047'],
      [10, '#7cb342'],
      [20, '#c0ca33'],
      [30, '#ffb300'],
      [40, '#fb8c00'],
      [60, '#e53935'],
      [80, '#8e24aa'],
      [110, '#4a148c'],
    ],
  },
  humidity: {
    label: 'Влажность',
    unit: '%',
    property: 'humidity',
    formatLabel: (value) => `${Math.round(value)}%`,
    stops: [
      [0, '#d4a017'],
      [25, '#c0ca33'],
      [50, '#66bb6a'],
      [70, '#29b6f6'],
      [90, '#1565c0'],
    ],
  },
  pressure: {
    label: 'Давление',
    unit: 'гПа',
    property: 'pressure',
    formatLabel: (value) => `${Math.round(value)}`,
    stops: [
      [965, '#4527a0'],
      [985, '#1e88e5'],
      [1003, '#4fc3f7'],
      [1013, '#a5d6a7'],
      [1023, '#ffd54f'],
      [1045, '#ef6c00'],
    ],
  },
  cloudCover: {
    label: 'Облачность',
    unit: '%',
    property: 'cloudCover',
    formatLabel: (value) => `${Math.round(value)}%`,
    stops: [
      [0, '#f2f7f5'],
      [30, '#b0bec5'],
      [60, '#78909c'],
      [100, '#37474f'],
    ],
  },
  precipitation: {
    label: 'Осадки · модель',
    unit: 'мм',
    property: 'precipitation',
    formatLabel: (value) => (value > 0 ? value.toFixed(1) : '0'),
    stops: [
      [0, '#f2f7f5'],
      [0.3, '#66bb6a'],
      [1, '#29b6f6'],
      [3, '#1e88e5'],
      [6, '#5e35b1'],
      [12, '#6a1b9a'],
    ],
  },
}

// Подписи на карте: округляем все параметры, кроме осадков (один знак)
export function labelExpressionFor(layerKey) {
  const layer = WEATHER_LAYERS[layerKey]

  if (layerKey === 'precipitation') {
    return ['concat',
      ['to-string', ['/', ['round', ['*', ['get', layer.property], 10]], 10]],
    ]
  }

  return ['concat', ['to-string', ['round', ['get', layer.property]]]]
}

export const DEFAULT_WEATHER_LAYER = 'temperature'
