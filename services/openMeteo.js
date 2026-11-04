const FORECAST_BASE_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_BASE_URL = 'https://geocoding-api.open-meteo.com/v1/search';

const CURRENT_FIELDS = [
    'temperature_2m',
    'relative_humidity_2m',
    'weather_code',
    'wind_speed_10m',
    'surface_pressure'
].join(',');

const UPSTREAM_TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS) || 5000;

class UpstreamError extends Error {
    constructor(message, status = 502) {
        super(message);
        this.name = 'UpstreamError';
        this.status = status;
    }
}

// Open-Meteo при нескольких координатах возвращает массив, при одной — объект.
// Приводим оба случая к единому виду.
function normalizeForecastEntry(entry) {
    return {
        latitude: entry.latitude,
        longitude: entry.longitude,
        temperature: entry.current.temperature_2m,
        humidity: entry.current.relative_humidity_2m,
        pressure: Math.round(entry.current.surface_pressure),
        windSpeed: entry.current.wind_speed_10m,
        weatherCode: entry.current.weather_code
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

    let response;

    try {
        response = await fetch(url, {
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
        });
    } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError') {
            throw new UpstreamError('Сервис погоды не ответил вовремя', 504);
        }

        throw new UpstreamError('Сервис погоды недоступен', 502);
    }

    if (!response.ok) {
        throw new UpstreamError('Сервис погоды вернул ошибку', 502);
    }

    const data = await response.json();
    const entries = Array.isArray(data) ? data : [data];

    return entries.map(normalizeForecastEntry);
}

async function searchPlaces(query) {
    const url = new URL(GEOCODING_BASE_URL);
    url.searchParams.set('name', query);
    url.searchParams.set('count', '8');
    url.searchParams.set('language', 'ru');
    url.searchParams.set('format', 'json');

    let response;

    try {
        response = await fetch(url, {
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
        });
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
    fetchWeatherForPoints,
    searchPlaces
};
