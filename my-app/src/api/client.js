export const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, status, retryAfter) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.retryAfter = retryAfter
  }
}

export async function request(path, { token, headers, ...options } = {}) {
  const requestHeaders = new Headers(headers)
  if (options.body && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }
  if (token) requestHeaders.set('Authorization', `Bearer ${token}`)

  let response

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: requestHeaders,
    })
  } catch (fetchError) {
    if (fetchError.name === 'AbortError') throw fetchError

    throw new ApiError('Сервер недоступен', 0)
  }

  if (response.status === 204) return null

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new ApiError(data?.error?.message || `Ошибка запроса (${response.status})`, response.status, data?.retryAfter)
  }

  return data
}
