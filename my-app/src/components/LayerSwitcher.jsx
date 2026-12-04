import { WEATHER_LAYERS } from '../lib/weatherLayers.js'

const numbers = new Intl.NumberFormat('ru-RU', { useGrouping: false })

export default function LayerSwitcher({ active, onChange }) {
  const layer = WEATHER_LAYERS[active]
  const min = layer.stops[0][0]
  const max = layer.stops.at(-1)[0]
  const offset = (value) => `${100 * (value - min) / (max - min)}%`
  const gradient = `linear-gradient(90deg, ${layer.stops.map(([value, color]) => `${color} ${offset(value)}`).join(', ')})`
  const last = layer.stops.length - 1
  const labels = active === 'temperature'
    ? [-30, -10, 0, 10, 22, 40]
    : [0, Math.round(last / 3), Math.round(2 * last / 3), last].map((index) => layer.stops[index][0])

  return (
    <div className="layer-switcher" aria-label="Вид погоды на карте">
      <div className="layer-buttons" role="group" aria-label="Погодные слои">
        {Object.entries(WEATHER_LAYERS).map(([key, def]) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === active}
            className={`layer-button${key === active ? ' is-active' : ''}`}
            onClick={() => onChange(key)}
          >
            {key === 'precipitation' ? 'Осадки' : def.label}
          </button>
        ))}
      </div>
      <div className="layer-legend">
        <span className="layer-legend-label">{layer.label} <span>·</span> {layer.unit}</span>
        <div className="layer-legend-scale">
          <span className="layer-legend-bar" style={{ background: gradient }} aria-hidden="true" />
          <div className="layer-legend-values">
            {labels.map((value) => <span key={value} style={{ left: offset(value) }}>{numbers.format(value)}</span>)}
          </div>
        </div>
      </div>
    </div>
  )
}
