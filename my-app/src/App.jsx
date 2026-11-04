import { useCallback, useEffect, useRef, useState } from 'react'
import { AttributionControl, Map, NavigationControl, Popup, setWorkerUrl } from 'maplibre-gl'
import { createRoot } from 'react-dom/client'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import './App.css'
import { fetchPointForecast } from './api/weather.js'
import CityList from './components/CityList.jsx'
import WeatherPopup from './components/WeatherPopup.jsx'
import { useCities } from './hooks/useCities.js'

setWorkerUrl(workerUrl)

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const INITIAL_CENTER = [25.817, 53.591]
const EMPTY_GEOJSON = { type: 'FeatureCollection', features: [] }

function App() {
  const mapContainer = useRef(null)
  const mapInstance = useRef(null)
  const citiesSourceRef = useRef(null)
  const pendingGeojsonRef = useRef(EMPTY_GEOJSON)
  const popupRef = useRef(null)
  const openCityPopupRef = useRef(null)
  const removeFromPopupRef = useRef(null)
  const [mapCenter, setMapCenter] = useState(INITIAL_CENTER)
  const [mapReady, setMapReady] = useState(false)

  // Данные городов обновляют слой карты напрямую, в обход ререндеров React
  const applyGeojson = useCallback((geojson) => {
    pendingGeojsonRef.current = geojson
    citiesSourceRef.current?.setData(geojson)
  }, [])

  const { cities, status, error, reload, remove } = useCities(applyGeojson)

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

  const openCityPopup = useCallback((feature) => {
    if (!mapInstance.current) return

    popupRef.current?.popup.remove()

    const container = document.createElement('div')
    const root = createRoot(container)
    const popup = new Popup({ closeButton: true, maxWidth: '300px' })
      .setLngLat(feature.geometry.coordinates)
      .setDOMContent(container)
      .addTo(mapInstance.current)

    popupRef.current = { popup, root }

    popup.on('close', () => {
      root.unmount()

      if (popupRef.current?.popup === popup) {
        popupRef.current = null
      }
    })

    root.render(
      <WeatherPopup
        feature={feature}
        loading
        onRemove={() => removeFromPopup(feature)}
      />
    )

    const [longitude, latitude] = feature.geometry.coordinates

    fetchPointForecast(latitude, longitude)
      .then((weather) => root.render(
        <WeatherPopup
          feature={feature}
          weather={weather}
          onRemove={() => removeFromPopup(feature)}
        />
      ))
      .catch((fetchError) => root.render(
        <WeatherPopup
          feature={feature}
          error={fetchError.message}
          onRemove={() => removeFromPopup(feature)}
        />
      ))
  }, [removeFromPopup])

  // Свежие версии колбэков для обработчиков карты (эффект карты стабилен)
  useEffect(() => {
    openCityPopupRef.current = openCityPopup
    removeFromPopupRef.current = removeFromPopup
  })

  useEffect(() => {
    if (!mapContainer.current) return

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

    map.once('load', () => {
      map.addSource('cities', { type: 'geojson', data: pendingGeojsonRef.current })
      citiesSourceRef.current = map.getSource('cities')

      map.addLayer({
        id: 'cities-halo',
        type: 'circle',
        source: 'cities',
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

      map.on('click', 'cities-dot', (event) => {
        const feature = event.features?.[0]

        if (feature) openCityPopupRef.current?.(feature)
      })
      map.on('mouseenter', 'cities-dot', () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', 'cities-dot', () => {
        map.getCanvas().style.cursor = ''
      })

      setMapReady(true)
    })

    return () => {
      popupRef.current?.popup.remove()
      map.remove()
      mapInstance.current = null
      citiesSourceRef.current = null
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
    openCityPopup(feature)
  }, [openCityPopup])

  function locateDefaultCity() {
    mapInstance.current?.flyTo({ center: INITIAL_CENTER, zoom: 10, essential: true })
  }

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
          {mapReady ? `Карта готова · городов: ${cities.length}` : 'Загрузка карты'}
        </div>
      </header>

      <CityList
        cities={cities}
        status={status}
        error={error}
        onSelect={handleCitySelect}
        onRemove={(id) => remove(id).catch(() => {})}
        onReload={reload}
      />

      <section className="map-card" aria-label="Информация о карте">
        <div className="card-eyebrow"><span className="eyebrow-line" /> ПОГОДНАЯ СТАНЦИЯ</div>
        <h1>Погода на карте</h1>
        <p>Сохраняйте города и смотрите в них живую погоду.</p>
        <div className="card-divider" />
        <div className="location-row">
          <span className="location-icon" aria-hidden="true">⌖</span>
          <span>
            <span className="location-label">Центр карты · широта, долгота</span>
            <strong>{mapCenter[1].toFixed(3)}°, {mapCenter[0].toFixed(3)}°</strong>
          </span>
          <span className="live-badge"><span /> КАРТА</span>
        </div>
        <button className="locate-button" type="button" onClick={locateDefaultCity}>
          <span aria-hidden="true">◎</span> Вернуться в начало
        </button>
      </section>

      <div className="map-hint"><span aria-hidden="true">✥</span> Нажмите на город, чтобы увидеть погоду</div>
      <div className="map-attribution">Карта © OpenStreetMap · OpenFreeMap · Погода © Open-Meteo</div>
    </main>
  )
}

export default App
