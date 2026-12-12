import { useCallback, useEffect, useState } from 'react'
import { getProfile, login } from '../api/account.js'

const SESSION_KEY = 'weather-map:token'

function tokenExpiry(token) {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return Number(payload.exp) * 1000
  } catch {
    return NaN
  }
}

function storedToken() {
  try {
    const token = sessionStorage.getItem(SESSION_KEY)
    if (tokenExpiry(token) > Date.now()) return token
    sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // В браузере может быть запрещён доступ к хранилищу.
  }
  return null
}

function storeToken(token) {
  try {
    if (token) sessionStorage.setItem(SESSION_KEY, token)
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // Вход работает до перезагрузки даже без sessionStorage.
  }
}

export function useSession() {
  const [session, setSession] = useState(() => {
    const token = storedToken()
    return token ? { token, user: null } : null
  })

  const signOut = useCallback(() => {
    storeToken(null)
    setSession(null)
  }, [])

  const signIn = useCallback(async (credentials) => {
    const { token } = await login(credentials)
    const user = await getProfile(token)
    storeToken(token)
    setSession({ token, user })
  }, [])

  const setAlertSoundEnabled = useCallback((token, alertSoundEnabled) => {
    setSession((current) => current?.user && current.token === token
      ? { ...current, user: { ...current.user, alertSoundEnabled } }
      : current)
  }, [])

  useEffect(() => {
    if (!session) return

    const expiry = setTimeout(signOut, Math.max(0, tokenExpiry(session.token) - Date.now()))
    if (session.user) return () => clearTimeout(expiry)

    const controller = new AbortController()
    getProfile(session.token, controller.signal).then((user) => {
      if (!controller.signal.aborted) setSession({ token: session.token, user })
    }).catch(() => {
      if (!controller.signal.aborted) signOut()
    })

    return () => {
      controller.abort()
      clearTimeout(expiry)
    }
  }, [session, signOut])

  return {
    token: session?.user ? session.token : null,
    user: session?.user ?? null,
    restoring: Boolean(session && !session.user),
    signIn,
    signOut,
    setAlertSoundEnabled,
  }
}
