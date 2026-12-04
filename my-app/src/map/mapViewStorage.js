import { DEFAULT_WEATHER_LAYER, WEATHER_LAYERS } from '../lib/weatherLayers.js'

const STORAGE_KEY = 'weather-map:view'
const DEFAULT_VIEW = {
  center: [27.5, 53.7],
  zoom: 6.8,
  weatherLayer: DEFAULT_WEATHER_LAYER,
}

export function readMapView() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    const [longitude, latitude] = Array.isArray(saved?.center) ? saved.center : []

    return {
      center: Number.isFinite(longitude) && Math.abs(longitude) <= 180
        && Number.isFinite(latitude) && Math.abs(latitude) <= 85.051129
        ? [longitude, latitude]
        : DEFAULT_VIEW.center,
      zoom: Number.isFinite(saved?.zoom) && saved.zoom >= -2 && saved.zoom <= 22
        ? saved.zoom
        : DEFAULT_VIEW.zoom,
      weatherLayer: typeof saved?.weatherLayer === 'string' && Object.hasOwn(WEATHER_LAYERS, saved.weatherLayer)
        ? saved.weatherLayer
        : DEFAULT_VIEW.weatherLayer,
    }
  } catch {
    return DEFAULT_VIEW
  }
}

export function saveMapView(center, zoom, weatherLayer) {
  try {
    // Запоминаем центр карты с точностью до трёх знаков, без хранения GPS-записей.
    const roundedCenter = center.map((coordinate) => Math.round(coordinate * 1000) / 1000)
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ center: roundedCenter, zoom, weatherLayer }))
  } catch {
    // Настройки могут быть недоступны, например при блокировке хранилища браузером.
  }
}

export const DEFAULT_MAP_CENTER = DEFAULT_VIEW.center
export const DEFAULT_MAP_ZOOM = DEFAULT_VIEW.zoom
