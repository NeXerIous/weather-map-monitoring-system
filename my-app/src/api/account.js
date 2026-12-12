import { request } from './client.js'

export function requestRegistrationCode(email) {
  return request('/auth/register/request-code', { method: 'POST', body: JSON.stringify({ email }) })
}

export function register(credentials) {
  return request('/auth/register', { method: 'POST', body: JSON.stringify(credentials) })
}

export function login(credentials) {
  return request('/auth/login', { method: 'POST', body: JSON.stringify(credentials) })
}

export function getProfile(token, signal) {
  return request('/profile', { token, signal })
}

export function getAlerts(token, signal) {
  return request('/alerts', { token, signal })
}

export function markAlertsRead(token, ids, signal) {
  return request('/alerts/read', { token, signal, method: 'PATCH', body: JSON.stringify({ ids }) })
}

export function saveAlertSound(token, enabled, signal) {
  return request('/profile/alerts-sound', { token, signal, method: 'PATCH', body: JSON.stringify({ enabled }) })
}
