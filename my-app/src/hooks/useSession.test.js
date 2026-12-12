import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getProfile, login } from '../api/account.js'
import { useSession } from './useSession.js'

vi.mock('../api/account.js', () => ({ getProfile: vi.fn(), login: vi.fn() }))

const user = { id: 2, email: 'dima@example.com' }
const key = 'weather-map:token'

function makeToken(exp) {
  return `header.${btoa(JSON.stringify({ exp }))}.signature`
}

describe('вход во вкладке', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.resetAllMocks()
  })

  afterEach(cleanup)

  it('сохраняет JWT после входа и удаляет при выходе', async () => {
    const token = makeToken(Math.floor(Date.now() / 1000) + 60)
    login.mockResolvedValue({ token })
    getProfile.mockResolvedValue(user)
    const { result } = renderHook(useSession)

    await act(() => result.current.signIn({ email: user.email, password: 'password' }))
    expect(result.current.user).toEqual(user)
    expect(sessionStorage.getItem(key)).toBe(token)
    expect(getProfile).toHaveBeenCalledWith(token)

    act(() => result.current.signOut())
    expect(result.current.user).toBeNull()
    expect(sessionStorage.getItem(key)).toBeNull()
  })

  it('проверяет профиль при восстановлении сессии', async () => {
    const token = makeToken(Math.floor(Date.now() / 1000) + 60)
    sessionStorage.setItem(key, token)
    getProfile.mockResolvedValue(user)
    const { result } = renderHook(useSession)

    expect(result.current.restoring).toBe(true)
    await waitFor(() => expect(result.current.user).toEqual(user))
    expect(getProfile).toHaveBeenCalledWith(token, expect.any(AbortSignal))
  })

  it('сразу очищает просроченный JWT', () => {
    sessionStorage.setItem(key, makeToken(1))
    const { result } = renderHook(useSession)

    expect(result.current.token).toBeNull()
    expect(sessionStorage.getItem(key)).toBeNull()
    expect(getProfile).not.toHaveBeenCalled()
  })
})
