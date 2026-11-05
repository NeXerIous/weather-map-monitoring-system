import { WEATHER_LAYERS } from '../lib/weatherLayers.js'

export default function LayerSwitcher({ active, onChange }) {
  const layer = WEATHER_LAYERS[active]
  const gradient = `linear-gradient(90deg, ${layer.stops.map(([, color]) => color).join(', ')})`

  return (
    <div className="layer-switcher" aria-label="Вид погоды на карте">
      <div className="layer-legend">
        <span className="layer-legend-bar" style={{ background: gradient }} aria-hidden="true" />
        <span className="layer-legend-label">{layer.label}, {layer.unit}</span>
      </div>
      <div className="layer-buttons" role="tablist">
        {Object.entries(WEATHER_LAYERS).map(([key, def]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={key === active}
            className={`layer-button${key === active ? ' is-active' : ''}`}
            onClick={() => onChange(key)}
          >
            {def.label}
          </button>
        ))}
      </div>
    </div>
  )
}
