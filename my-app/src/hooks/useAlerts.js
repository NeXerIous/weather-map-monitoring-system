import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { getAlerts, markAlertsRead, saveAlertSound } from '../api/account.js'
import { API_BASE_URL } from '../api/client.js'
import alertSound from '../assets/alert-notification.mp3'

const EMPTY_ALERTS = []
const READ_DELAY_MS = 1_000
const NOTICE_VISIBLE_MS = 12_000
const NOTICE_FADE_MS = 3_000

function mergeAlerts(current, incoming) {
  const byId = new Map(current.map((alert) => [alert.id, alert]))
  for (const alert of incoming) {
    const readAt = alert.readAt ?? byId.get(alert.id)?.readAt ?? null
    byId.set(alert.id, { ...alert, readAt })
  }
  return [...byId.values()].sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt)).slice(0, 100)
}

export function useAlerts(token, { open = false, soundEnabled = false, onSoundChanged } = {}) {
  const [inbox, setInbox] = useState(null)
  const [notice, setNotice] = useState(null)
  const [savingSoundFor, setSavingSoundFor] = useState(null)
  const activeToken = useRef(token)
  const display = useRef({ open, soundEnabled })
  const actions = useRef(null)
  const soundRequest = useRef(null)

  useLayoutEffect(() => {
    activeToken.current = token
    display.current = { open, soundEnabled }
    if (!soundEnabled) actions.current?.stopSound()
  }, [open, soundEnabled, token])

  const applyAlerts = useCallback((incoming, keepError = false) => {
    if (activeToken.current !== token) return
    setInbox((state) => ({
      token,
      alerts: mergeAlerts(state?.token === token ? state.alerts : EMPTY_ALERTS, incoming),
      error: keepError && state?.token === token ? state.error : null,
    }))
  }, [token])

  useEffect(() => {
    if (!token) return

    const knownIds = new Set()
    const queuedReadIds = new Set()
    const scheduledReadIds = new Set()
    let request
    let noticeTimer
    let noticeHeld = false
    let readTimer
    let readRequest
    let readFailed = false
    let audio

    function showError(error) {
      if (activeToken.current !== token) return
      setInbox((state) => ({
        token,
        alerts: state?.token === token ? state.alerts : EMPTY_ALERTS,
        error: error.message,
      }))
    }

    function scheduleRead() {
      if (readTimer !== undefined || readRequest || readFailed || queuedReadIds.size === 0) return
      readTimer = setTimeout(sendRead, READ_DELAY_MS)
    }

    function queueRead(alerts) {
      for (const { id, readAt } of alerts) {
        if (readAt || scheduledReadIds.has(id)) continue
        scheduledReadIds.add(id)
        queuedReadIds.add(id)
      }
      scheduleRead()
    }

    async function sendRead() {
      readTimer = undefined
      if (activeToken.current !== token) return

      const ids = [...queuedReadIds].slice(0, 100)
      ids.forEach((id) => queuedReadIds.delete(id))
      const controller = new AbortController()
      readRequest = controller
      try {
        const { alerts } = await markAlertsRead(token, ids, controller.signal)
        if (!controller.signal.aborted) applyAlerts(alerts)
      } catch (error) {
        if (!controller.signal.aborted) {
          ids.forEach((id) => scheduledReadIds.delete(id))
          readFailed = true
          showError(error)
        }
      } finally {
        readRequest = null
        if (!controller.signal.aborted) scheduleRead()
      }
    }

    async function reload() {
      request?.abort()
      const controller = new AbortController()
      request = controller
      try {
        const alerts = await getAlerts(token, controller.signal)
        if (controller.signal.aborted) return
        readFailed = false
        alerts.forEach((alert) => knownIds.add(alert.id))
        applyAlerts(alerts)
      } catch (error) {
        if (!controller.signal.aborted) showError(error)
      }
    }

    function stopSound() {
      audio?.pause()
    }

    function dismissNotice() {
      clearTimeout(noticeTimer)
      noticeHeld = false
      setNotice((current) => current?.token === token ? null : current)
    }

    function scheduleNotice() {
      clearTimeout(noticeTimer)
      if (noticeHeld) return

      noticeTimer = setTimeout(() => {
        setNotice((current) => current?.token === token ? { ...current, fading: true } : current)
        noticeTimer = setTimeout(dismissNotice, NOTICE_FADE_MS)
      }, NOTICE_VISIBLE_MS)
    }

    function holdNotice(held) {
      if (noticeHeld === held) return
      noticeHeld = held
      if (held) {
        clearTimeout(noticeTimer)
        setNotice((current) => current?.token === token && current.fading ? { ...current, fading: false } : current)
      } else {
        scheduleNotice()
      }
    }

    function showIncoming(alert) {
      if (activeToken.current !== token || knownIds.has(alert.id)) return

      knownIds.add(alert.id)
      applyAlerts([alert], readFailed)
      if (!display.current.open) {
        setNotice({ token, alert, fading: false })
        scheduleNotice()
      }
      if (display.current.soundEnabled) {
        audio ??= new Audio(alertSound)
        audio.currentTime = 0
        // Браузер может запросить взаимодействие со страницей перед воспроизведением.
        audio.play().catch(() => {})
      }
    }

    const apiOrigin = API_BASE_URL.startsWith('http') ? new URL(API_BASE_URL).origin : undefined
    const socket = io(apiOrigin, { auth: { token }, autoConnect: false })
    socket.on('connect', reload)
    socket.on('alert:new', showIncoming)
    socket.connect()
    actions.current = { reload, queueRead, stopSound, dismissNotice, holdNotice }
    reload()

    return () => {
      request?.abort()
      readRequest?.abort()
      soundRequest.current?.abort()
      soundRequest.current = null
      clearTimeout(noticeTimer)
      clearTimeout(readTimer)
      stopSound()
      socket.off('connect', reload)
      socket.off('alert:new', showIncoming)
      socket.disconnect()
      actions.current = null
    }
  }, [token, applyAlerts])

  const clearNotice = useCallback(() => actions.current?.dismissNotice(), [])
  const setNoticeHold = useCallback((held) => actions.current?.holdNotice(held), [])
  const currentNotice = !open && token && notice?.token === token ? notice : null
  const currentInbox = token && inbox?.token === token ? inbox : null
  const alerts = currentInbox?.alerts ?? EMPTY_ALERTS

  useEffect(() => {
    if (open) actions.current?.queueRead(alerts)
  }, [open, alerts])

  async function toggleSound() {
    if (!token || soundRequest.current) return
    const controller = new AbortController()
    soundRequest.current = controller
    setSavingSoundFor(token)
    try {
      const updated = await saveAlertSound(token, !soundEnabled, controller.signal)
      if (!controller.signal.aborted && activeToken.current === token) {
        onSoundChanged?.(updated.alertSoundEnabled)
      }
    } catch (error) {
      if (!controller.signal.aborted) throw error
    } finally {
      if (soundRequest.current === controller) {
        soundRequest.current = null
        setSavingSoundFor(null)
      }
    }
  }

  return {
    alerts,
    unread: alerts.filter((alert) => !alert.readAt).length,
    loading: Boolean(token && !currentInbox),
    error: currentInbox?.error,
    notice: currentNotice?.alert ?? null,
    noticeFading: Boolean(currentNotice?.fading),
    clearNotice,
    setNoticeHold,
    reload: () => actions.current?.reload(),
    soundEnabled: Boolean(token && soundEnabled),
    soundPending: Boolean(token && savingSoundFor === token),
    toggleSound,
  }
}
