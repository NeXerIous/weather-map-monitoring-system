import { useCallback, useEffect, useRef, useState } from 'react'
import { AttributionControl, Map, NavigationControl, Popup, setWorkerUrl } from 'maplibre-gl'
import { createRoot } from 'react-dom/client'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import './App.css'
import { API_BASE_URL } from './api/client.js'
import { fetchPointForecast } from './api/weather.js'
import CityList from './components/CityList.jsx'
import LayerSwitcher from './components/LayerSwitcher.jsx'
import RateBadge from './components/RateBadge.jsx'
import SearchBox from './components/SearchBox.jsx'
import WeatherPopup from './components/WeatherPopup.jsx'
import { useCities } from './hooks/useCities.js'
import { DEFAULT_WEATHER_LAYER } from './lib/weatherLayers.js'
import TimeSlider from './components/TimeSlider.jsx'

setWorkerUrl(workerUrl)

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const INITIAL_CENTER = [25.817, 53.591]
const EMPTY_GEOJSON = { type: 'FeatureCollection', features: [] }
const UNCLUSTERED_FILTER = ['!', ['has', 'point_count']]
const MAX_TILE_ZOOM = 8
// Слои с предпрогретой «Землёй» (world-PNG) и порог зума: издалека —
// whole-world картинка из кэша, вблизи — живые тайлы актуальной погоды
const WORLD_MAX_ZOOM = 6
const PRECACHED_LAYERS = ['temperature', 'wind']

// URL-шаблон XYZ-тайлов серверного рендера выбранного слоя
function tilesUrlFor(layer) {
  return `${API_BASE_URL}/forecast/tiles/${layer}/{z}/{x}/{y}.png`
}

function worldUrlFor(layer, hour) {
  return `${API_BASE_URL}/forecast/world/${layer}/${String(hour).padStart(2, '0')}.png`
}

