export default function MapPanelHeader({ title, closeLabel, closeButtonRef, onClose, children }) {
  return (
    <header className="map-panel-head">
      <h2>{title}</h2>
      {children}
      <button ref={closeButtonRef} className="panel-close" type="button" aria-label={closeLabel} onClick={onClose}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17" /></svg>
      </button>
    </header>
  )
}
