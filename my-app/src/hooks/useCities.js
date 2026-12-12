import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getCitiesGeoJSON, saveCity, deleteCity, updateCityAlerts } from '../api/weather.js'

const EMPTY_CITIES = []

export function useCities(token, onDataChange) {
  const [list, setList] = useState(null)
  const activeToken = useRef(token)
  const currentFeatures = useRef(EMPTY_CITIES)
  const loadVersion = useRef(0)

  useLayoutEffect(() => {
    activeToken.current = token
    currentFeatures.current = EMPTY_CITIES
    onDataChange({ type: 'FeatureCollection', features: EMPTY_CITIES })
  }, [token, onDataChange])

  const apply = useCallback((features) => {
    if (activeToken.current !== token) return

    currentFeatures.current = features
    onDataChange({ type: 'FeatureCollection', features })
    setList({ token, cities: features, status: 'ready', error: null })
  }, [token, onDataChange])

  const load = useCallback(async (signal) => {
    if (!token || activeToken.current !== token) return

    const version = ++loadVersion.current
    try {
      const { features } = await getCitiesGeoJSON(token, signal)
      if (!signal?.aborted && version === loadVersion.current) apply(features)
    } catch (error) {
      if (signal?.aborted || version !== loadVersion.current || activeToken.current !== token) return
      setList({ token, cities: currentFeatures.current, status: 'error', error: error.message })
    }
  }, [token, apply])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  const save = useCallback(async (place) => {
    const city = await saveCity(token, place)
    if (activeToken.current !== token) return city

    const { id, name, admin1, country, countryCode, longitude, latitude, alertsEnabled } = city
    const feature = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: { id, name, admin1, country, countryCode, alertsEnabled },
    }
    const features = [...currentFeatures.current.filter((entry) => entry.properties.id !== id), feature]
    features.sort((first, second) => first.properties.name.localeCompare(second.properties.name))
    apply(features)
    load()
    return city
  }, [token, apply, load])

  const remove = useCallback(async (id) => {
    try {
      await deleteCity(token, id)
    } catch (error) {
      if (error.status !== 404) throw error
    }
    if (activeToken.current !== token) return

    apply(currentFeatures.current.filter((city) => city.properties.id !== id))
    load()
  }, [token, apply, load])

  const setAlertsEnabled = useCallback(async (id, enabled) => {
    const { alertsEnabled } = await updateCityAlerts(token, id, enabled)
    if (activeToken.current !== token) return alertsEnabled

    apply(currentFeatures.current.map((city) => {
      if (city.properties.id !== id) return city
      return { ...city, properties: { ...city.properties, alertsEnabled } }
    }))
    load()
    return alertsEnabled
  }, [token, apply, load])

  const reload = useCallback(() => {
    if (!token) return
    setList({ token, cities: currentFeatures.current, status: 'loading', error: null })
    return load()
  }, [token, load])

  const visibleList = token && list?.token === token
    ? list
    : { cities: EMPTY_CITIES, status: token ? 'loading' : 'guest', error: null }

  return { ...visibleList, reload, save, remove, setAlertsEnabled }
}
