import { afterEach, expect, it, vi } from 'vitest'
import { getAlerts, login, markAlertsRead, register, requestRegistrationCode, saveAlertSound } from './account.js'

afterEach(() => vi.unstubAllGlobals())

it('передаёт данные для запроса кода, регистрации и входа', async () => {
  const credentials = { email: 'dima@example.com', password: 'password123' }
  const registration = { ...credentials, code: '001234' }
  const fetch = vi.fn(async () => Response.json({}))
  vi.stubGlobal('fetch', fetch)

  await requestRegistrationCode(credentials.email)
  await register(registration)
  await login(credentials)

  expect(fetch.mock.calls.map(([url]) => url.replace(/^.*\/auth/, '/auth'))).toEqual([
    '/auth/register/request-code',
    '/auth/register',
    '/auth/login',
  ])
  expect(fetch.mock.calls.map(([, request]) => JSON.parse(request.body))).toEqual([
    { email: credentials.email },
    registration,
    credentials,
  ])
  for (const [, request] of fetch.mock.calls) {
    expect(request.method).toBe('POST')
    expect(request.headers.get('Content-Type')).toBe('application/json')
  }
})

it('передаёт время ожидания для повторного запроса кода', async () => {
  const error = { error: { message: 'Подождите перед повторной отправкой' }, retryAfter: 35 }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(error, { status: 429 })))

  await expect(requestRegistrationCode('dima@example.com')).rejects.toMatchObject({
    message: 'Подождите перед повторной отправкой',
    status: 429,
    retryAfter: 35,
  })
})

it('передаёт Bearer-токен при работе с алертами и настройкой звука', async () => {
  const fetch = vi.fn(async () => Response.json({}))
  vi.stubGlobal('fetch', fetch)

  await getAlerts('token')
  await markAlertsRead('token', [5, 6])
  await saveAlertSound('token', true)

  for (const [, request] of fetch.mock.calls) {
    expect(request.headers.get('Authorization')).toBe('Bearer token')
  }
  const [, [readUrl, readRequest], [soundUrl, soundRequest]] = fetch.mock.calls
  expect(readUrl).toMatch(/\/alerts\/read$/)
  expect(readRequest.method).toBe('PATCH')
  expect(JSON.parse(readRequest.body)).toEqual({ ids: [5, 6] })
  expect(soundUrl).toMatch(/\/profile\/alerts-sound$/)
  expect(soundRequest.method).toBe('PATCH')
  expect(JSON.parse(soundRequest.body)).toEqual({ enabled: true })
})
