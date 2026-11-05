import { useEffect, useRef } from 'react'
import { request } from '../api/client.js'

const DEBOUNCE_MS = 400
const CACHE_TTL_MS = 10 * 60 * 1000
const BBOX_KEY_PRECISION = 2
const MAX_GRID_POINTS = 25
const ERROR_RETRY_DELAY_MS = 4000
const MAX_ERROR_RETRIES = 3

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

function clampedBbox(bounds) {
  const west = Math.max(-180, bounds.getWest())
  const south = Math.max(-90, bounds.getSouth())
  const east = Math.min(180, bounds.getEast())
  const north = Math.min(90, bounds.getNorth())

  if (west >= east || south >= north) return null

  return {
    west,
    south,
    east,
    north,
    query: `minLat=${south.toFixed(4)}&minLon=${west.toFixed(4)}&maxLat=${north.toFixed(4)}&maxLon=${east.toFixed(4)}`,
  }
}

// Подписка на moveend карты: debounce, отмена устаревшего запроса,
// клиентский TTL-кэш ответов; данные уходят в слой карты через
// onGeojson(geojson, { bbox }) -> setData/renderWeatherField,
// в обход ререндеров React.
export function useViewportWeather(mapInstanceRef, onGeojson, onError, enabled = true) {
  const cacheRef = useRef(new Map())
  const lastKeyRef = useRef(null)
  const abortRef = useRef(null)
  const timerRef = useRef(null)
  const retryTimerRef = useRef(null)
  const errorRetriesRef = useRef(0)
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
      const bbox = clampedBbox(map.getBounds())

      if (!bbox) return

      const key = buildRequestKey(map.getBounds(), map.getZoom())

      if (key === lastKeyRef.current) return

      lastKeyRef.current = key

      const cached = cacheRef.current.get(key)

      if (cached && Date.now() - cached.fetchedAtMs < CACHE_TTL_MS) {
        onGeojsonRef.current?.(cached.geojson, { bbox: cached.bbox })
        return
      }

      if (cached) cacheRef.current.delete(key)

      abortRef.current?.abort()

      const controller = new AbortController()
      abortRef.current = controller

      try {
        const count = zoomToCount(map.getZoom())
        const geojson = await request(`/forecast/grid?${bbox.query}&count=${count}`, {
          signal: controller.signal,
        })

        cacheRef.current.set(key, { geojson, bbox, fetchedAtMs: Date.now() })
        errorRetriesRef.current = 0
        onGeojsonRef.current?.(geojson, { bbox })
        onErrorRef.current?.(null)
      } catch (loadError) {
        if (loadError.name === 'AbortError') return

        // разовый сбой не должен залипать: сбрасываем ключ и пробуем снова
        lastKeyRef.current = null
        onErrorRef.current?.(loadError.message)

        if (errorRetriesRef.current < MAX_ERROR_RETRIES) {
          errorRetriesRef.current += 1
          clearTimeout(retryTimerRef.current)
          retryTimerRef.current = setTimeout(loadViewport, ERROR_RETRY_DELAY_MS)
        }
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
      clearTimeout(retryTimerRef.current)
      abortRef.current?.abort()
    }
  }, [mapInstanceRef, enabled])
}
