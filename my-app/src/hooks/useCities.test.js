import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCitiesGeoJSON, saveCity, deleteCity, updateCityAlerts } from '../api/weather.js'
import { useCities } from './useCities.js'

vi.mock('../api/weather.js', () => ({
  getCitiesGeoJSON: vi.fn(),
  saveCity: vi.fn(),
  deleteCity: vi.fn(),
  updateCityAlerts: vi.fn(),
}))

const minsk = {
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [27.56, 53.9] },
  properties: { id: 1, name: 'Минск', alertsEnabled: false },
}

describe('личные города', () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(cleanup)

  it('гость не запрашивает список', () => {
    const onDataChange = vi.fn()
    const { result } = renderHook(() => useCities(null, onDataChange))
    expect(result.current.status).toBe('guest')
    expect(getCitiesGeoJSON).not.toHaveBeenCalled()
  })

  it('заменяет слой карты при смене аккаунта и игнорирует старый ответ', async () => {
    let finishOldRequest
    getCitiesGeoJSON
      .mockImplementationOnce(() => new Promise((resolve) => { finishOldRequest = resolve }))
      .mockResolvedValueOnce({ features: [] })
    const onDataChange = vi.fn()
    const { result, rerender } = renderHook(({ token }) => useCities(token, onDataChange), {
      initialProps: { token: 'first' },
    })

    rerender({ token: 'second' })
    await waitFor(() => expect(result.current.status).toBe('ready'))
    await act(async () => finishOldRequest({ features: [minsk] }))

    expect(result.current.cities).toEqual([])
    expect(onDataChange.mock.lastCall[0].features).toEqual([])
    expect(getCitiesGeoJSON.mock.calls[0][1].aborted).toBe(true)
  })

  it('обновляет признак подписки в списке и на карте', async () => {
    getCitiesGeoJSON.mockResolvedValueOnce({ features: [minsk] }).mockImplementation(() => new Promise(() => {}))
    updateCityAlerts.mockResolvedValue({ alertsEnabled: true })
    const onDataChange = vi.fn()
    const { result } = renderHook(() => useCities('token', onDataChange))
    await waitFor(() => expect(result.current.cities).toHaveLength(1))

    await act(() => result.current.setAlertsEnabled(1, true))
    expect(updateCityAlerts).toHaveBeenCalledWith('token', 1, true)
    expect(result.current.cities[0].properties.alertsEnabled).toBe(true)
    expect(onDataChange.mock.lastCall[0].features[0].properties.alertsEnabled).toBe(true)
  })

  it('добавляет город и убирает его с карты после удаления', async () => {
    getCitiesGeoJSON.mockResolvedValueOnce({ features: [] }).mockImplementation(() => new Promise(() => {}))
    saveCity.mockResolvedValue({ id: 1, name: 'Минск', longitude: 27.56, latitude: 53.9, alertsEnabled: false })
    deleteCity.mockResolvedValue(null)
    const onDataChange = vi.fn()
    const { result } = renderHook(() => useCities('token', onDataChange))
    await waitFor(() => expect(result.current.status).toBe('ready'))

    await act(() => result.current.save({ name: 'Минск' }))
    expect(saveCity).toHaveBeenCalledWith('token', { name: 'Минск' })
    expect(result.current.cities[0].properties.name).toBe('Минск')

    await act(() => result.current.remove(1))
    expect(deleteCity).toHaveBeenCalledWith('token', 1)
    expect(result.current.cities).toEqual([])
  })
})
