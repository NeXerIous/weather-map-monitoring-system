export default function TimeSlider({ visible, hour, hoursCount, metaHours, onChange }) {
  if (!visible) return null

  const utcTime = metaHours?.[hour]?.slice(11, 16)
  const label = hour === 0 ? 'Сейчас' : `+${hour} ч`

  return (
    <div className="time-slider" aria-label="Время прогноза">
      <span className="time-slider-label">
        {label}{utcTime ? ` · ${utcTime} UTC` : ''}
      </span>
      <input
        className="time-slider-range"
        type="range"
        min={0}
        max={hoursCount - 1}
        value={hour}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label="Час прогноза"
      />
    </div>
  )
}
