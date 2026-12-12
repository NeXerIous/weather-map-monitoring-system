import { useEffect, useRef, useState } from 'react'
import { register, requestRegistrationCode } from '../api/account.js'
import MapPanelHeader from './MapPanelHeader.jsx'
import './AccountControls.css'

const ACCOUNT_FORM = {
  login: { title: 'Вход', submit: 'Войти' },
  registration: { title: 'Регистрация', submit: 'Получить код' },
  verification: { title: 'Подтверждение почты', submit: 'Создать аккаунт' },
}

function AccountOverview({ email, cities, citiesStatus, inbox, onOpenPlaces, onOpenAlerts, onSignOut }) {
  const [soundError, setSoundError] = useState(null)
  const subscribedCities = cities.filter(({ properties }) => properties.alertsEnabled).length

  async function changeSound() {
    setSoundError(null)
    try {
      await inbox.toggleSound()
    } catch (error) {
      setSoundError(error.message)
    }
  }

  return (
    <div className="account-content">
      <div className="account-email">
        <span>Почта</span>
        <strong>{email}</strong>
      </div>
      <button type="button" className="account-button account-shortcut" aria-controls="saved-places" onClick={onOpenPlaces} disabled={!onOpenPlaces}>
        Сохранённые города{' '}
        <small>
          {citiesStatus === 'ready'
            ? `Всего ${cities.length} · С алертами ${subscribedCities}`
            : citiesStatus === 'error' ? 'Не удалось загрузить' : 'Загружаем…'}
        </small>
      </button>
      <button type="button" className="account-button account-shortcut" aria-controls="alerts-panel" onClick={onOpenAlerts}>
        Погодные алерты{' '}
        <small>{inbox.error ? 'Не удалось загрузить' : inbox.loading ? 'Загружаем…' : `Непрочитанных ${inbox.unread}`}</small>
      </button>
      <label className="account-sound">
        <input type="checkbox" checked={inbox.soundEnabled} disabled={inbox.soundPending} onChange={changeSound} />
        Звук новых алертов
      </label>
      {soundError && <p className="city-panel-note is-error" role="alert">{soundError}</p>}
      <button type="button" className="account-button" onClick={onSignOut}>Выйти</button>
    </div>
  )
}

export default function AccountPanel({
  user,
  restoring,
  cities,
  citiesStatus,
  inbox,
  onOpenPlaces,
  onOpenAlerts,
  onSignIn,
  onSignOut,
  onClose,
}) {
  const [step, setStep] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [codeEmail, setCodeEmail] = useState(null)
  const [resend, setResend] = useState(null)
  const [now, setNow] = useState(Date.now)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)
  const [message, setMessage] = useState(null)
  const codeInput = useRef(null)

  const registering = step !== 'login'
  const verifying = step === 'verification'
  const normalizedEmail = email.trim().toLowerCase()
  const remaining = Math.ceil(Math.max(0, (resend?.until ?? 0) - now) / 1000)
  const retryAfter = resend?.email === normalizedEmail ? remaining : 0
  const continueToCode = step === 'registration' && retryAfter > 0 && codeEmail === normalizedEmail

  useEffect(() => {
    if (!resend) return
    const timer = setInterval(() => {
      const currentTime = Date.now()
      setNow(currentTime)
      if (currentTime >= resend.until) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [resend])

  useEffect(() => {
    if (verifying) codeInput.current?.focus()
  }, [verifying])

  function clearFeedback() {
    setError(null)
    setMessage(null)
  }

  async function runRequest(action) {
    if (pending) return
    clearFeedback()
    setPending(true)
    try {
      await action()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setPending(false)
    }
  }

  function startCooldown(address, seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return
    const started = Date.now()
    setNow(started)
    setResend({ email: address, until: started + seconds * 1000 })
  }

  function sendCode() {
    if (retryAfter) return
    return runRequest(async () => {
      try {
        const result = await requestRegistrationCode(normalizedEmail)
        startCooldown(normalizedEmail, result.retryAfter)
        setCodeEmail(normalizedEmail)
        setCode('')
        setStep('verification')
        if (verifying) setMessage('Отправили новый код.')
      } catch (requestError) {
        startCooldown(normalizedEmail, requestError.retryAfter)
        throw requestError
      }
    })
  }

  function submit(event) {
    event.preventDefault()
    if (step === 'registration') {
      if (continueToCode) changeStep('verification')
      else sendCode()
      return
    }

    return runRequest(async () => {
      if (verifying) {
        await register({ email: codeEmail, password, code })
        setStep('login')
        setCode('')
        setCodeEmail(null)
        setResend(null)
        setMessage('Аккаунт создан. Теперь можно войти.')
      } else {
        await onSignIn({ email, password })
      }
      setPassword('')
    })
  }

  function changeStep(nextStep) {
    setStep(nextStep)
    setCode('')
    clearFeedback()
  }

  function toggleRegistration() {
    setPassword('')
    changeStep(registering ? 'login' : 'registration')
  }

  const submitLabel = continueToCode ? 'Ввести код' : ACCOUNT_FORM[step].submit

  return (
    <>
      <MapPanelHeader title={user ? 'Аккаунт' : ACCOUNT_FORM[step].title} closeLabel="Закрыть аккаунт" onClose={onClose} />
      {restoring && <p className="account-content" role="status">Восстанавливаем вход…</p>}
      {user && (
        <AccountOverview
          key={user.id}
          email={user.email}
          cities={cities}
          citiesStatus={citiesStatus}
          inbox={inbox}
          onOpenPlaces={onOpenPlaces}
          onOpenAlerts={onOpenAlerts}
          onSignOut={onSignOut}
        />
      )}
      {!restoring && !user && (
        <form className="account-content account-form" onSubmit={submit}>
          {verifying ? (
            <>
              <p>Отправили код на <strong>{codeEmail}</strong>. Код действует 10 минут.</p>
              <label>
                Код из письма
                <input
                  ref={codeInput}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  required
                  value={code}
                  disabled={pending}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </label>
            </>
          ) : (
            <>
              {!registering && <p>Войдите, чтобы сохранять города и получать погодные алерты.</p>}
              <label>
                Почта
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  disabled={pending}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label>
                Пароль
                <input
                  type="password"
                  autoComplete={registering ? 'new-password' : 'current-password'}
                  minLength={registering ? 8 : undefined}
                  required
                  value={password}
                  disabled={pending}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              {registering && <small>Минимум 8 символов.</small>}
            </>
          )}
          {error && <p className="city-panel-note is-error" role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
          <button
            type="submit"
            className="account-button account-primary"
            disabled={pending || (step === 'registration' && retryAfter > 0 && !continueToCode)}
          >
            {submitLabel}
          </button>
          {verifying ? (
            <>
              <button type="button" className="account-button" onClick={sendCode} disabled={pending || retryAfter > 0}>
                {retryAfter > 0 ? `Повторить отправку через ${retryAfter} с` : 'Отправить код ещё раз'}
              </button>
              <button type="button" className="account-button" onClick={() => changeStep('registration')} disabled={pending}>
                Изменить почту
              </button>
            </>
          ) : (
            <button type="button" className="account-button" onClick={toggleRegistration} disabled={pending}>
              {registering ? 'Уже есть аккаунт' : 'Зарегистрироваться'}
            </button>
          )}
        </form>
      )}
    </>
  )
}
