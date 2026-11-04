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

  useEffect(() => {
    onChangedRef.current = onDataChange
  })

  const apply = useCallback((geojson) => {
    setCities(geojson.features)
    onChangedRef.current?.(geojson)
    setStatus('ready')
  }, [])

  const fail = useCallback((message) => {
    setError(message)
    setStatus('error')
  }, [])

  // Первичная загрузка — подпиской на промис, с отменой при размонтировании
  useEffect(() => {
    let cancelled = false

    getCitiesGeoJSON().then(
      (geojson) => {
        if (!cancelled) apply(geojson)
      },
      (loadError) => {
        if (!cancelled) fail(loadError.message)
      }
    )

    return () => {
      cancelled = true
    }
  }, [apply, fail])

  // Повторная загрузка (после ошибки, сохранения или удаления)
  const load = useCallback(async () => {
    try {
      apply(await getCitiesGeoJSON())
    } catch (loadError) {
      fail(loadError.message)
    }
  }, [apply, fail])

  const save = useCallback(async (place) => {
    const createdCity = await saveCity(place)
    await load()

    return createdCity
  }, [load])

  const remove = useCallback(async (id) => {
    await deleteCity(id)
    await load()
  }, [load])

  return { cities, status, error, reload: load, save, remove }
}
