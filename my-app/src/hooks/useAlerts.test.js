import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { io } from 'socket.io-client'
import { getAlerts, markAlertsRead, saveAlertSound } from '../api/account.js'
import { useAlerts } from './useAlerts.js'

vi.mock('socket.io-client', () => ({ io: vi.fn() }))
vi.mock('../api/client.js', () => ({ API_BASE_URL: '/api' }))
vi.mock('../api/account.js', () => ({ getAlerts: vi.fn(), markAlertsRead: vi.fn(), saveAlertSound: vi.fn() }))

const alert = { id: 5, createdAt: '2026-12-10T09:00:00Z', readAt: null }
const readAt = '2026-12-10T09:01:00Z'

describe('уведомления', () => {
  let listeners
  let disconnect

  beforeEach(() => {
    vi.resetAllMocks()
    listeners = new Map()
    disconnect = vi.fn()
    io.mockReturnValue({
      on: (event, handler) => listeners.set(event, handler),
      off: (event) => listeners.delete(event),
      connect: vi.fn(),
      disconnect,
    })
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('показывает новое событие и объединяет дубли при переподключении', async () => {
    getAlerts.mockResolvedValueOnce([]).mockResolvedValue([alert])
    const { result } = renderHook(() => useAlerts('token'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(io).toHaveBeenCalledWith(undefined, { auth: { token: 'token' }, autoConnect: false })

    act(() => listeners.get('alert:new')(alert))
    expect(result.current.notice).toMatchObject({ id: 5 })
    expect(result.current.soundEnabled).toBe(false)
    await act(() => listeners.get('connect')())
    act(() => listeners.get('alert:new')(alert))

    expect(result.current.unread).toBe(1)
    expect(result.current.alerts).toHaveLength(1)
  })

  it('lets an incoming notice fade and restores it while the user interacts with it', async () => {
    const { result } = renderHook(() => useAlerts('token'))
    await waitFor(() => expect(result.current.loading).toBe(false))
    vi.useFakeTimers()

    act(() => listeners.get('alert:new')(alert))
    await act(() => vi.advanceTimersByTimeAsync(11_999))
    expect(result.current.notice).toMatchObject({ id: alert.id })
    expect(result.current.noticeFading).toBe(false)
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(result.current.noticeFading).toBe(true)

    act(() => result.current.setNoticeHold(true))
    expect(result.current.noticeFading).toBe(false)
    await act(() => vi.advanceTimersByTimeAsync(30_000))
    expect(result.current.notice).toBeTruthy()
    expect(result.current.noticeFading).toBe(false)

    act(() => result.current.setNoticeHold(false))
    await act(() => vi.advanceTimersByTimeAsync(12_000))
    expect(result.current.noticeFading).toBe(true)
    await act(() => vi.advanceTimersByTimeAsync(3_000))
    expect(result.current.notice).toBeNull()
    expect(result.current.unread).toBe(1)
  })

  it('помечает открытый список одним запросом спустя секунду, даже если его закрыли', async () => {
    const secondAlert = { ...alert, id: 6 }
    getAlerts.mockResolvedValue([alert, secondAlert])
    markAlertsRead.mockResolvedValue({ alerts: [{ ...alert, readAt }, { ...secondAlert, readAt }] })
    const { result, rerender } = renderHook(({ token, open }) => useAlerts(token, { open }), {
      initialProps: { token: 'first', open: false },
    })
    await waitFor(() => expect(result.current.unread).toBe(2))
    expect(result.current.notice).toBeNull()
    expect(markAlertsRead).not.toHaveBeenCalled()

    vi.useFakeTimers()
    rerender({ token: 'first', open: true })
    await act(() => vi.advanceTimersByTimeAsync(999))
    expect(result.current.unread).toBe(2)
    rerender({ token: 'first', open: false })
    await act(() => vi.advanceTimersByTimeAsync(1))

    expect(markAlertsRead).toHaveBeenCalledOnce()
    expect(markAlertsRead).toHaveBeenCalledWith('first', [5, 6], expect.any(AbortSignal))
    expect(result.current.unread).toBe(0)

    rerender({ token: null, open: false })
    expect(disconnect).toHaveBeenCalledOnce()
    expect(result.current.alerts).toEqual([])
  })

  it('записывает новый алерт при открытой панели без баннера и играет только звук нового события', async () => {
    getAlerts.mockResolvedValue([])
    markAlertsRead.mockResolvedValue({ alerts: [{ ...alert, readAt }] })
    const play = vi.fn().mockRejectedValue(new Error('Autoplay blocked'))
    const pause = vi.fn()
    vi.stubGlobal('Audio', class {
      play = play
      pause = pause
    })
    const { result } = renderHook(() => useAlerts('token', { open: true, soundEnabled: true }))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(play).not.toHaveBeenCalled()

    vi.useFakeTimers()
    act(() => listeners.get('alert:new')(alert))
    expect(result.current.notice).toBeNull()
    expect(result.current.unread).toBe(1)
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(result.current.unread).toBe(0)
    expect(play).toHaveBeenCalledOnce()
  })

  it('при ошибке чтения предлагает повторить и не повторяет запрос в цикле', async () => {
    const secondAlert = { ...alert, id: 6 }
    getAlerts.mockResolvedValue([alert])
    markAlertsRead.mockRejectedValueOnce(new Error('Сеть недоступна'))
      .mockResolvedValue({ alerts: [{ ...alert, readAt }, { ...secondAlert, readAt }] })
    const { result, rerender } = renderHook(({ open }) => useAlerts('token', { open }), { initialProps: { open: false } })
    await waitFor(() => expect(result.current.unread).toBe(1))

    vi.useFakeTimers()
    rerender({ open: true })
    await act(() => vi.advanceTimersByTimeAsync(4_000))
    expect(markAlertsRead).toHaveBeenCalledOnce()

    act(() => listeners.get('alert:new')(secondAlert))
    expect(result.current.error).toBe('Сеть недоступна')

    await act(() => result.current.reload())
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(markAlertsRead).toHaveBeenCalledTimes(2)
    expect(result.current.error).toBeNull()
    expect(result.current.unread).toBe(0)
  })

  it('сохраняет настройку звука в профиле перед переключением кнопки', async () => {
    getAlerts.mockResolvedValue([alert])
    saveAlertSound.mockResolvedValue({ alertSoundEnabled: true })
    const onSoundChanged = vi.fn()
    const { result, rerender } = renderHook(({ enabled }) => useAlerts('token', {
      soundEnabled: enabled,
      onSoundChanged,
    }), { initialProps: { enabled: false } })
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(() => result.current.toggleSound())
    expect(saveAlertSound).toHaveBeenCalledWith('token', true, expect.any(AbortSignal))
    expect(onSoundChanged).toHaveBeenCalledWith(true)
    expect(result.current.soundPending).toBe(false)
    rerender({ enabled: true })
    expect(result.current.soundEnabled).toBe(true)
  })

  it('отменяет автоотметку в очереди при выходе из аккаунта', async () => {
    getAlerts.mockResolvedValue([alert])
    const { result, rerender } = renderHook(({ token, open }) => useAlerts(token, { open }), {
      initialProps: { token: 'first', open: false },
    })
    await waitFor(() => expect(result.current.unread).toBe(1))
    vi.useFakeTimers()
    rerender({ token: 'first', open: true })
    rerender({ token: null, open: false })
    await act(() => vi.advanceTimersByTimeAsync(1_000))

    expect(markAlertsRead).not.toHaveBeenCalled()
    expect(result.current.alerts).toEqual([])
  })
})
