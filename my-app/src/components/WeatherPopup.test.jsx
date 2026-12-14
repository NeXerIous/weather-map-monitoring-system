import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import WeatherPopup from './WeatherPopup.jsx'

const city = {
  geometry: { coordinates: [27.57, 53.9] },
  properties: { name: 'Минск', country: 'Беларусь', alertsEnabled: false },
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('собирает удаление и алерты в одну группу и показывает состояние алертов', () => {
  const onRemove = vi.fn()
  const onToggleAlerts = vi.fn()
  const { rerender } = render(<WeatherPopup feature={city} onRemove={onRemove} onToggleAlerts={onToggleAlerts} />)

  const actions = within(screen.getByRole('group', { name: 'Действия с городом' }))
  const remove = actions.getByRole('button', { name: 'Удалить из сохранённых' })
  const bell = actions.getByRole('button', { name: 'Алерты для этого города', pressed: false })
  expect(bell.getAttribute('data-tooltip')).toBe('Включить алерты для города')
  fireEvent.click(bell)
  expect(onToggleAlerts).toHaveBeenLastCalledWith(true)

  const subscribed = { ...city, properties: { ...city.properties, alertsEnabled: true } }
  rerender(<WeatherPopup feature={subscribed} onRemove={onRemove} onToggleAlerts={onToggleAlerts} />)
  expect(actions.getByRole('button', { name: 'Алерты для этого города', pressed: true })).toBe(bell)
  expect(bell.getAttribute('data-tooltip')).toBe('Выключить алерты для города')
  fireEvent.click(bell)
  expect(onToggleAlerts).toHaveBeenLastCalledWith(false)

  fireEvent.click(remove)
  expect(onRemove).toHaveBeenCalledOnce()

  rerender(<WeatherPopup feature={subscribed} onRemove={onRemove} onToggleAlerts={onToggleAlerts} alertsPending />)
  expect(remove.disabled).toBe(true)
  expect(bell.disabled).toBe(true)
})

it('сохраняет город после входа и предлагает войти гостю', () => {
  const onSave = vi.fn()
  const onSignIn = vi.fn()
  const { rerender } = render(<WeatherPopup feature={city} onSignIn={onSignIn} />)

  fireEvent.click(screen.getByRole('button', { name: 'Войти, чтобы сохранить город' }))
  expect(onSignIn).toHaveBeenCalledOnce()
  expect(screen.queryByRole('button', { name: 'Алерты для этого города' })).toBeNull()

  rerender(<WeatherPopup feature={city} onSave={onSave} />)
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить город' }))
  expect(onSave).toHaveBeenCalledOnce()
})

it('показывает действия только в карточке конкретного города', () => {
  render(<WeatherPopup feature={city} locationScope="country" onRemove={vi.fn()} onToggleAlerts={vi.fn()} />)
  expect(screen.queryByRole('group', { name: 'Действия с городом' })).toBeNull()
})

it('показывает на телефоне значки прогноза без строки со ссылкой', () => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  const hourly = Array.from({ length: 6 }, (_, index) => ({
    time: `2026-12-14T1${index}:00`,
    weatherCode: 3,
    temperature: -2,
  }))
  const weather = { weatherCode: 3, temperature: -2, hourly }
  const { container } = render(<WeatherPopup feature={city} weather={weather} />)

  const forecast = within(screen.getByRole('region', { name: 'Почасовой прогноз' }))
  expect(forecast.getAllByRole('listitem')).toHaveLength(6)
  expect(forecast.getAllByRole('img', { name: 'Пасмурно' })).toHaveLength(6)
  expect(container.querySelector('.weather-popup-current img')).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Иконки amCharts' })).toBeNull()
})
