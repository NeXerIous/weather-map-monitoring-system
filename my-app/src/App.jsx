import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import './App.css'
import { API_BASE_URL } from './api/client.js'
import { fetchIconTemperature, fetchPointForecast, iconForecastQuery } from './api/weather.js'
import AccountPanel from './components/AccountPanel.jsx'
import AlertsPanel from './components/AlertsPanel.jsx'
import AlertToast from './components/AlertToast.jsx'
import CityList from './components/CityList.jsx'
import LayerSwitcher from './components/LayerSwitcher.jsx'
import MapPanelHeader from './components/MapPanelHeader.jsx'
import MapToolbar from './components/MapToolbar.jsx'
import PreparationStatus from './components/PreparationStatus.jsx'
import RateBadge from './components/RateBadge.jsx'
import WeatherPopup from './components/WeatherPopup.jsx'
import useBrowserLocation from './hooks/useBrowserLocation.js'
import { useCities } from './hooks/useCities.js'
import { useAlerts } from './hooks/useAlerts.js'
import { useSession } from './hooks/useSession.js'
import { useForecastMetadata } from './hooks/useForecastMetadata.js'
import { defaultFrameIndex, forecastTimestamp } from './lib/forecastTime.js'
import { DEFAULT_WEATHER_LAYER } from './lib/weatherLayers.js'
import { resolveCountry } from './map/countries.js'
import { navigateToLocation, revealLocationAbovePanel } from './map/locationCamera.js'
import { findSettlementAt, prepareSettlementLayers } from './map/mapSettlements.js'
import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM, readMapView, saveMapView } from './map/mapViewStorage.js'
import TimeSlider from './components/TimeSlider.jsx'

setWorkerUrl(workerUrl)

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
const MAP_START_TIMEOUT_MS = 15_000
const EMPTY_GEOJSON = { type: 'FeatureCollection', features: [] }
const UNCLUSTERED_FILTER = ['!', ['has', 'point_count']]
const MAX_TILE_ZOOM = 8
const WORLD_MAX_ZOOM = 6
const ICON_MIN_ZOOM = 4
const PRECACHED_LAYERS = ['temperature', 'wind']
const EMPTY_TIMES = []

// URL-шаблон XYZ-тайлов серверного рендера выбранного слоя
function tilesUrlFor(layer) {
  return `${API_BASE_URL}/forecast/tiles/${layer}/{z}/{x}/{y}.png`
}

function worldUrlFor(layer, hour, snapshotId) {
  const query = snapshotId ? `?snapshot=${encodeURIComponent(snapshotId)}` : ''
  return `${API_BASE_URL}/forecast/world/${layer}/${String(hour).padStart(2, '0')}.png${query}`
}

function iconTilesUrlFor(frame) {
  return `${API_BASE_URL}/forecast/icon-eu/temperature/{z}/{x}/{y}.png?${iconForecastQuery(frame)}`
}

function normalizedLongitude(longitude) {
  return ((longitude + 180) % 360 + 360) % 360 - 180
}

function containsPoint(bounds, [longitude, latitude]) {
  if (!bounds) return false

  const [west, south, east, north] = bounds
  const lon = normalizedLongitude(longitude)
  return lon >= west && lon <= east && latitude >= south && latitude <= north
}

function selectedIndex(times, selectedTime, now) {
  const index = times.indexOf(selectedTime)
  return index < 0 ? defaultFrameIndex(times, now) : index
}

