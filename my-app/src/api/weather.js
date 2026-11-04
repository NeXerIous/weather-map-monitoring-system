import { request } from './client.js'

export const getCitiesGeoJSON = () => request('/cities/geojson')

export const saveCity = (place) =>
  request('/cities', { method: 'POST', body: JSON.stringify(place) })

export const deleteCity = (id) => request(`/cities/${id}`, { method: 'DELETE' })

export const fetchPointForecast = (latitude, longitude) =>
  request(`/forecast/point?lat=${latitude}&lon=${longitude}`)
