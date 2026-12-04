import { request } from './client.js'

export const getCitiesGeoJSON = (signal) => request('/cities/geojson', { signal })

export const saveCity = (place) =>
  request('/cities', { method: 'POST', body: JSON.stringify(place) })

export const deleteCity = (id) => request(`/cities/${id}`, { method: 'DELETE' })

export const fetchPointForecast = (latitude, longitude, signal) =>
  request(`/forecast/point?lat=${latitude}&lon=${longitude}`, { signal })

export const iconForecastQuery = ({ runTime, validTime }) =>
  new URLSearchParams({ run: runTime, time: validTime }).toString()

export const fetchIconTemperature = (latitude, longitude, frame, signal) =>
  request(`/forecast/icon-eu/point?lat=${latitude}&lon=${longitude}&${iconForecastQuery(frame)}`, { signal })

export const searchPlaces = (query, signal) =>
  request(`/geocoding/search?q=${encodeURIComponent(query)}`, { signal })
