import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getLocationFailureMessage,
  getLocationPermission,
  getLocationSupportError,
  locateDevice,
} from '../map/browserLocation.js'

const LOCATION_REQUEST_KEY = 'weather-map:location-requested'

function wasLocationRequested() {
  try {
    return localStorage.getItem(LOCATION_REQUEST_KEY) === '1'
  } catch {
    return false
  }
}

function rememberLocationRequest() {
  try {
    localStorage.setItem(LOCATION_REQUEST_KEY, '1')
  } catch {
    // Браузер может запретить запись в localStorage.
  }
}

export default function useBrowserLocation({ ready, onInitialRequest, onLocate }) {
  const [feedback, setFeedback] = useState(null)
  const activeRequest = useRef(null)
  const userInteracted = useRef(false)

  const cancelLocation = useCallback(() => {
    userInteracted.current = true
    activeRequest.current?.abort()
    activeRequest.current = null
    setFeedback(null)
  }, [])

  const requestLocation = useCallback(async (permission) => {
    cancelLocation()
    rememberLocationRequest()

    const supportError = getLocationSupportError()
    if (supportError || permission === 'denied') {
      setFeedback({ kind: 'error', text: supportError ?? getLocationFailureMessage(null, permission) })
      return
    }

    const request = new AbortController()
    activeRequest.current = request
    setFeedback({ kind: 'pending', text: 'Ищем местоположение. Если браузер спросит, разреши доступ.' })

    try {
      const { coords } = await locateDevice(request.signal, () => {
        setFeedback({ kind: 'pending', text: 'Устройство пока не передало координаты. Пробуем ещё раз.' })
      })
      if (request.signal.aborted) return

      setFeedback(null)
      onLocate([coords.longitude, coords.latitude])
    } catch (error) {
      if (request.signal.aborted) return

      const currentPermission = await getLocationPermission()
      if (!request.signal.aborted) {
        setFeedback({ kind: 'error', text: getLocationFailureMessage(error, currentPermission) })
      }
    } finally {
      if (activeRequest.current === request) activeRequest.current = null
    }
  }, [cancelLocation, onLocate])

  useEffect(() => {
    if (!ready || wasLocationRequested()) return

    let cancelled = false

    async function requestInitialLocation() {
      const permission = await getLocationPermission()
      if (cancelled || userInteracted.current) return

      onInitialRequest()
      requestLocation(permission)
    }

    requestInitialLocation()
    return () => { cancelled = true }
  }, [onInitialRequest, ready, requestLocation])

  useEffect(() => () => activeRequest.current?.abort(), [])

  return { feedback, requestLocation, cancelLocation }
}
