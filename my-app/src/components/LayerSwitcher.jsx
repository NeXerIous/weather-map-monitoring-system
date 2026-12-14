import { useId, useState } from 'react'
import { ChevronUp, Cloud, CloudRain, Droplets, Gauge, Layers, Thermometer, Wind } from 'lucide-react'
import { WEATHER_LAYERS } from '../lib/weatherLayers.js'
import './LayerSwitcher.css'

const numbers = new Intl.NumberFormat('ru-RU', { useGrouping: false })
const layerIcons = {
  temperature: Thermometer,
  wind: Wind,
  humidity: Droplets,
  pressure: Gauge,
  cloudCover: Cloud,
  precipitation: CloudRain,
}
const unitNames = {
  '°C': 'градусы Цельсия',
  'км/ч': 'километры в час',
  '%': 'проценты',
  'гПа': 'гектопаскали',
  'мм': 'миллиметры',
}

export default function LayerSwitcher({ active, onChange }) {
  const [collapsed, setCollapsed] = useState(false)
  const panelId = useId()
  const toggleLabel = collapsed ? 'Показать слои и шкалу' : 'Свернуть слои и шкалу'
  const layer = WEATHER_LAYERS[active]
  const min = layer.stops[0][0]
  const max = layer.stops.at(-1)[0]
  const offset = (value) => `${100 * (value - min) / (max - min)}%`
  const colors = layer.stops.map(([value, color]) => `${color} ${offset(value)}`).join(', ')
  const last = layer.stops.length - 1
  const labels = active === 'temperature'
    ? [-30, -10, 0, 10, 22, 40]
    : [0, Math.round(last / 3), Math.round(2 * last / 3), last].map((index) => layer.stops[index][0])

  return (
    <div className="layer-switcher" data-collapsed={collapsed}>
      <button
        className="layer-switcher-toggle"
        type="button"
        aria-label={toggleLabel}
        aria-expanded={!collapsed}
        aria-controls={panelId}
        title={toggleLabel}
        onClick={() => setCollapsed(!collapsed)}
      >
        {collapsed ? <Layers size={19} aria-hidden="true" /> : <ChevronUp size={19} aria-hidden="true" />}
      </button>
      <div className="layer-switcher-body" id={panelId}>
        <div className="layer-buttons" role="group" aria-label="Погодные слои">
          {Object.entries(WEATHER_LAYERS).map(([key, def]) => {
            const Icon = layerIcons[key]
            const label = key === 'precipitation' ? 'Осадки' : def.label

            return (
              <button
                key={key}
                type="button"
                aria-label={label}
                aria-pressed={key === active}
                title={label}
                className={`layer-button${key === active ? ' is-active' : ''}`}
                onClick={() => onChange(key)}
              >
                <span className="layer-button-label">{label}</span>
                <Icon className="layer-button-icon" size={20} aria-hidden="true" />
              </button>
            )
          })}
        </div>
        <div className="layer-legend" role="group" aria-label={`Цветовая шкала. ${layer.label}, ${unitNames[layer.unit]}`}>
          <span className="layer-legend-label" aria-hidden="true">
            <span className="layer-legend-name">{layer.label} · </span>
            {layer.unit}
          </span>
          <div className="layer-legend-scale">
            <span className="layer-legend-bar" style={{ '--layer-colors': colors }} aria-hidden="true" />
            <div className="layer-legend-values">
              {labels.map((value) => <span key={value} style={{ '--layer-offset': offset(value) }}>{numbers.format(value)}</span>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
