import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import AlertsPanel from './AlertsPanel.jsx'
import AlertToast from './AlertToast.jsx'

afterEach(cleanup)

it('показывает непрочитанный демо-алерт с переходом к городу', async () => {
  const alert = {
    id: 7,
    cityName: 'Минск',
    type: 'heavy_rain',
    startsAt: '2026-12-10T12:00:00.000Z',
    timezone: 'Europe/Minsk',
    value: 6,
    source: 'demo',
  }
  const inbox = {
    alerts: [alert],
    unread: 1,
    toggleSound: vi.fn().mockResolvedValue(),
    soundEnabled: true,
  }
  const onShowCity = vi.fn()
  const canShowCity = () => true
  const { rerender } = render(<AlertsPanel inbox={inbox} canShowCity={canShowCity} onShowCity={onShowCity} />)

  expect(screen.getByText(/Сильный дождь/)).toBeTruthy()
  expect(screen.getByText('Демо')).toBeTruthy()
  expect(screen.getByText(/15:00.*6 мм за час/)).toBeTruthy()
  expect(screen.getByRole('listitem').classList.contains('alert-unread')).toBe(true)
  expect(screen.queryByRole('button', { name: 'Отметить прочитанным' })).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Минск' }))
  expect(onShowCity).toHaveBeenCalledWith(alert)
  const sound = screen.getByRole('button', { name: 'Звук новых алертов' })
  expect(sound.getAttribute('aria-pressed')).toBe('true')
  expect(sound.closest('header').querySelector('h2').textContent).toBe('Погодные алерты')
  await act(async () => fireEvent.click(sound))
  expect(inbox.toggleSound).toHaveBeenCalledOnce()

  const readInbox = { ...inbox, alerts: [{ ...alert, readAt: alert.startsAt }], unread: 0 }
  rerender(<AlertsPanel inbox={readInbox} canShowCity={canShowCity} onShowCity={onShowCity} />)
  expect(screen.getByRole('listitem').classList.contains('alert-unread')).toBe(false)
})

it('открывает список по клику на карточку и отдельно закрывает уведомление', () => {
  const alert = { cityName: 'Минск', type: 'wind_gusts', source: 'forecast' }
  const onOpen = vi.fn()
  const onClose = vi.fn()
  const { rerender } = render(
    <AlertToast alert={alert} onOpen={onOpen} onClose={onClose} />
  )

  expect(screen.getByRole('status').textContent).toBe('Сильные порывы ветра. Минск')
  expect(screen.getAllByRole('button')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Открыть погодные алерты' }).querySelector('svg')).toBeTruthy()
  fireEvent.click(screen.getByText('Минск'))
  expect(onOpen).toHaveBeenCalledOnce()
  expect(onClose).not.toHaveBeenCalled()

  fireEvent.click(screen.getByRole('button', { name: 'Закрыть уведомление' }))
  expect(onOpen).toHaveBeenCalledOnce()
  expect(onClose).toHaveBeenCalledOnce()

  rerender(<AlertToast alert={null} />)
  expect(screen.getByRole('status').textContent).toBe('')
  expect(screen.queryByRole('button')).toBeNull()
})

it('показывает иконку дождя и оставляет карточку активной при наведении или фокусе', () => {
  const alert = { cityName: 'Минск', type: 'heavy_rain', source: 'demo' }
  const onHoldChange = vi.fn()
  const { rerender } = render(<AlertToast alert={alert} fading onHoldChange={onHoldChange} />)
  const main = screen.getByRole('button', { name: 'Открыть погодные алерты' })
  const close = screen.getByRole('button', { name: 'Закрыть уведомление' })
  const card = main.parentElement

  expect(screen.getByText('Демо')).toBeTruthy()
  expect(main.querySelector('img').getAttribute('src')).toMatch(/\/weather\/static\/rainy-6\.svg$/)
  expect(card.classList.contains('is-fading')).toBe(true)

  fireEvent.pointerEnter(card)
  expect(onHoldChange.mock.calls).toEqual([[true]])
  rerender(<AlertToast alert={alert} fading={false} onHoldChange={onHoldChange} />)
  expect(card.classList.contains('is-fading')).toBe(false)

  fireEvent.focus(main)
  fireEvent.pointerLeave(card)
  fireEvent.blur(main, { relatedTarget: close })
  fireEvent.focus(close)
  expect(onHoldChange.mock.calls).toEqual([[true]])

  fireEvent.blur(close)
  expect(onHoldChange.mock.calls).toEqual([[true], [false]])

  fireEvent.pointerEnter(card)
  rerender(<AlertToast alert={null} onHoldChange={onHoldChange} />)
  expect(onHoldChange.mock.calls).toEqual([[true], [false], [true], [false]])
})
