const FORECAST_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_BASE_URL = 'https://geocoding-api.open-meteo.com/v1/search';

const CURRENT_FIELDS = [
    'temperature_2m',
    'apparent_temperature',
    'relative_humidity_2m',
    'is_day',
    'precipitation',
    'weather_code',
    'cloud_cover',
    'pressure_msl',
    'wind_speed_10m',
    'wind_direction_10m',
    'wind_gusts_10m'
].join(',');

const HOURLY_FIELDS = [
    'temperature_2m',
    'weather_code',
    'precipitation_probability',
    'is_day'
].join(',');

const HOURLY_HOURS_AHEAD = 6;

// Меняется при изменении формы payload: кэш со старой версией считается промахом
const PAYLOAD_VERSION = 3;

const UPSTREAM_TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS) || 8000;

// Бюджетное окно Open-Meteo (заголовки x-ratelimit-*: 600 единиц/мин на IP,
// многоточечный запрос стоит по числу точек). Перд много-точечным вызовом,
// если бюджет почти исчерпан, дожидаемся сброса окна; на 429 берём паузу.
const rateLimit = { remaining: null, resetAt: 0, cooldownUntil: 0 };
// Статистика для счётчика лимитов (/forecast/rate-limit)
const rateStats = {
    calls: 0,
    throttled: 0,
    errors: 0,
    lastError: null,
    remaining: null,
    limit: null,
    resetAt: 0,
    cooldownUntil: 0,
    updatedAt: 0
};
const RATE_LIMIT_SAFETY_MARGIN = 25;
const RATE_LIMIT_COOLDOWN_MS = 15000;
const RATE_LIMIT_MAX_WAIT_MS = 65000;

function getRateStats() {
    return {
        ...rateStats,
        inCooldown: Date.now() < rateLimit.cooldownUntil,
        secondsToReset: rateLimit.resetAt > 0 ? Math.max(0, Math.round((rateLimit.resetAt - Date.now()) / 1000)) : null
    };
}

async function pacedFetch(url, options = {}) {
    const maxWaitMs = options.maxWaitMs ?? RATE_LIMIT_MAX_WAIT_MS;
    const now = Date.now();
    const budgetExhausted = rateLimit.remaining !== null && rateLimit.remaining < RATE_LIMIT_SAFETY_MARGIN;
    const waitUntil = Math.max(rateLimit.cooldownUntil, budgetExhausted ? rateLimit.resetAt : 0);

    if (waitUntil > now) {
        await new Promise((resolve) => setTimeout(resolve, Math.min(waitUntil - now, maxWaitMs)));
    }

    const response = await fetch(url, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });

    rateStats.calls += 1;

    const remaining = Number(response.headers.get('x-ratelimit-remaining'));

    if (Number.isFinite(remaining)) {
        rateLimit.remaining = remaining;
        rateStats.remaining = remaining;
    }

    const limit = Number(response.headers.get('x-ratelimit-limit'));

    if (Number.isFinite(limit)) {
        rateLimit.limit = limit;
        rateStats.limit = limit;
    }

    const reset = Number(response.headers.get('x-ratelimit-reset'));

    if (Number.isFinite(reset)) {
        rateLimit.resetAt = reset * 1000;
        rateStats.resetAt = reset * 1000;
    }

    if (response.status === 429) {
        rateLimit.cooldownUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
        rateStats.cooldownUntil = rateLimit.cooldownUntil;
        rateStats.throttled += 1;
    }

    if (!response.ok) {
        rateStats.errors += 1;
        rateStats.lastError = `${response.status} (${url.host})`;
    }

    rateStats.updatedAt = Date.now();

    return response;
}

class UpstreamError extends Error {
    constructor(message, status = 502) {
        super(message);
        this.name = 'UpstreamError';
        this.status = status;
    }
}

function normalizeHourly(entry) {
    const times = entry.hourly?.time || [];
    const temperatures = entry.hourly?.temperature_2m || [];
    const codes = entry.hourly?.weather_code || [];
    const probabilities = entry.hourly?.precipitation_probability || [];
    const dayFlags = entry.hourly?.is_day || [];

    // первый элемент — текущий час, показываем следующие
    return times.slice(1, 1 + HOURLY_HOURS_AHEAD).map((time, index) => {
        const offset = index + 1;

        return {
            time: time,
            temperature: temperatures[offset],
            weatherCode: codes[offset],
            precipitationProbability: probabilities[offset],
            isDay: dayFlags[offset]
        };
    });
}

