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
import SearchBox from './components/SearchBox.jsx'
import WeatherPopup from './components/WeatherPopup.jsx'
import { useCities } from './hooks/useCities.js'
import { useViewportWeather } from './hooks/useViewportWeather.js'
import { renderWeatherField } from './lib/fieldRender.js'
import { DEFAULT_WEATHER_LAYER, WEATHER_LAYERS, labelExpressionFor } from './lib/weatherLayers.js'

setWorkerUrl(workerUrl)

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const INITIAL_CENTER = [25.817, 53.591]
const EMPTY_GEOJSON = { type: 'FeatureCollection', features: [] }
const UNCLUSTERED_FILTER = ['!', ['has', 'point_count']]

function App() {
  const mapContainer = useRef(null)
  const mapInstance = useRef(null)
  const citiesSourceRef = useRef(null)
  const liveSourceRef = useRef(null)
  const pendingCitiesRef = useRef(EMPTY_GEOJSON)
  const pendingLiveRef = useRef(EMPTY_GEOJSON)
  const popupRef = useRef(null)
  const openWeatherPopupRef = useRef(null)
  const removeFromPopupRef = useRef(null)
  const redrawWeatherFieldRef = useRef(null)
  const weatherFieldCanvasRef = useRef(null)
  const liveGeojsonRef = useRef(EMPTY_GEOJSON)
  const liveBboxRef = useRef(null)
  const [mapCenter, setMapCenter] = useState(INITIAL_CENTER)
  const [mapReady, setMapReady] = useState(false)
  const [liveCount, setLiveCount] = useState(0)
  const [liveError, setLiveError] = useState(null)
  const [homeTarget, setHomeTarget] = useState(null)
  const [weatherParam, setWeatherParam] = useState(DEFAULT_WEATHER_LAYER)

  // Данные городов обновляют слой карты напрямую, в обход ререндеров React
  const applyCitiesGeojson = useCallback((geojson) => {
    pendingCitiesRef.current = geojson
    citiesSourceRef.current?.setData(geojson)
  }, [])

  const { cities, status, error, reload, save, remove } = useCities(applyCitiesGeojson)

  // Перерисовка гладкого поля погоды под текущий параметр
  const redrawWeatherField = useCallback(() => {
    const map = mapInstance.current
    const canvas = weatherFieldCanvasRef.current
    const source = map?.getSource('weather-field')

    if (!map || !canvas || !source) return

    const layerDef = WEATHER_LAYERS[weatherParam]
    const fieldBbox = renderWeatherField(canvas, liveGeojsonRef.current, layerDef)
    const isTemperatureTiles = weatherParam === 'temperature'

    map.setLayoutProperty('temperature-tiles-layer', 'visibility', isTemperatureTiles ? 'visible' : 'none')
    map.setLayoutProperty('live-labels', 'visibility', isTemperatureTiles ? 'none' : 'visible')

    if (fieldBbox) {
      source.setCoordinates([
        [fieldBbox.west, fieldBbox.north],
        [fieldBbox.east, fieldBbox.north],
        [fieldBbox.east, fieldBbox.south],
        [fieldBbox.west, fieldBbox.south],
      ])
      map.setLayoutProperty('live-labels', 'text-field', labelExpressionFor(weatherParam))
      map.setLayoutProperty('weather-field-layer', 'visibility', isTemperatureTiles ? 'none' : 'visible')
    } else {
      map.setLayoutProperty('weather-field-layer', 'visibility', 'none')
    }
  }, [weatherParam])

  useEffect(() => {
    redrawWeatherFieldRef.current = redrawWeatherField
  })

  // Смена параметра слоя — перерисовать поле
  useEffect(() => {
    redrawWeatherField()
  }, [redrawWeatherField])

  const applyLiveGeojson = useCallback((geojson, meta) => {
    pendingLiveRef.current = geojson
    liveGeojsonRef.current = geojson
    liveSourceRef.current?.setData(geojson)

    if (meta?.bbox) {
      liveBboxRef.current = meta.bbox
    }

    setLiveCount(geojson.features.length)
    redrawWeatherFieldRef.current?.()
  }, [])

  const handleLiveError = useCallback((message) => {
    setLiveError(message)
  }, [])

  useViewportWeather(mapInstance, applyLiveGeojson, handleLiveError, mapReady && weatherParam !== 'temperature')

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
      if (map.getSource('live-grid')) {
        setMapReady(true)
        return
      }

      map.addSource('live-grid', { type: 'geojson', data: pendingLiveRef.current })
      liveSourceRef.current = map.getSource('live-grid')
      map.addSource('cities', {
        type: 'geojson',
        data: pendingCitiesRef.current,
        cluster: true,
        clusterMaxZoom: 8,
        clusterRadius: 40,
      })
      citiesSourceRef.current = map.getSource('cities')

      // Сначала города (порядок важен: live-слои вставляются перед cities-halo)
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

      // Гладкое поле погоды: canvas с билинейной интерполяцией сетки,
      // WebGL растягивает его с линейной фильтрацией — вид как у Windy
      const fieldCanvas = document.createElement('canvas')
      weatherFieldCanvasRef.current = fieldCanvas
      map.addSource('weather-field', {
        type: 'canvas',
        canvas: fieldCanvas,
        coordinates: [
          [INITIAL_CENTER[0] - 1, INITIAL_CENTER[1] + 1],
          [INITIAL_CENTER[0] + 1, INITIAL_CENTER[1] + 1],
          [INITIAL_CENTER[0] + 1, INITIAL_CENTER[1] - 1],
          [INITIAL_CENTER[0] - 1, INITIAL_CENTER[1] - 1],
        ],
      })
      map.addLayer({
        id: 'weather-field-layer',
        type: 'raster',
        source: 'weather-field',
        paint: {
          'raster-opacity': 0.55,
          'raster-fade-duration': 250,
        },
      }, 'cities-halo')
      map.addSource('temperature-tiles', {
        type: 'raster',
        tiles: [`${API_BASE_URL}/forecast/tiles/temperature/{z}/{x}/{y}.png`],
        tileSize: 256,
        minzoom: 0,
        maxzoom: 8,
        attribution: 'Weather data © Open-Meteo',
      })
      map.addLayer({
        id: 'temperature-tiles-layer',
        type: 'raster',
        source: 'temperature-tiles',
        paint: {
          'raster-opacity': 0.55,
          'raster-fade-duration': 250,
        },
      }, 'cities-halo')
      map.addLayer({
        id: 'live-labels',
        type: 'symbol',
        source: 'live-grid',
        minzoom: 9,
        layout: {
          'text-field': labelExpressionFor(DEFAULT_WEATHER_LAYER),
          visibility: 'none',
          'text-font': ['Noto Sans Bold'],
          'text-size': 13,
          'text-letter-spacing': 0.05,
        },
        paint: {
          'text-color': '#17262a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.4,
        },
      }, 'cities-halo')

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
      redrawWeatherFieldRef.current?.()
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
    : liveError
      ? `Ошибка погоды · городов: ${cities.length}`
      : weatherParam === 'temperature'
        ? `Карта готова · городов: ${cities.length} · температура: тайлы`
        : `Карта готова · городов: ${cities.length} · точек: ${liveCount}`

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
          <span className={`status-dot${mapReady && !liveError ? ' is-ready' : ''}`} />
          {statusText}
        </div>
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
        <p>Цветные пятна — живая температура. Сохраняйте города и следите за погодой.</p>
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

      <LayerSwitcher active={weatherParam} onChange={setWeatherParam} />
      <div className="map-attribution">Карта © OpenStreetMap · OpenFreeMap · Погода © Open-Meteo</div>
    </main>
  )
}

export default App
