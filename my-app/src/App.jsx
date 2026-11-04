import { useCallback, useEffect, useRef, useState } from 'react'
import { AttributionControl, Map, NavigationControl, Popup, setWorkerUrl } from 'maplibre-gl'
import { createRoot } from 'react-dom/client'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import './App.css'
import { fetchPointForecast } from './api/weather.js'
import CityList from './components/CityList.jsx'
import SearchBox from './components/SearchBox.jsx'
import WeatherPopup from './components/WeatherPopup.jsx'
import { useCities } from './hooks/useCities.js'
import { useViewportWeather } from './hooks/useViewportWeather.js'
import { temperatureColorExpression } from './lib/colorScale.js'

setWorkerUrl(workerUrl)

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const INITIAL_CENTER = [25.817, 53.591]
const EMPTY_GEOJSON = { type: 'FeatureCollection', features: [] }
const UNCLUSTERED_FILTER = ['!', ['has', 'point_count']]
const STYLE_WATCHDOG_MS = 5000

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
  const [mapCenter, setMapCenter] = useState(INITIAL_CENTER)
  const [mapReady, setMapReady] = useState(false)
  const [liveCount, setLiveCount] = useState(0)
  const [liveError, setLiveError] = useState(null)
  const [homeTarget, setHomeTarget] = useState(null)

  // Данные городов обновляют слой карты напрямую, в обход ререндеров React
  const applyCitiesGeojson = useCallback((geojson) => {
    pendingCitiesRef.current = geojson
    citiesSourceRef.current?.setData(geojson)
  }, [])

  const { cities, status, error, reload, save, remove } = useCities(applyCitiesGeojson)

  const applyLiveGeojson = useCallback((geojson) => {
    pendingLiveRef.current = geojson
    liveSourceRef.current?.setData(geojson)
    setLiveCount(geojson.features.length)
  }, [])

  const handleLiveError = useCallback((message) => {
    setLiveError(message)
  }, [])

  useViewportWeather(mapInstance, applyLiveGeojson, handleLiveError, mapReady)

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
    map.addControl(new NavigationControl({ showCompass: true }), 'bottom-right')
    map.addControl(new AttributionControl({ compact: true }), 'bottom-left')
    map.on('moveend', () => {
      const center = map.getCenter()
      setMapCenter([center.lng, center.lat])
    })

    // OpenFreeMap изредка не завершает первую загрузку стиля (флаки сети/воркеров):
    // если стиль не загрузился за 5 секунд, перезапускаем его загрузку
    const styleWatchdog = setTimeout(() => {
      if (!map.isStyleLoaded()) {
        map.setStyle(MAP_STYLE)
      }
    }, STYLE_WATCHDOG_MS)

    map.once('load', () => {
      clearTimeout(styleWatchdog)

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

      // Живая температура вьюпорта: мягкие цветные пятна (GPU-интерполяция цвета)
      map.addLayer({
        id: 'live-dots',
        type: 'circle',
        source: 'live-grid',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 18, 9, 42, 13, 70],
          'circle-color': temperatureColorExpression(),
          'circle-opacity': 0.6,
          'circle-blur': 0.5,
        },
      }, 'cities-halo')
      map.addLayer({
        id: 'live-labels',
        type: 'symbol',
        source: 'live-grid',
        minzoom: 9,
        layout: {
          'text-field': ['concat', ['to-string', ['round', ['get', 'temperature']]], '°'],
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
        const features = map.queryRenderedFeatures(event.point, { layers: ['cities-dot', 'live-dots'] })

        if (features.length === 0) return

        const cityFeature = features.find((feature) => feature.layer.id === 'cities-dot')

        const target = cityFeature ?? features[0]
        const mode = cityFeature ? 'saved' : 'live'

        openWeatherPopupRef.current?.(target, mode)
      })
      map.on('click', 'clusters', (event) => {
        const cluster = event.features?.[0]

        if (!cluster) return

        map.getSource('cities')
          .getClusterExpansionZoom(cluster.properties.cluster_id)
          .then((zoom) => map.easeTo({ center: cluster.geometry.coordinates, zoom }))
      })
      for (const layerId of ['cities-dot', 'live-dots', 'clusters']) {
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
    : liveError
      ? `Ошибка погоды · городов: ${cities.length}`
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

      <div className="map-hint"><span aria-hidden="true">✥</span> Цветные пятна — температура · клик по точке — детали</div>
      <div className="map-attribution">Карта © OpenStreetMap · OpenFreeMap · Погода © Open-Meteo</div>
    </main>
  )
}

export default App
