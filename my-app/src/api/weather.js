import { request } from './client.js'

export const getCitiesGeoJSON = (token, signal) => request('/cities/geojson', { token, signal })

export const saveCity = (token, place) =>
  request('/cities', { token, method: 'POST', body: JSON.stringify(place) })

export const deleteCity = (token, id) => request(`/cities/${id}`, { token, method: 'DELETE' })

export const updateCityAlerts = (token, id, enabled) =>
  request(`/cities/${id}/alerts`, { token, method: 'PATCH', body: JSON.stringify({ enabled }) })

export const fetchPointForecast = (latitude, longitude, signal) =>
  request(`/forecast/point?lat=${latitude}&lon=${longitude}`, { signal })

export const iconForecastQuery = ({ runTime, validTime }) =>
  new URLSearchParams({ run: runTime, time: validTime }).toString()

export const fetchIconTemperature = (latitude, longitude, frame, signal) =>
  request(`/forecast/icon-eu/point?lat=${latitude}&lon=${longitude}&${iconForecastQuery(frame)}`, { signal })

export const searchPlaces = (query, signal) =>
  request(`/geocoding/search?q=${encodeURIComponent(query)}`, { signal })
