import { useEffect, useRef, useState } from 'react'
import { AttributionControl, Map, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import './App.css'

setWorkerUrl(workerUrl)

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const INITIAL_CENTER = [37.6173, 55.7558]

function App() {
  const mapContainer = useRef(null)
  const mapInstance = useRef(null)
  const [mapCenter, setMapCenter] = useState(INITIAL_CENTER)
  const [mapReady, setMapReady] = useState(false)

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
    map.once('load', () => setMapReady(true))

    return () => {
      map.remove()
      mapInstance.current = null
    }
  }, [])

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
          {mapReady ? 'Карта готова' : 'Загрузка карты'}
        </div>
      </header>

      <section className="map-card" aria-label="Информация о карте">
        <div className="card-eyebrow"><span className="eyebrow-line" /> ПОГОДНАЯ СТАНЦИЯ</div>
        <h1>Погода на карте</h1>
        <p>Перемещайте карту, чтобы изучать разные районы.</p>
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
          <span aria-hidden="true">◎</span> Вернуться к Москве
        </button>
      </section>

      <div className="map-hint"><span aria-hidden="true">✥</span> Перемещайте карту и изучайте районы</div>
      <div className="map-attribution">Карта © OpenStreetMap · OpenFreeMap</div>
    </main>
  )
}

export default App
