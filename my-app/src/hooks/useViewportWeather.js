import { useEffect, useRef } from 'react'
import { request } from '../api/client.js'

const DEBOUNCE_MS = 400
const CACHE_TTL_MS = 10 * 60 * 1000
const BBOX_KEY_PRECISION = 2
const MAX_GRID_POINTS = 16

// Плотность сетки растёт с зумом: издалека грубая, вблизи — подробная
function zoomToCount(zoom) {
  if (zoom >= 9) return MAX_GRID_POINTS
  if (zoom >= 6.5) return 9

  return 4
}

function buildRequestKey(bounds, zoom) {
  const round = (value) => value.toFixed(BBOX_KEY_PRECISION)

  return [
    zoomToCount(zoom),
    round(bounds.getWest()),
    round(bounds.getSouth()),
    round(bounds.getEast()),
    round(bounds.getNorth()),
  ].join('|')
}

function clampedBboxQuery(bounds) {
  const west = Math.max(-180, bounds.getWest())
  const south = Math.max(-90, bounds.getSouth())
  const east = Math.min(180, bounds.getEast())
  const north = Math.min(90, bounds.getNorth())

  if (west >= east || south >= north) return null

  return `minLat=${south.toFixed(4)}&minLon=${west.toFixed(4)}&maxLat=${north.toFixed(4)}&maxLon=${east.toFixed(4)}`
}

// Подписка на moveend карты: debounce, отмена устаревшего запроса,
// клиентский TTL-кэш ответов; данные уходят в слой карты через
// onGeojson(geojson) -> setData, в обход ререндеров React.
export function useViewportWeather(mapInstanceRef, onGeojson, onError, enabled = true) {
  const cacheRef = useRef(new Map())
  const lastKeyRef = useRef(null)
  const abortRef = useRef(null)
  const timerRef = useRef(null)
  const onGeojsonRef = useRef(onGeojson)
  const onErrorRef = useRef(onError)

  useEffect(() => {
    onGeojsonRef.current = onGeojson
    onErrorRef.current = onError
  })

  useEffect(() => {
    const map = mapInstanceRef.current

    if (!map || !enabled) return

    const loadViewport = async () => {
      const bounds = map.getBounds()
      const query = clampedBboxQuery(bounds)

      if (!query) return

      const key = buildRequestKey(bounds, map.getZoom())

      if (key === lastKeyRef.current) return

      lastKeyRef.current = key

      const cached = cacheRef.current.get(key)

      if (cached && Date.now() - cached.fetchedAtMs < CACHE_TTL_MS) {
        onGeojsonRef.current?.(cached.geojson)
        return
      }

      if (cached) cacheRef.current.delete(key)

      abortRef.current?.abort()

      const controller = new AbortController()
      abortRef.current = controller

      try {
        const count = zoomToCount(map.getZoom())
        const geojson = await request(`/forecast/grid?${query}&count=${count}`, {
          signal: controller.signal,
        })

        cacheRef.current.set(key, { geojson, fetchedAtMs: Date.now() })
        onGeojsonRef.current?.(geojson)
        onErrorRef.current?.(null)
      } catch (loadError) {
        if (loadError.name === 'AbortError') return

        onErrorRef.current?.(loadError.message)
      }
    }

    const scheduleLoad = () => {
      clearTimeout(timerRef.current)
      timerRef.current = setTimeout(loadViewport, DEBOUNCE_MS)
    }

    map.on('moveend', scheduleLoad)
    scheduleLoad()

    return () => {
      map.off('moveend', scheduleLoad)
      clearTimeout(timerRef.current)
      abortRef.current?.abort()
    }
  }, [mapInstanceRef, enabled])
}