// Open-Meteo при нескольких координатах возвращает массив, при одной — объект.
// Приводим оба случая к единому виду.
function normalizeForecastEntry(entry) {
    const current = entry.current;

    return {
        v: PAYLOAD_VERSION,
        latitude: entry.latitude,
        longitude: entry.longitude,
        temperature: current.temperature_2m,
        feelsLike: current.apparent_temperature,
        humidity: current.relative_humidity_2m,
        isDay: current.is_day,
        precipitation: current.precipitation,
        weatherCode: current.weather_code,
        cloudCover: current.cloud_cover,
        pressure: Math.round(current.pressure_msl),
        windSpeed: current.wind_speed_10m,
        windDirection: current.wind_direction_10m,
        windGusts: current.wind_gusts_10m,
        hourly: normalizeHourly(entry)
    };
}

// Один батч-запрос для произвольного числа точек (координаты через запятую).
async function fetchWeatherForPoints(points) {
    if (points.length === 0) {
        return [];
    }

    const url = new URL(FORECAST_BASE_URL);
    url.searchParams.set('latitude', points.map((point) => point.latitude).join(','));
    url.searchParams.set('longitude', points.map((point) => point.longitude).join(','));
    url.searchParams.set('current', CURRENT_FIELDS);
    url.searchParams.set('hourly', HOURLY_FIELDS);
    url.searchParams.set('forecast_hours', String(HOURLY_HOURS_AHEAD + 1));
    url.searchParams.set('timezone', 'auto');

    let response;

    try {
        response = await pacedFetch(url);
    } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError') {
            throw new UpstreamError('Сервис погоды не ответил вовремя', 504);
        }

        throw new UpstreamError('Сервис погоды недоступен', 502);
    }

    if (!response.ok) {
        if (response.status === 429) {
            throw new UpstreamError('Слишком много запросов к сервису погоды, повторите позже', 429);
        }

        throw new UpstreamError('Сервис погоды вернул ошибку', 502);
    }

    const data = await response.json();
    const entries = Array.isArray(data) ? data : [data];

    return entries.map(normalizeForecastEntry);
}

// Поля Open-Meteo `current` для каждого слоя тайлов
const LAYER_CURRENT_FIELDS = {
    temperature: 'temperature_2m',
    wind: 'wind_speed_10m',
    humidity: 'relative_humidity_2m',
    pressure: 'pressure_msl',
    cloudCover: 'cloud_cover',
    precipitation: 'precipitation'
};

// Лёгкий батч-запрос одного параметра для набора точек (без hourly)
async function fetchLayerValuesForPoints(layer, points) {
    if (points.length === 0) {
        return [];
    }

    const field = LAYER_CURRENT_FIELDS[layer];

    if (!field) {
        throw new UpstreamError('Неизвестный слой погоды', 400);
    }

    const url = new URL(FORECAST_BASE_URL);
    url.searchParams.set('latitude', points.map((point) => point.latitude).join(','));
    url.searchParams.set('longitude', points.map((point) => point.longitude).join(','));
    url.searchParams.set('current', field);
    url.searchParams.set('timezone', 'auto');

    let response;

    try {
        response = await pacedFetch(url);
    } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError') {
            throw new UpstreamError('Сервис погоды не ответил вовремя', 504);
        }

        throw new UpstreamError('Сервис погоды недоступен', 502);
    }

    if (!response.ok) {
        // Open-Meteo троттлит burst-нагрузку (429) — это не «сервис упал»,
        // а сигнал притормозить; прокидываем отдельный статус
        if (response.status === 429) {
            throw new UpstreamError('Слишком много запросов к сервису погоды, повторите позже', 429);
        }

        throw new UpstreamError('Сервис погоды вернул ошибку', 502);
    }

    const data = await response.json();
    const entries = Array.isArray(data) ? data : [data];

    return entries.map((entry) => ({
        v: PAYLOAD_VERSION,
        latitude: entry.latitude,
        longitude: entry.longitude,
        value: entry.current?.[field]
    }));
}

async function searchPlaces(query) {
    const url = new URL(GEOCODING_BASE_URL);
    url.searchParams.set('name', query);
    url.searchParams.set('count', '8');
    url.searchParams.set('language', 'ru');
    url.searchParams.set('format', 'json');

    let response;

    try {
        response = await pacedFetch(url);
    } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError') {
            throw new UpstreamError('Сервис геокодинга не ответил вовремя', 504);
        }

        throw new UpstreamError('Сервис геокодинга недоступен', 502);
    }

    if (!response.ok) {
        throw new UpstreamError('Сервис геокодинга вернул ошибку', 502);
    }

    const data = await response.json();

    return (data.results || []).map((result) => {
        return {
            externalId: String(result.id),
            name: result.name,
            country: result.country || null,
            countryCode: result.country_code || null,
            admin1: result.admin1 || null,
            latitude: result.latitude,
            longitude: result.longitude
        };
    });
}

module.exports = {
    UpstreamError,
    PAYLOAD_VERSION,
    pacedFetch,
    getRateStats,
    LAYER_CURRENT_FIELDS,
    fetchWeatherForPoints,
    fetchLayerValuesForPoints,
    searchPlaces
};
