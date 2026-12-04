import { useCallback, useEffect, useRef, useState } from 'react'
import { getCitiesGeoJSON, saveCity, deleteCity } from '../api/weather.js'

// Данные городов живут вне React-ререндеров: карта обновляется через
// onDataChange(geojson) -> map.getSource('cities').setData(...),
// а в состоянии хранится только то, что нужно панелям.
export function useCities(onDataChange) {
  const [cities, setCities] = useState([])
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState(null)
  const onChangedRef = useRef(onDataChange)
  const currentFeatures = useRef([])
  const loadVersion = useRef(0)

  useEffect(() => {
    onChangedRef.current = onDataChange
  })

  const apply = useCallback((geojson) => {
    currentFeatures.current = geojson.features
    setCities(geojson.features)
    onChangedRef.current?.(geojson)
    setError(null)
    setStatus('ready')
  }, [])

  const load = useCallback((signal) => {
    const version = ++loadVersion.current

    return getCitiesGeoJSON(signal).then(
      (geojson) => {
        if (!signal?.aborted && version === loadVersion.current) apply(geojson)
      },
      (loadError) => {
        if (signal?.aborted || version !== loadVersion.current) return
        setError(loadError.message)
        setStatus('error')
      },
    )
  }, [apply])

  useEffect(() => {
    const request = new AbortController()
    load(request.signal)
    return () => request.abort()
  }, [load])

  const save = useCallback(async (place) => {
    const createdCity = await saveCity(place)

    const { id, name, admin1, country, countryCode, longitude, latitude } = createdCity
    const feature = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
      properties: { id, name, admin1, country, countryCode },
    }
    const features = [...currentFeatures.current.filter((city) => city.properties.id !== id), feature]
    features.sort((first, second) => first.properties.name.localeCompare(second.properties.name))
    apply({ type: 'FeatureCollection', features })
    load()
    return createdCity
  }, [apply, load])

  const remove = useCallback(async (id) => {
    try {
      await deleteCity(id)
    } catch (deleteError) {
      if (deleteError.status !== 404) throw deleteError
    }

    const features = currentFeatures.current.filter((city) => city.properties.id !== id)
    apply({ type: 'FeatureCollection', features })
    load()
  }, [apply, load])

  const reload = useCallback(() => {
    setError(null)
    setStatus('loading')
    return load()
  }, [load])

  return { cities, status, error, reload, save, remove }
}
