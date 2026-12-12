import { useEffect, useId, useRef } from 'react'
import { alertTitle } from '../lib/alertFormat.js'

export default function AlertToast({ alert, fading, onOpen, onClose, onHoldChange }) {
  const announcementId = useId()
  const interaction = useRef({ hovered: false, focused: false })
  const visible = Boolean(alert)

  useEffect(() => {
    const activity = interaction.current
    return () => {
      if (activity.hovered || activity.focused) {
        activity.hovered = false
        activity.focused = false
        onHoldChange?.(false)
      }
    }
  }, [visible, onHoldChange])

  function setInteraction(kind, active) {
    const activity = interaction.current
    const wasHeld = activity.hovered || activity.focused
    activity[kind] = active
    const held = activity.hovered || activity.focused
    if (held !== wasHeld) onHoldChange?.(held)
  }

  const title = alert ? alertTitle(alert) : ''

  return (
    <>
      <span id={announcementId} className="alert-toast-announcement" role="status">
        {alert && `${title}. ${alert.cityName}`}
      </span>
      {alert && (
        <div
          className={fading ? 'alert-toast is-fading' : 'alert-toast'}
          onPointerEnter={(event) => {
            if (event.pointerType !== 'touch') setInteraction('hovered', true)
          }}
          onPointerLeave={() => setInteraction('hovered', false)}
          onFocus={() => setInteraction('focused', true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setInteraction('focused', false)
          }}
        >
          <button
            type="button"
            className="alert-toast-main"
            aria-label="Открыть погодные алерты"
            aria-describedby={announcementId}
            onClick={onOpen}
          >
            <span className="alert-toast-symbol" aria-hidden="true">
              {alert.type === 'heavy_rain' ? (
                <img src={`${import.meta.env.BASE_URL}weather/static/rainy-6.svg`} width="36" height="36" alt="" />
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 17h14c-2-2-2.5-3.5-2.5-7a4.5 4.5 0 0 0-9 0c0 3.5-.5 5-2.5 7zM10 20h4" />
                </svg>
              )}
            </span>
            <span className="alert-toast-heading">
              <strong>{title}</strong>
              <span>
                {alert.cityName}
                {alert.source === 'demo' && <span className="alert-demo">Демо</span>}
              </span>
            </span>
          </button>
          <button type="button" className="alert-toast-close" aria-label="Закрыть уведомление" title="Закрыть уведомление" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="m7 7 10 10M17 7 7 17" />
            </svg>
          </button>
        </div>
      )}
    </>
  )
}