function App() {
  const mapContainer = useRef(null)
  const mapInstance = useRef(null)
  const citiesSourceRef = useRef(null)
  const pendingCitiesRef = useRef(EMPTY_GEOJSON)
  const popupRef = useRef(null)
  const openWeatherPopupRef = useRef(null)
  const removeFromPopupRef = useRef(null)
  const weatherOverlayUpdateRef = useRef(null)
  const [mapCenter, setMapCenter] = useState(INITIAL_CENTER)
  const [mapReady, setMapReady] = useState(false)
  const [homeTarget, setHomeTarget] = useState(null)
  const [weatherParam, setWeatherParam] = useState(DEFAULT_WEATHER_LAYER)
  const [worldHour, setWorldHour] = useState(0)
  const [worldMeta, setWorldMeta] = useState(null)
  const [worldZoomActive, setWorldZoomActive] = useState(false)

  // Данные городов обновляют слой карты напрямую, в обход ререндеров React
  const applyCitiesGeojson = useCallback((geojson) => {
    pendingCitiesRef.current = geojson
    citiesSourceRef.current?.setData(geojson)
  }, [])

  const { cities, status, error, reload, save, remove } = useCities(applyCitiesGeojson)

  // Смена слоя: подсовываем тому же raster-source новый XYZ-шаблон —
  // MapLibre сам перезагрузит тайлы, панорамиing и кэш браузера сохраняются
  const applyWeatherLayer = useCallback((layer) => {
    mapInstance.current?.getSource('weather-tiles')?.setTiles([tilesUrlFor(layer)])
  }, [])

  useEffect(() => {
    if (mapReady) applyWeatherLayer(weatherParam)
  }, [weatherParam, mapReady, applyWeatherLayer])

  // Смена часа world-слоя (для предпрогретых слоёв)
  useEffect(() => {
    if (!mapReady || !PRECACHED_LAYERS.includes(weatherParam)) return

    mapInstance.current
      ?.getSource(`world-${weatherParam}`)
      ?.updateImage?.({ url: worldUrlFor(weatherParam, worldHour) })
  }, [worldHour, weatherParam, mapReady])

  // Мировой слой показывается только у предпрогретых слоёв на дальних зумах
  const updateWeatherOverlays = useCallback(() => {
    const map = mapInstance.current

    if (!map || !mapReady) return

    const useWorld = PRECACHED_LAYERS.includes(weatherParam)
      && worldMeta !== null
      && map.getZoom() <= WORLD_MAX_ZOOM

    map.setLayoutProperty('weather-tiles-layer', 'visibility', useWorld ? 'none' : 'visible')

    for (const layer of PRECACHED_LAYERS) {
      map.setLayoutProperty(
        `world-${layer}-layer`,
        'visibility',
        useWorld && weatherParam === layer ? 'visible' : 'none',
      )
    }
  }, [weatherParam, worldMeta, mapReady])

  useEffect(() => {
    updateWeatherOverlays()
  }, [updateWeatherOverlays])

  // Метаданные предпрогрева: опрашиваем с повторами — страница могла быть
  // открыта раньше, чем прогрев создал файлы
  useEffect(() => {
    let cancelled = false

    const load = () => {
      fetch(`${API_BASE_URL}/forecast/world/meta.json`)
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error('нет meta.json'))))
        .then((meta) => {
          if (!cancelled) setWorldMeta(meta)
        })
        .catch(() => {
          if (!cancelled) setTimeout(load, 30000)
        })
    }

    load()

    return () => {
      cancelled = true
    }
  }, [])

  const removeFromPopup = useCallback((feature) => {
    remove(feature.properties.id)
      .then(() => popupRef.current?.popup.remove())
      .catch((removeError) => {
        popupRef.current?.root.render(
          <WeatherPopup
            feature={feature}
            error={removeError.message}
            onRemove={() => removeFromPopupRef.current?.(feature)}
          />
        )
      })
  }, [remove])

  // Единый попап погоды. mode: 'saved' — кнопка удаления, 'preview' — кнопка
  // сохранения (place — данные геокодинга), 'live' — только просмотр.
  const openWeatherPopup = useCallback((feature, mode, place = null) => {
    if (!mapInstance.current) return

    popupRef.current?.popup.remove()

    if (mode === 'saved') {
      setHomeTarget({
        name: feature.properties.name,
        center: feature.geometry.coordinates,
      })
    }

    const container = document.createElement('div')
    const root = createRoot(container)
    const popup = new Popup({ closeButton: true, maxWidth: '320px' })
      .setLngLat(feature.geometry.coordinates)
      .setDOMContent(container)
      .addTo(mapInstance.current)

    popupRef.current = { popup, root }

    let closed = false
    let currentWeather = null

    popup.on('close', () => {
      closed = true
      root.unmount()

      if (popupRef.current?.popup === popup) {
        popupRef.current = null
      }
    })

    const renderPopup = (overrides = {}) => {
      if (closed) return

      root.render(
        <WeatherPopup
          feature={feature}
          weather={currentWeather}
          onRemove={mode === 'saved' ? () => removeFromPopupRef.current?.(feature) : undefined}
          {...overrides}
        />
      )
    }

    const startSave = () => {
      renderPopup({ saving: true, onSave: startSave })

      save(place)
        .then((createdCity) => {
          const savedFeature = {
            ...feature,
            properties: { ...feature.properties, id: createdCity.id },
          }

          if (!closed) {
            root.render(
              <WeatherPopup
                feature={savedFeature}
                weather={currentWeather}
                onRemove={() => removeFromPopupRef.current?.(savedFeature)}
              />
            )
          }

          setHomeTarget({ name: place.name, center: feature.geometry.coordinates })
        })
        .catch((saveError) => {
          renderPopup({ saveError: saveError.message, onSave: startSave })
        })
    }

    const actionProps = mode === 'preview' ? { onSave: startSave } : {}

    renderPopup({ loading: true, ...actionProps })

    const [longitude, latitude] = feature.geometry.coordinates

    fetchPointForecast(latitude, longitude)
      .then((weather) => {
        currentWeather = weather
        renderPopup(actionProps)
      })
      .catch((fetchError) => {
        renderPopup({ error: fetchError.message, ...actionProps })
      })
  }, [save])

  // Свежие версии колбэков для обработчиков карты (эффект карты стабилен)
  useEffect(() => {
    openWeatherPopupRef.current = openWeatherPopup
    removeFromPopupRef.current = removeFromPopup
  })

  useEffect(() => {
    // StrictMode вызывает эффект дважды: карта должна создаваться ровно один раз
    if (!mapContainer.current || mapInstance.current) return

    const map = new Map({
      container: mapContainer.current,
      style: MAP_STYLE,
      center: INITIAL_CENTER,
      zoom: 10,
      attributionControl: false,
    })
    mapInstance.current = map

    if (import.meta.env.DEV) {
      window.__map = map // отладочный доступ в dev-режиме
    }
    map.addControl(new NavigationControl({ showCompass: true }), 'bottom-right')
    map.addControl(new AttributionControl({ compact: true }), 'bottom-left')
    map.on('moveend', () => {
      const center = map.getCenter()
      setMapCenter([center.lng, center.lat])
    })
    map.on('zoomend', () => {
      setWorldZoomActive(map.getZoom() <= WORLD_MAX_ZOOM)
      weatherOverlayUpdateRef.current?.()
    })

    // OpenFreeMap изредка подвешивает первую загрузку стиля (флаки сети):
    // перезапускаем с нарастающей паузой — каждая попытка получает
    // неограниченное время, интервал не должен её обрывать
    let styleRetryDelay = 5000
    let styleRetryTimer

    const scheduleStyleRetry = () => {
      styleRetryTimer = setTimeout(() => {
        if (map.isStyleLoaded()) return

        map.setStyle(MAP_STYLE)
        styleRetryDelay = Math.min(styleRetryDelay * 2, 40000)
        scheduleStyleRetry()
      }, styleRetryDelay)
    }

    scheduleStyleRetry()

    map.once('load', () => {
      clearTimeout(styleRetryTimer)

      // Повторный 'load' после перезапуска стиля: не дублируем слои
      if (map.getSource('cities')) {
        setMapReady(true)
        return
      }

      map.addSource('cities', {
        type: 'geojson',
        data: pendingCitiesRef.current,
        cluster: true,
        clusterMaxZoom: 8,
        clusterRadius: 40,
      })
      citiesSourceRef.current = map.getSource('cities')

      map.addLayer({
        id: 'cities-halo',
        type: 'circle',
        source: 'cities',
        filter: UNCLUSTERED_FILTER,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 10, 12, 18],
          'circle-color': '#ffffff',
          'circle-opacity': 0.9,
        },
      })
      map.addLayer({
        id: 'cities-dot',
        type: 'circle',
        source: 'cities',
        filter: UNCLUSTERED_FILTER,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 6, 12, 12],
          'circle-color': '#df8754',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      })
      map.addLayer({
        id: 'cities-label',
        type: 'symbol',
        source: 'cities',
        minzoom: 5,
        filter: UNCLUSTERED_FILTER,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
        },
        paint: {
          'text-color': '#17262a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.4,
        },
      })
      map.addLayer({
        id: 'clusters',
        type: 'circle',
        source: 'cities',
        filter: ['has', 'point_count'],
        paint: {
          'circle-radius': 15,
          'circle-color': '#284b49',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      })
      map.addLayer({
        id: 'cluster-count',
        type: 'symbol',
        source: 'cities',
        filter: ['has', 'point_count'],
        layout: {
          'text-field': ['get', 'point_count_abbreviated'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11,
        },
        paint: {
          'text-color': '#ffffff',
        },
      })

      // Погодное поле: XYZ-тайлы серверного рендера активного слоя.
      // Выше maxzoom MapLibre растягивает последний зум — детализации
      // больше, чем даёт метеомодель, не появляется.
      // minzoom слоя = WORLD_MAX_ZOOM: ниже него работает world-слой из
      // предпрогрева — тайлы и бюджет Open-Meteo на дальних зумах не тратятся
      map.addSource('weather-tiles', {
        type: 'raster',
        tiles: [tilesUrlFor(DEFAULT_WEATHER_LAYER)],
        tileSize: 256,
        minzoom: 0,
        maxzoom: MAX_TILE_ZOOM,
        attribution: 'Weather data © Open-Meteo',
      })
      map.addLayer({
        id: 'weather-tiles-layer',
        type: 'raster',
        source: 'weather-tiles',
        minzoom: WORLD_MAX_ZOOM,
        maxzoom: MAX_TILE_ZOOM,
        paint: {
          'raster-opacity': 0.55,
          'raster-fade-duration': 250,
        },
      }, 'cities-halo')

      // Whole-world слои предпрогрева (v5): одна картинка на всю Землю,
      // показываются на дальних зумах вместо живых тайлов
      for (const layer of PRECACHED_LAYERS) {
        map.addSource(`world-${layer}`, {
          type: 'image',
          url: worldUrlFor(layer, 0),
          coordinates: [
            [-180, 85.05],
            [180, 85.05],
            [180, -85.05],
            [-180, -85.05],
          ],
        })
        map.addLayer({
          id: `world-${layer}-layer`,
          type: 'raster',
          source: `world-${layer}`,
          layout: { visibility: 'none' },
          paint: {
            'raster-opacity': 0.55,
            'raster-fade-duration': 250,
          },
        }, 'cities-halo')
      }

      map.on('click', (event) => {
        const cityFeatures = map.queryRenderedFeatures(event.point, { layers: ['cities-dot'] })

        if (cityFeatures.length > 0) {
          openWeatherPopupRef.current?.(cityFeatures[0], 'saved')
          return
        }

        // Погода в произвольной точке карты
        openWeatherPopupRef.current?.({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [event.lngLat.lng, event.lngLat.lat],
          },
          properties: { name: 'Точка на карте' },
        }, 'live')
      })
      map.on('click', 'clusters', (event) => {
        const cluster = event.features?.[0]

        if (!cluster) return

        map.getSource('cities')
          .getClusterExpansionZoom(cluster.properties.cluster_id)
          .then((zoom) => map.easeTo({ center: cluster.geometry.coordinates, zoom }))
      })
      for (const layerId of ['cities-dot', 'clusters']) {
        map.on('mouseenter', layerId, () => {
          map.getCanvas().style.cursor = 'pointer'
        })
        map.on('mouseleave', layerId, () => {
          map.getCanvas().style.cursor = ''
        })
      }

      setMapReady(true)
    })

    return () => {
      popupRef.current?.popup.remove()
    }
  }, [])

  const handleCitySelect = useCallback((feature) => {
    const map = mapInstance.current

    if (!map) return

    map.flyTo({
      center: feature.geometry.coordinates,
      zoom: Math.max(map.getZoom(), 9),
      essential: true,
    })
    openWeatherPopupRef.current?.(feature, 'saved')
  }, [])

  // Выбор города из поиска: перелёт + превью-попап с кнопкой сохранения
  const handlePlaceSelect = useCallback((place) => {
    const map = mapInstance.current

    if (!map) return

    const center = [place.longitude, place.latitude]

    map.flyTo({ center, zoom: Math.max(map.getZoom(), 10), essential: true })
    openWeatherPopupRef.current?.({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: center },
      properties: {
        name: place.name,
        admin1: place.admin1,
        country: place.country,
      },
    }, 'preview', place)
  }, [])

  function returnHome() {
    const map = mapInstance.current

    if (!map) return

    map.flyTo({
      center: homeTarget?.center ?? INITIAL_CENTER,
      zoom: 10,
      essential: true,
    })
  }

  const statusText = !mapReady
    ? 'Загрузка карты'
    : `Карта готова · городов: ${cities.length} · слои: тайлы`

  return (
    <main className="map-app">
      <div ref={mapContainer} className="map-canvas" aria-label="Интерактивная карта погоды" />

      <header className="topbar">
        <a className="brand" href="#map" aria-label="Погодная карта — главная">
          <span className="brand-mark" aria-hidden="true">☀</span>
          <span className="brand-copy">
            <strong>Погодная карта</strong>
            <span>Мониторинг погоды и климата</span>
          </span>
        </a>
        <div className="map-status" role="status">
          <span className={`status-dot${mapReady ? ' is-ready' : ''}`} />
          {statusText}
        </div>
        <RateBadge />
      </header>

      <div className="right-column">
        <SearchBox onSelect={handlePlaceSelect} />
        <CityList
          cities={cities}
          status={status}
          error={error}
          onSelect={handleCitySelect}
          onRemove={(id) => remove(id).catch(() => {})}
          onReload={reload}
        />
      </div>

      <section className="map-card" aria-label="Информация о карте">
        <div className="card-eyebrow"><span className="eyebrow-line" /> ПОГОДНАЯ СТАНЦИЯ</div>
        <h1>Погода на карте</h1>
        <p>Цветное поле — выбранный параметр погоды. Сохраняйте города и следите за погодой.</p>
        <div className="card-divider" />
        <div className="location-row">
          <span className="location-icon" aria-hidden="true">⌖</span>
          <span>
            <span className="location-label">Центр карты · широта, долгота</span>
            <strong>{mapCenter[1].toFixed(3)}°, {mapCenter[0].toFixed(3)}°</strong>
          </span>
          <span className="live-badge"><span /> КАРТА</span>
        </div>
        <button className="locate-button" type="button" onClick={returnHome}>
          <span aria-hidden="true">◎</span> {homeTarget ? `Вернуться в ${homeTarget.name}` : 'Вернуться в начало'}
        </button>
      </section>

      <TimeSlider
        visible={PRECACHED_LAYERS.includes(weatherParam) && worldZoomActive && worldMeta !== null}
        hour={worldHour}
        hoursCount={worldMeta?.hours?.length ?? 25}
        metaHours={worldMeta?.hours}
        onChange={setWorldHour}
      />
      <LayerSwitcher active={weatherParam} onChange={setWeatherParam} />
      <div className="map-attribution">Карта © OpenStreetMap · OpenFreeMap · Погода © Open-Meteo</div>
    </main>
  )
}

export default App
