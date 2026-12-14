import { useEffect, useRef } from 'react'

const START_DISTANCE = 8
const DISMISS_DISTANCE = 72

function resetSheet(sheet) {
  delete sheet.dataset.dragging
  sheet.style.removeProperty('--forecast-swipe')
}

export function useForecastSwipe(onClose, enabled) {
  const gesture = useRef(null)
  const sheetRef = useRef(null)
  const closeTimer = useRef(null)

  useEffect(() => () => {
    clearTimeout(closeTimer.current)
    closeTimer.current = null
    gesture.current = null
    if (sheetRef.current) resetSheet(sheetRef.current)
  }, [enabled])

  function onPointerDown(event) {
    if (event.pointerType !== 'touch' || !event.isPrimary || closeTimer.current !== null) return

    const sheet = event.currentTarget.closest('.forecast-panel')
    if (!sheet) return
    sheetRef.current = sheet
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0, dragging: false }
  }

  function onPointerMove(event) {
    const swipe = gesture.current
    if (!swipe || swipe.id !== event.pointerId) return

    const down = event.clientY - swipe.y
    const sideways = Math.abs(event.clientX - swipe.x)
    const sheet = sheetRef.current
    if (!swipe.dragging) {
      if (Math.max(Math.abs(down), sideways) < START_DISTANCE) return
      if (down <= sideways) {
        gesture.current = null
        return
      }

      swipe.dragging = true
      sheet.dataset.dragging = ''
      event.currentTarget.setPointerCapture(event.pointerId)
    }

    swipe.distance = Math.max(0, down)
    sheet.style.setProperty('--forecast-swipe', `${swipe.distance}px`)
  }

  function finish(event, cancelled) {
    const swipe = gesture.current
    if (!swipe || swipe.id !== event.pointerId) return
    gesture.current = null
    if (!swipe.dragging) return

    const sheet = sheetRef.current
    if (cancelled || swipe.distance < DISMISS_DISTANCE) {
      resetSheet(sheet)
      return
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose()
      return
    }

    delete sheet.dataset.dragging
    const exitDistance = window.innerHeight - sheet.getBoundingClientRect().top + swipe.distance
    sheet.style.setProperty('--forecast-swipe', `${exitDistance}px`)
    closeTimer.current = setTimeout(onClose, 180)
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (event) => finish(event, false),
    onPointerCancel: (event) => finish(event, true),
    onLostPointerCapture: (event) => {
      if (event.target === event.currentTarget) finish(event, true)
    },
  }
}
