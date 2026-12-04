const PERMISSION_DENIED = 1
const POSITION_UNAVAILABLE = 2
const TIMEOUT = 3

const INITIAL_OPTIONS = { enableHighAccuracy: false, maximumAge: 5 * 60_000, timeout: 15_000 }
const RETRY_OPTIONS = { enableHighAccuracy: false, maximumAge: 15 * 60_000, timeout: 25_000 }

export function getLocationSupportError() {
  if (!window.isSecureContext) return 'Для геолокации открой сайт по HTTPS или через localhost.'
  if (!navigator.geolocation) return 'В этом браузере геолокация недоступна.'
  return null
}

export async function getLocationPermission() {
  try {
    const permission = await navigator.permissions?.query({ name: 'geolocation' })
    return permission?.state
  } catch {
    return undefined
  }
}

function requestPosition(options, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason)
      return
    }

    // У браузера ожидание разрешения может не входить в timeout.
    const deadline = setTimeout(() => finish(reject, { code: TIMEOUT }), options.timeout + 2_000)
    const cancel = () => finish(reject, signal.reason)

    function finish(callback, value) {
      clearTimeout(deadline)
      signal.removeEventListener('abort', cancel)
      callback(value)
    }

    signal.addEventListener('abort', cancel, { once: true })

    try {
      navigator.geolocation.getCurrentPosition(
        (position) => finish(resolve, position),
        (error) => finish(reject, error),
        options,
      )
    } catch (error) {
      finish(reject, error)
    }
  })
}

export async function locateDevice(signal, onRetry) {
  try {
    return await requestPosition(INITIAL_OPTIONS, signal)
  } catch (error) {
    if (signal.aborted || ![POSITION_UNAVAILABLE, TIMEOUT].includes(error?.code)) throw error

    // Повторяем поиск координат, когда браузер уже выдал разрешение.
    const permission = await getLocationPermission()
    if (signal.aborted || permission === 'denied' || permission === 'prompt') throw error

    onRetry()
    return requestPosition(RETRY_OPTIONS, signal)
  }
}

export function getLocationFailureMessage(error, permission) {
  if (permission === 'denied' || (error?.code === PERMISSION_DENIED && permission === undefined)) {
    return 'Разреши местоположение в настройках сайта рядом с адресом браузера.'
  }
  if (permission === 'prompt') {
    return 'Браузер ещё не получил разрешение. Нажми «Моё местоположение» и подтверди запрос.'
  }

  const isWindows = (navigator.userAgentData?.platform ?? navigator.platform ?? '').startsWith('Win')
  const settings = isWindows
    ? 'В Windows проверь «Службы геолокации» в разделе «Параметры → Конфиденциальность и безопасность → Местоположение».'
    : 'Проверь, включены ли службы геолокации устройства.'
  const description = error?.code === TIMEOUT
    ? 'Устройство не успело определить координаты.'
    : 'Устройство не передало координаты браузеру.'

  return `${description} ${settings}`
}