function App() {
  const mapContainer = useRef(null)
  const mapInstance = useRef(null)
  const citiesSourceRef = useRef(null)
  const pendingCitiesRef = useRef(EMPTY_GEOJSON)
  const forecastPanelRef = useRef(null)
  const activeForecastRef = useRef(null)
  const accountActions = useRef(null)
  const accountReturnPanel = useRef(null)
  const accountButtonRef = useRef(null)
  const alertsButtonRef = useRef(null)
  const placesButtonRef = useRef(null)
  const locationButtonRef = useRef(null)
  const locationReturnPanel = useRef(null)
  const diagnosticsButtonRef = useRef(null)
  const openWeatherPopupRef = useRef(null)
  const appliedTileUrl = useRef(null)
  const appliedWorldUrls = useRef({})
  const weatherLayerAnchor = useRef('cities-halo')
  const choosingLocationRef = useRef(false)
  const [initialView] = useState(readMapView)
  const [mapCenter, setMapCenter] = useState(initialView.center)
  const [mapZoom, setMapZoom] = useState(initialView.zoom)
  const [mapStatus, setMapStatus] = useState('loading')
  const [mapAttempt, setMapAttempt] = useState(0)
  const mapReady = mapStatus === 'ready'
  const [choosingLocation, setChoosingLocation] = useState(false)
  const [sidePanel, setSidePanel] = useState(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [savedHome, setHomeTarget] = useState(null)
  const [weatherParam, setWeatherParam] = useState(initialView.weatherLayer)
  const [selectedWorldTime, setSelectedWorldTime] = useState(null)
  const [selectedIconTime, setSelectedIconTime] = useState(null)
  const [now, setNow] = useState(Date.now)
  const openLocalForecast = useCallback((coordinates) => {
    const map = mapInstance.current
    if (!map) return

    map.jumpTo({ center: coordinates, zoom: Math.max(map.getZoom(), 10) })
    openWeatherPopupRef.current?.({
      type: 'Feature',
      geometry: { type: 'Point', coordinates },
      properties: { name: 'Моё местоположение' },
    }, 'live')
  }, [])
  const showInitialLocation = useCallback(() => setSidePanel('location'), [])
  const { feedback: locationFeedback, requestLocation, cancelLocation } = useBrowserLocation({
    ready: mapReady,
    onInitialRequest: showInitialLocation,
    onLocate: openLocalForecast,
  })
  const { data: worldMeta } = useForecastMetadata('/forecast/world/meta.json')
  const { ready: iconMetaReady, data: iconMeta } = useForecastMetadata('/forecast/icon-eu/meta.json')
  const { token, user, restoring, signIn, signOut, setAlertSoundEnabled } = useSession()
  const alertsVisible = !searchOpen && Boolean(user) && sidePanel === 'alerts'
  const onAlertSoundChanged = useCallback((enabled) => setAlertSoundEnabled(token, enabled), [setAlertSoundEnabled, token])
  const inbox = useAlerts(token, {
    open: alertsVisible,
    soundEnabled: Boolean(user?.alertSoundEnabled),
    onSoundChanged: onAlertSoundChanged,
  })
  const homeTarget = token && savedHome?.token === token ? savedHome : null

  const worldTimes = worldMeta?.hours ?? EMPTY_TIMES
  const iconTimes = iconMeta?.frames?.map(({ validTime }) => validTime) ?? EMPTY_TIMES
  const worldHour = selectedIndex(worldTimes, selectedWorldTime, now)
  const iconHour = selectedIndex(iconTimes, selectedIconTime, now)
  const iconValidTime = iconTimes[iconHour]
  const iconRunTime = iconMeta?.runTime
  const useIcon = weatherParam === 'temperature' && mapZoom >= ICON_MIN_ZOOM
    && Boolean(iconValidTime) && containsPoint(iconMeta.bounds, mapCenter)
  const useWorld = !useIcon && mapZoom <= WORLD_MAX_ZOOM
    && worldTimes.length > 0 && worldMeta?.layers?.includes(weatherParam)
  const worldTileUrl = useWorld ? worldUrlFor(weatherParam, worldHour, worldMeta.snapshotId) : null
  const tileUrl = useIcon
    ? iconTilesUrlFor({ validTime: iconValidTime, runTime: iconRunTime })
    : tilesUrlFor(weatherParam)
  const showTiles = !useWorld && (weatherParam !== 'temperature' || iconMetaReady)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (mapReady) saveMapView(mapCenter, mapZoom, weatherParam)
  }, [mapReady, mapCenter, mapZoom, weatherParam])

  // Данные городов обновляют слой карты напрямую, в обход ререндеров React
  const applyCitiesGeojson = useCallback((geojson) => {
    pendingCitiesRef.current = geojson
    citiesSourceRef.current?.setData(geojson)
  }, [])

  const { cities, status, error, reload, save, remove, setAlertsEnabled } = useCities(token, applyCitiesGeojson)

  const removeSavedCity = useCallback(async (id, requestingForecast) => {
    await remove(id)
    if (accountActions.current?.token !== token) return
    const forecast = activeForecastRef.current
    if (forecast?.savedCityId === id) forecast.close(forecast === requestingForecast)
  }, [remove, token])

  const openAccount = useCallback((fromPanel) => {
    cancelLocation()
    choosingLocationRef.current = false
    setChoosingLocation(false)
    setSearchOpen(false)
    accountReturnPanel.current = fromPanel
    setSidePanel('account')
  }, [cancelLocation])

  const closeAccount = useCallback(() => {
    const previous = accountReturnPanel.current
    setSidePanel(previous === 'forecast' && !activeForecastRef.current ? null : previous)
    accountButtonRef.current?.focus()
  }, [])

  useLayoutEffect(() => {
    accountActions.current = { token, save, removeSavedCity, setAlertsEnabled }
    const forecast = activeForecastRef.current
    // Карточка прогноза отрисовывается отдельным React root.
    queueMicrotask(() => {
      if (activeForecastRef.current === forecast) forecast?.refreshAccount()
    })
  }, [token, save, removeSavedCity, setAlertsEnabled])

  useEffect(() => {
    const map = mapInstance.current

    if (!map || !mapReady) return

    if (showTiles && appliedTileUrl.current !== tileUrl) {
      map.getSource('weather-tiles').setTiles([tileUrl])
      appliedTileUrl.current = tileUrl
    }

    if (worldTileUrl && appliedWorldUrls.current[weatherParam] !== worldTileUrl) {
      const sourceId = `world-${weatherParam}`
      const source = map.getSource(sourceId)

      if (source) {
        source.updateImage({ url: worldTileUrl })
      } else {
        map.addSource(sourceId, {
          type: 'image',
          url: worldTileUrl,
          coordinates: [[-180, 85.051129], [180, 85.051129], [180, -85.051129], [-180, -85.051129]],
        })
        map.addLayer({
          id: `${sourceId}-layer`,
          type: 'raster',
          source: sourceId,
          paint: { 'raster-opacity': 0.55, 'raster-fade-duration': 0 },
        }, weatherLayerAnchor.current)
      }

      appliedWorldUrls.current[weatherParam] = worldTileUrl
    }

    map.setLayoutProperty('weather-tiles-layer', 'visibility', showTiles ? 'visible' : 'none')

    for (const layer of PRECACHED_LAYERS) {
      const layerId = `world-${layer}-layer`
      if (map.getLayer(layerId)) {
        map.setLayoutProperty(layerId, 'visibility', useWorld && weatherParam === layer ? 'visible' : 'none')
      }
    }
  }, [weatherParam, useWorld, showTiles, tileUrl, worldTileUrl, mapReady])

  useEffect(() => {
    const frame = useIcon ? { validTime: iconValidTime, runTime: iconRunTime } : null
    activeForecastRef.current?.refreshMapTemperature(frame)
  }, [useIcon, iconValidTime, iconRunTime])

  // Сохранённый город можно удалить, город с карты или из поиска — сохранить.
  // У произвольной точки карты нет данных города для сохранения.
  const openWeatherPopup = useCallback((selectedFeature, mode, place = null, returnPanel = null) => {
    const map = mapInstance.current
    const panel = forecastPanelRef.current
    if (!map || !panel) return

    // У маркера MapLibre geometry доступна через геттер и теряется при копировании через spread.
    const feature = mode === 'saved'
      ? pendingCitiesRef.current.features.find((city) => city.properties.id === selectedFeature.properties.id)
      : selectedFeature
    if (!feature) return

    cancelLocation()
    activeForecastRef.current?.close()
    setSearchOpen(false)

    if (mode === 'saved') {
      setHomeTarget({
        token: accountActions.current?.token,
        name: feature.properties.name,
        center: feature.geometry.coordinates,
      })
    }

    const container = document.createElement('div')
    panel.append(container)
    const root = createRoot(container)
    const pin = document.createElement('div')
    pin.className = 'forecast-pin'
    pin.setAttribute('aria-hidden', 'true')
    const marker = new Marker({ element: pin })
      .setLngLat(feature.geometry.coordinates)
      .addTo(map)

    let closed = false
    let currentWeather = null
    let activeFeature = feature
    let activeMode = mode
    let ownerToken = accountActions.current?.token
    let locationScope = 'place'
    let country = null
    let weatherLoading = true
    let weatherError = null
    let savePending = false
    let alertsPending = false
    let saveErrorMessage = null
    let mapReading = null
    let mapReadingPending = false
    let mapReadingError = null
    let activeFrame
    let readingRequest
    let weatherRequest

    function revealMarker() {
      if (!closed && locationScope === 'place') {
        revealLocationAbovePanel(map, panel, activeFeature.geometry.coordinates)
      }
    }

    const panelObserver = new ResizeObserver(() => {
      if (closed) return
      map.off('moveend', revealMarker)
      if (map.isMoving()) map.once('moveend', revealMarker)
      else revealMarker()
    })
    panelObserver.observe(panel)

    function close(returnToPanel = false) {
      if (closed) return
      closed = true
      readingRequest?.abort()
      weatherRequest?.abort()
      panelObserver.disconnect()
      map.off('moveend', revealMarker)
      root.unmount()
      container.remove()
      marker.remove()
      activeForecastRef.current = null
      const nextPanel = returnToPanel ? returnPanel : null
      setSidePanel((panel) => panel === 'forecast' ? nextPanel : panel)
    }

    function dismiss() {
      close(true)
      if (returnPanel === 'places') placesButtonRef.current?.focus()
      if (returnPanel === 'alerts') alertsButtonRef.current?.focus()
    }

    const renderPopup = () => {
      if (closed) return

      root.render(
        <WeatherPopup
          feature={activeFeature}
          countryName={country?.name}
          locationScope={locationScope}
          onNavigate={selectLocationScope}
          weather={currentWeather}
          loading={weatherLoading}
          error={weatherError}
          mapReading={mapReading}
          mapReadingPending={mapReadingPending}
          mapReadingError={mapReadingError}
          saving={savePending}
          saveError={saveErrorMessage}
          onRetry={loadPointForecast}
          onClose={dismiss}
          onRemove={activeMode === 'saved' ? startRemove : undefined}
          onSave={activeMode === 'preview' && accountActions.current?.token ? startSave : undefined}
          onSignIn={activeMode === 'preview' && !accountActions.current?.token ? () => openAccount('forecast') : undefined}
          onToggleAlerts={activeMode === 'saved' ? changeAlertSubscription : undefined}
          alertsPending={alertsPending}
        />
      )
    }

    async function startSave() {
      const actions = accountActions.current
      if (savePending || !place || !actions?.token) return

      savePending = true
      saveErrorMessage = null
      renderPopup()

      try {
        const createdCity = await actions.save({
          ...place,
          country: place.country ?? country?.name,
          countryCode: place.countryCode ?? country?.code,
        })
        if (closed || actions.token !== accountActions.current.token) return

        activeFeature = {
          ...feature,
          properties: {
            ...feature.properties,
            id: createdCity.id,
            country: createdCity.country,
            countryCode: createdCity.countryCode,
            alertsEnabled: createdCity.alertsEnabled,
          },
        }
        activeMode = 'saved'
        ownerToken = actions.token
        setHomeTarget({ token: ownerToken, name: place.name, center: feature.geometry.coordinates })
      } catch (saveError) {
        saveErrorMessage = saveError.message
      } finally {
        savePending = false
        renderPopup()
      }
    }

    async function startRemove() {
      if (savePending || alertsPending) return

      savePending = true
      saveErrorMessage = null
      renderPopup()

      try {
        await accountActions.current.removeSavedCity(activeFeature.properties.id, activeForecastRef.current)
      } catch (removeError) {
        saveErrorMessage = removeError.message
      } finally {
        savePending = false
        renderPopup()
      }
    }

    async function changeAlertSubscription(enabled) {
      if (alertsPending || savePending) return
      alertsPending = true
      saveErrorMessage = null
      renderPopup()
      try {
        const alertsEnabled = await accountActions.current.setAlertsEnabled(activeFeature.properties.id, enabled)
        activeFeature = { ...activeFeature, properties: { ...activeFeature.properties, alertsEnabled } }
      } catch (subscriptionError) {
        saveErrorMessage = subscriptionError.message
      } finally {
        alertsPending = false
        renderPopup()
      }
    }

    const [lng, latitude] = feature.geometry.coordinates
    const longitude = normalizedLongitude(lng)

    function selectLocationScope(scope) {
      if (scope === 'country' && !country) return

      locationScope = scope
      // Рассчитываем видимую область после того, как карточка свернулась или раскрылась.
      flushSync(renderPopup)
      navigateToLocation(map, panel, scope, feature.geometry.coordinates, country)
    }

    async function loadPointForecast() {
      if (closed || weatherRequest) return

      const request = new AbortController()
      weatherRequest = request
      weatherLoading = true
      weatherError = null
      renderPopup()

      try {
        currentWeather = await fetchPointForecast(latitude, longitude, request.signal)
      } catch (fetchError) {
        if (!request.signal.aborted) weatherError = fetchError.message
      } finally {
        weatherRequest = null
        weatherLoading = false
        renderPopup()
      }
    }

    async function refreshMapTemperature(nextFrame) {
      if (closed || (activeFrame !== undefined
        && activeFrame?.validTime === nextFrame?.validTime
        && activeFrame?.runTime === nextFrame?.runTime)) return

      activeFrame = nextFrame
      readingRequest?.abort()
      mapReading = null
      mapReadingError = null
      mapReadingPending = Boolean(nextFrame)
      renderPopup()
      if (!nextFrame) return

      const requestController = new AbortController()
      readingRequest = requestController

      try {
        const reading = await fetchIconTemperature(latitude, longitude, nextFrame, requestController.signal)
        if (!requestController.signal.aborted) mapReading = reading
      } catch (readingError) {
        if (!requestController.signal.aborted) mapReadingError = readingError.message
      } finally {
        if (!requestController.signal.aborted) {
          mapReadingPending = false
          renderPopup()
        }
      }
    }

    activeForecastRef.current = {
      close,
      dismiss,
      refreshMapTemperature,
      refreshAccount() {
        if (activeMode === 'saved' && ownerToken !== accountActions.current.token) close()
        else renderPopup()
      },
      get savedCityId() {
        return activeMode === 'saved' ? activeFeature.properties.id : undefined
      },
    }
    panel.scrollTop = 0
    setSidePanel('forecast')
    refreshMapTemperature(useIcon ? { validTime: iconValidTime, runTime: iconRunTime } : null)

    resolveCountry([longitude, latitude], feature.properties.countryCode)
      .then((resolvedCountry) => {
        country = resolvedCountry
        renderPopup()
      })
      .catch(() => {
        // Если файл границ не загрузился, остаются переходы к миру и месту.
      })
    loadPointForecast()
  }, [cancelLocation, useIcon, iconValidTime, iconRunTime, openAccount])

  // Свежие версии колбэков для обработчиков карты (эффект карты стабилен)
  useEffect(() => {
    openWeatherPopupRef.current = openWeatherPopup
  }, [openWeatherPopup])

  useEffect(() => {
    if (!mapContainer.current) return

    let map
    try {
      map = new Map({
        container: mapContainer.current,
        style: MAP_STYLE,
        center: initialView.center,
        zoom: initialView.zoom,
        attributionControl: false,
      })
    } catch {
      const failure = setTimeout(() => setMapStatus('error'), 0)
      return () => clearTimeout(failure)
    }

    mapInstance.current = map

    if (import.meta.env.DEV) {
      window.__map = map // отладочный доступ в dev-режиме
    }
    map.addControl(new NavigationControl({ showCompass: true }), 'top-right')
    map.on('moveend', () => {
      if (mapInstance.current !== map) return

      const center = map.getCenter()
      setMapCenter([normalizedLongitude(center.lng), center.lat])
      setMapZoom(map.getZoom())
    })

    function disposeMap() {
      clearTimeout(startupTimeout)
      if (mapInstance.current !== map) return

      map.off('error', handleStartupError)
      activeForecastRef.current?.close()
      mapInstance.current = null
      citiesSourceRef.current = null
      appliedTileUrl.current = null
      appliedWorldUrls.current = {}
      if (import.meta.env.DEV && window.__map === map) delete window.__map
      map.remove()
    }

    function failStartup() {
      disposeMap()
      setMapStatus('error')
    }

    function handleStartupError() {
      // Ошибка отдельного тайла при загруженном стиле не останавливает карту.
      if (!map.getStyle()) failStartup()
    }

    const startupTimeout = setTimeout(failStartup, MAP_START_TIMEOUT_MS)
    map.on('error', handleStartupError)

    map.once('load', () => {
      clearTimeout(startupTimeout)
      map.off('error', handleStartupError)

      const firstLabel = map.getStyle().layers.find((layer) => layer.type === 'symbol' && layer.layout?.['text-field'])
      weatherLayerAnchor.current = firstLabel?.id ?? 'cities-halo'
      const settlementLayers = prepareSettlementLayers(map)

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

      map.addSource('weather-tiles', {
        type: 'raster',
        tiles: [tilesUrlFor(DEFAULT_WEATHER_LAYER)],
        tileSize: 256,
        minzoom: 0,
        maxzoom: MAX_TILE_ZOOM,
      })
      appliedTileUrl.current = tilesUrlFor(DEFAULT_WEATHER_LAYER)
      map.addLayer({
        id: 'weather-tiles-layer',
        type: 'raster',
        source: 'weather-tiles',
        layout: { visibility: 'none' },
        paint: {
          'raster-opacity': 0.55,
          'raster-fade-duration': 0,
        },
      }, weatherLayerAnchor.current)

      map.on('click', (event) => {
        const [cityMarker] = map.queryRenderedFeatures(event.point, { layers: ['cities-dot', 'clusters'] })
        const choosingLocation = choosingLocationRef.current

        if (choosingLocation) {
          choosingLocationRef.current = false
          setChoosingLocation(false)
        }

        if (cityMarker?.layer.id === 'clusters' && !choosingLocation) {
          map.getSource('cities')
            .getClusterExpansionZoom(cityMarker.properties.cluster_id)
            .then((zoom) => map.easeTo({ center: cityMarker.geometry.coordinates, zoom }))
          return
        }

        if (cityMarker?.layer.id === 'cities-dot') {
          if (choosingLocation) map.jumpTo({ center: cityMarker.geometry.coordinates })
          openWeatherPopupRef.current?.(cityMarker, 'saved')
          return
        }

        const settlement = findSettlementAt(map, event.point, settlementLayers)
        const coordinates = settlement?.coordinates ?? [event.lngLat.lng, event.lngLat.lat]
        const [longitude, latitude] = coordinates
        const place = settlement && {
          name: settlement.name,
          longitude: normalizedLongitude(longitude),
          latitude,
        }

        if (choosingLocation) map.jumpTo({ center: coordinates })

        openWeatherPopupRef.current?.({
          type: 'Feature',
          geometry: { type: 'Point', coordinates },
          properties: {
            name: settlement?.name ?? (choosingLocation ? 'Выбранное место' : 'Точка на карте'),
          },
        }, place ? 'preview' : 'live', place)
      })
      for (const layerId of ['cities-dot', 'clusters', ...settlementLayers]) {
        map.on('mouseenter', layerId, () => {
          map.getCanvas().style.cursor = 'pointer'
        })
        map.on('mouseleave', layerId, () => {
          map.getCanvas().style.cursor = ''
        })
      }

      setMapStatus('ready')
    })

    return disposeMap
  }, [initialView, mapAttempt])

  function retryMap() {
    setMapStatus('loading')
    setMapAttempt((attempt) => attempt + 1)
  }

  const handleCitySelect = useCallback((feature) => {
    const map = mapInstance.current

    if (!map) return

    map.flyTo({
      center: feature.geometry.coordinates,
      zoom: Math.max(map.getZoom(), 9),
    })
    openWeatherPopupRef.current?.(feature, 'saved', null, 'places')
  }, [])

  function getAlertCity(alert) {
    const savedCity = pendingCitiesRef.current.features.find((city) => city.properties.id === alert.cityId)
    if (savedCity) return { feature: savedCity, mode: 'saved' }
    if (!Number.isFinite(alert.longitude) || !Number.isFinite(alert.latitude)) return null

    return {
      feature: {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [alert.longitude, alert.latitude] },
        properties: { name: alert.cityName, countryCode: alert.countryCode },
      },
      mode: 'live',
    }
  }

  function canShowAlertCity(alert) {
    return mapReady && Boolean(getAlertCity(alert))
  }

  function showAlertCity(alert) {
    const city = getAlertCity(alert)
    const map = mapInstance.current
    if (!mapReady || !map || !city) return

    inbox.clearNotice()
    map.flyTo({ center: city.feature.geometry.coordinates, zoom: Math.max(map.getZoom(), 9) })
    openWeatherPopupRef.current?.(city.feature, city.mode, null, 'alerts')
  }

  // Выбор города из поиска: перелёт + превью-попап с кнопкой сохранения
  const handlePlaceSelect = useCallback((place) => {
    const map = mapInstance.current

    if (!map) return

    choosingLocationRef.current = false
    setChoosingLocation(false)
    const center = [place.longitude, place.latitude]

    map.flyTo({ center, zoom: Math.max(map.getZoom(), 10) })
    openWeatherPopupRef.current?.({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: center },
      properties: {
        name: place.name,
        admin1: place.admin1,
        country: place.country,
        countryCode: place.countryCode,
      },
    }, 'preview', place)
  }, [])

  function returnHome() {
    const map = mapInstance.current

    if (!map) return

    map.flyTo({
      center: homeTarget?.center ?? DEFAULT_MAP_CENTER,
      zoom: homeTarget ? 10 : DEFAULT_MAP_ZOOM,
    })
  }

  function chooseLocationOnMap() {
    cancelLocation()
    setSidePanel(null)
    choosingLocationRef.current = true
    setChoosingLocation(true)
  }

  const cancelLocationChoice = useCallback(() => {
    choosingLocationRef.current = false
    setChoosingLocation(false)
  }, [])

  const restoreForecast = useCallback((buttonRef) => {
    // Временная панель не уничтожает уже загруженную карточку прогноза.
    setSidePanel(activeForecastRef.current ? 'forecast' : null)
    buttonRef?.current?.focus()
  }, [])

  const closePlaces = useCallback(() => restoreForecast(placesButtonRef), [restoreForecast])
  const closeDiagnostics = useCallback(() => restoreForecast(diagnosticsButtonRef), [restoreForecast])
  const closeAlerts = useCallback(() => restoreForecast(alertsButtonRef), [restoreForecast])

  const returnFromLocation = useCallback(() => {
    const previousPanel = locationReturnPanel.current
    const panel = previousPanel === 'forecast' && !activeForecastRef.current ? null : previousPanel
    setSidePanel(panel)
    locationButtonRef.current?.focus()
  }, [])

  const closeLocation = useCallback(() => {
    cancelLocation()
    returnFromLocation()
  }, [cancelLocation, returnFromLocation])

  const closeLocationChoice = useCallback(() => {
    cancelLocationChoice()
    returnFromLocation()
  }, [cancelLocationChoice, returnFromLocation])

  function togglePlaces() {
    if (sidePanel === 'places') {
      closePlaces()
      return
    }

    cancelLocation()
    cancelLocationChoice()
    setSearchOpen(false)
    setSidePanel('places')
    placesButtonRef.current?.focus()
  }

  function toggleAccount() {
    if (sidePanel === 'account') closeAccount()
    else openAccount(sidePanel)
  }

  async function signInAndReturn(credentials) {
    await signIn(credentials)
    const previous = accountReturnPanel.current
    const nextPanel = previous === 'forecast' && !activeForecastRef.current ? null : previous
    setSidePanel((panel) => panel === 'account' ? nextPanel : panel)
  }

  function openAlerts() {
    cancelLocation()
    cancelLocationChoice()
    setSearchOpen(false)
    inbox.clearNotice()
    setSidePanel('alerts')
    alertsButtonRef.current?.focus()
  }

  function toggleLocation() {
    if (sidePanel === 'location') {
      closeLocation()
      return
    }

    if (choosingLocation) {
      closeLocationChoice()
      return
    }

    locationReturnPanel.current = sidePanel
    setSearchOpen(false)
    setSidePanel('location')
    requestLocation()
  }

  function toggleDiagnostics() {
    if (sidePanel === 'diagnostics') {
      closeDiagnostics()
      return
    }

    cancelLocation()
    cancelLocationChoice()
    setSearchOpen(false)
    setSidePanel('diagnostics')
  }

  const changeSearchVisibility = useCallback((open) => {
    setSearchOpen(open)
    if (!open) return

    cancelLocation()
    const previousPanel = locationReturnPanel.current
    const panelBeforeLocation = previousPanel === 'forecast' && !activeForecastRef.current ? null : previousPanel
    setSidePanel((panel) => panel === 'location' ? panelBeforeLocation : panel)
  }, [cancelLocation])

  useEffect(() => {
    function dismissOverlay(event) {
      if (event.key !== 'Escape' || event.defaultPrevented || searchOpen) return

      if (sidePanel === 'places') closePlaces()
      else if (sidePanel === 'account') closeAccount()
      else if (sidePanel === 'alerts') closeAlerts()
      else if (sidePanel === 'location') closeLocation()
      else if (sidePanel === 'diagnostics') closeDiagnostics()
      else if (sidePanel === 'forecast') activeForecastRef.current?.dismiss()
      else if (choosingLocation) closeLocationChoice()
    }

    document.addEventListener('keydown', dismissOverlay)
    return () => document.removeEventListener('keydown', dismissOverlay)
  }, [choosingLocation, closeAccount, closeAlerts, closeDiagnostics, closeLocation, closeLocationChoice, closePlaces, searchOpen, sidePanel])

  const placesVisible = !searchOpen && sidePanel === 'places'
  const forecastVisible = !searchOpen && sidePanel === 'forecast'
  const locationVisible = !searchOpen && sidePanel === 'location'
  const diagnosticsVisible = !searchOpen && sidePanel === 'diagnostics'
  const accountVisible = !searchOpen && sidePanel === 'account'
  const timeline = useIcon
    ? { times: iconTimes, index: iconHour, selectTime: setSelectedIconTime }
    : { times: useWorld ? worldTimes : EMPTY_TIMES, index: worldHour, selectTime: setSelectedWorldTime }
  const lastFrame = forecastTimestamp(timeline.times.at(-1))
  const isArchive = lastFrame + 3_600_000 <= now

  return (
    <main className={`map-app${searchOpen ? ' is-searching' : ''}`}>
      <div ref={mapContainer} className={`map-canvas${choosingLocation ? ' is-picking' : ''}`} aria-label="Интерактивная карта погоды" />
      <MapToolbar
        mapReady={mapReady}
        placesOpen={placesVisible}
        placesButtonRef={placesButtonRef}
        onTogglePlaces={togglePlaces}
        searchOpen={searchOpen}
        onSearchOpenChange={changeSearchVisibility}
        onSelectPlace={handlePlaceSelect}
        locationOpen={locationVisible}
        locationButtonRef={locationButtonRef}
        onToggleLocation={toggleLocation}
        accountOpen={accountVisible}
        accountButtonRef={accountButtonRef}
        onToggleAccount={toggleAccount}
        signedIn={Boolean(user)}
        alertsOpen={alertsVisible}
        alertsButtonRef={alertsButtonRef}
        unreadAlerts={inbox.unread}
        onToggleAlerts={alertsVisible ? closeAlerts : openAlerts}
      />

      {!mapReady && !sidePanel && !searchOpen && (
        <div className="map-status">
          <span role="status">{mapStatus === 'error' ? 'Не удалось загрузить карту.' : 'Загружаем карту…'}</span>
          {mapStatus === 'error' && <button type="button" onClick={retryMap}>Повторить</button>}
        </div>
      )}
      {choosingLocation && !searchOpen && (
        <div className="map-pick-notice">
          <span role="status">Нажми на нужную точку карты</span>
          <button type="button" onClick={closeLocationChoice}>Отмена</button>
        </div>
      )}

      {mapReady && (
        <button
          className="map-home-button"
          type="button"
          onClick={returnHome}
          title={homeTarget ? `Вернуться в ${homeTarget.name}` : 'Начальный вид'}
          aria-label={homeTarget ? `Вернуться в ${homeTarget.name}` : 'Начальный вид'}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="m3 11 9-7 9 7M6 9v11h12V9M10 20v-6h4v6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      {import.meta.env.DEV && (
        <button
          type="button"
          className="map-diagnostics-button"
          ref={diagnosticsButtonRef}
          aria-controls="map-diagnostics"
          aria-expanded={diagnosticsVisible}
          onClick={toggleDiagnostics}
          hidden={searchOpen}
        >
          Диагностика
        </button>
      )}

      <div className="map-overlays">
        <aside className="map-side-panel locate-feedback" id="location-panel" aria-label="Моё местоположение" hidden={!locationVisible}>
          <MapPanelHeader title="Моё местоположение" closeLabel="Закрыть окно местоположения" onClose={closeLocation} />
          {locationFeedback && (
            <div className={`location-content${locationFeedback.kind === 'error' ? ' locate-error' : ''}`}>
              <p role="status">{locationFeedback.text}</p>
              <div className="location-actions">
                <button className="locate-fallback" type="button" onClick={chooseLocationOnMap}>Выбрать на карте</button>
                {locationFeedback.kind === 'error' && (
                  <button type="button" onClick={() => requestLocation()}>Повторить поиск</button>
                )}
              </div>
            </div>
          )}
        </aside>
        {import.meta.env.DEV && (
          <aside className="map-side-panel" id="map-diagnostics" aria-label="Диагностика" hidden={!diagnosticsVisible}>
            <MapPanelHeader title="Диагностика" closeLabel="Закрыть диагностику" onClose={closeDiagnostics} />
            {diagnosticsVisible && (
              <div className="map-diagnostics-panel">
                <PreparationStatus />
                <RateBadge />
              </div>
            )}
          </aside>
        )}
        <aside className="map-side-panel" id="saved-places" aria-label="Сохранённые города" hidden={!placesVisible}>
          <CityList
            cities={cities}
            status={restoring ? 'loading' : status}
            error={error}
            onSelect={handleCitySelect}
            onRemove={removeSavedCity}
            onReload={reload}
            onClose={closePlaces}
            onSignIn={() => openAccount('places')}
          />
        </aside>
        <aside className="map-side-panel" id="account-panel" aria-label="Аккаунт" hidden={!accountVisible}>
          <AccountPanel
            user={user}
            restoring={restoring}
            cities={cities}
            citiesStatus={status}
            inbox={inbox}
            onOpenPlaces={mapReady ? togglePlaces : undefined}
            onOpenAlerts={openAlerts}
            onSignIn={signInAndReturn}
            onSignOut={signOut}
            onClose={closeAccount}
          />
        </aside>
        {user && (
          <aside className="map-side-panel" id="alerts-panel" aria-label="Погодные алерты" hidden={!alertsVisible}>
            <AlertsPanel inbox={inbox} onClose={closeAlerts} canShowCity={canShowAlertCity} onShowCity={showAlertCity} />
          </aside>
        )}
        <aside className="map-side-panel forecast-panel" ref={forecastPanelRef} aria-label="Прогноз выбранного места" hidden={!forecastVisible} />
        {!alertsVisible && !searchOpen && !choosingLocation && (
          <AlertToast
            alert={inbox.notice}
            fading={inbox.noticeFading}
            onOpen={openAlerts}
            onClose={inbox.clearNotice}
            onHoldChange={inbox.setNoticeHold}
          />
        )}
        <section className="forecast-dock" aria-label="Слои и время прогноза">
          <LayerSwitcher active={weatherParam} onChange={setWeatherParam} />
          <TimeSlider
            times={timeline.times}
            index={timeline.index}
            source={useIcon ? 'ICON-EU · DWD' : 'Open-Meteo'}
            archived={isArchive}
            currentWeather={mapReady && showTiles && !useIcon}
            onChange={(index) => timeline.selectTime(timeline.times[index])}
          />
        </section>
      </div>
      <div className="map-attribution">
        © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
        {' · '}<a href="https://openfreemap.org/">OpenFreeMap</a>
        {' · '}{useIcon ? 'DWD' : 'Open-Meteo'}
      </div>
    </main>
  )
}

export default App
