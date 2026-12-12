import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { register, requestRegistrationCode } from '../api/account.js'
import AccountPanel from './AccountPanel.jsx'

vi.mock('../api/account.js', () => ({ register: vi.fn(), requestRegistrationCode: vi.fn() }))

function fillCredentials(password = 'password123') {
  fireEvent.change(screen.getByLabelText('Почта'), { target: { value: 'dima@example.com' } })
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: password } })
}

describe('форма аккаунта', () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('показывает ошибку входа', async () => {
    const onSignIn = vi.fn().mockRejectedValue(new Error('Неверный пароль'))
    render(<AccountPanel onSignIn={onSignIn} />)

    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Неверный пароль'))
    expect(onSignIn).toHaveBeenCalledWith({ email: 'dima@example.com', password: 'password123' })
  })

  it('после регистрации предлагает войти', async () => {
    requestRegistrationCode.mockResolvedValue({ retryAfter: 60 })
    register.mockResolvedValue({ id: 1 })
    render(<AccountPanel />)

    fireEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: 'Получить код' }))

    const code = await screen.findByLabelText('Код из письма')
    expect(code.getAttribute('autocomplete')).toBe('one-time-code')
    expect(screen.getByText('dima@example.com')).toBeTruthy()
    expect(requestRegistrationCode).toHaveBeenCalledWith('dima@example.com')
    expect(register).not.toHaveBeenCalled()

    fireEvent.change(code, { target: { value: '00 12 34' } })
    fireEvent.click(screen.getByRole('button', { name: 'Создать аккаунт' }))

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Аккаунт создан'))
    expect(register).toHaveBeenCalledWith({ email: 'dima@example.com', password: 'password123', code: '001234' })
    expect(screen.getByRole('button', { name: 'Войти' })).toBeTruthy()
    expect(screen.getByLabelText('Пароль').value).toBe('')
  })

  it('показывает ошибку кода и разрешает повторную отправку после паузы', async () => {
    vi.useFakeTimers()
    requestRegistrationCode.mockResolvedValue({ retryAfter: 60 })
    register.mockRejectedValue(new Error('Неверный код'))
    render(<AccountPanel />)
    fireEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))
    fillCredentials()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Получить код' })))

    expect(screen.getByRole('button', { name: 'Повторить отправку через 60 с' }).disabled).toBe(true)
    const code = screen.getByLabelText('Код из письма')
    fireEvent.change(code, { target: { value: '123456' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Создать аккаунт' })))
    expect(screen.getByRole('alert').textContent).toBe('Неверный код')
    expect(code.value).toBe('123456')

    act(() => vi.advanceTimersByTime(60_000))
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Отправить код ещё раз' })))
    expect(requestRegistrationCode).toHaveBeenCalledTimes(2)
    expect(code.value).toBe('')
    expect(screen.getByRole('status').textContent).toBe('Отправили новый код.')
  })

  it('сохраняет введённый пароль при исправлении адреса', async () => {
    requestRegistrationCode.mockResolvedValue({ retryAfter: 60 })
    render(<AccountPanel />)
    fireEvent.click(screen.getByRole('button', { name: 'Зарегистрироваться' }))
    fillCredentials()
    fireEvent.click(screen.getByRole('button', { name: 'Получить код' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Изменить почту' }))
    expect(screen.getByLabelText('Пароль').value).toBe('password123')
    fireEvent.change(screen.getByLabelText('Почта'), { target: { value: 'student@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Получить код' }))

    expect(await screen.findByText('student@example.com')).toBeTruthy()
    expect(requestRegistrationCode).toHaveBeenLastCalledWith('student@example.com')
  })

  it('показывает сводку аккаунта и позволяет открыть города, алерты или изменить звук', async () => {
    const user = { id: 1, email: 'dima@example.com' }
    const cities = [{ properties: { alertsEnabled: true } }, { properties: { alertsEnabled: false } }]
    const toggleSound = vi.fn().mockRejectedValue(new Error('Не удалось сохранить звук'))
    const inbox = { unread: 3, soundEnabled: true, toggleSound }
    const onOpenPlaces = vi.fn()
    const onOpenAlerts = vi.fn()
    const onSignOut = vi.fn()

    render(
      <AccountPanel
        user={user}
        cities={cities}
        citiesStatus="ready"
        inbox={inbox}
        onOpenPlaces={onOpenPlaces}
        onOpenAlerts={onOpenAlerts}
        onSignOut={onSignOut}
      />
    )

    expect(screen.getByText(user.email)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Сохранённые города Всего 2 · С алертами 1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Погодные алерты Непрочитанных 3' }))
    expect(onOpenPlaces).toHaveBeenCalledOnce()
    expect(onOpenAlerts).toHaveBeenCalledOnce()

    const sound = screen.getByRole('checkbox', { name: 'Звук новых алертов' })
    expect(sound.checked).toBe(true)
    fireEvent.click(sound)
    expect(toggleSound).toHaveBeenCalledOnce()
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Не удалось сохранить звук'))
    expect(sound.checked).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }))
    expect(onSignOut).toHaveBeenCalledOnce()
  })
})
