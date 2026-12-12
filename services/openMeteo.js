const { pacedFetch } = require('./openMeteoLimits');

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

class UpstreamError extends Error {
    constructor(message, status = 502) {
        super(message);
        this.name = 'UpstreamError';
        this.status = status;
    }
}

async function requestForecastData(url, serviceName = 'погоды') {
    let response;

    try {
        response = await pacedFetch(url);
    } catch (error) {
        if (error.name === 'UpstreamError') throw error;

        if (error.name === 'TimeoutError' || error.name === 'AbortError') {
            throw new UpstreamError(`Сервис ${serviceName} не ответил вовремя`, 504);
        }

        throw new UpstreamError(`Сервис ${serviceName} недоступен`, 502);
    }

    if (!response.ok) throw new UpstreamError(`Сервис ${serviceName} вернул ошибку`, 502);

    return response.json();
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

    const data = await requestForecastData(url);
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

    const data = await requestForecastData(url);
    const entries = Array.isArray(data) ? data : [data];

    return entries.map((entry) => ({
        v: PAYLOAD_VERSION,
        latitude: entry.latitude,
        longitude: entry.longitude,
        value: entry.current?.[field]
    }));
}

async function fetchAlertForecasts(points) {
    if (points.length === 0) return [];

    const url = new URL(FORECAST_BASE_URL);
    url.searchParams.set('latitude', points.map((point) => point.latitude).join(','));
    url.searchParams.set('longitude', points.map((point) => point.longitude).join(','));
    url.searchParams.set('hourly', 'rain,showers,wind_gusts_10m');
    url.searchParams.set('forecast_hours', '25');
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('timeformat', 'unixtime');
    url.searchParams.set('wind_speed_unit', 'kmh');

    const data = await requestForecastData(url, 'прогноза для алертов');
    const forecasts = Array.isArray(data) ? data : [data];
    if (forecasts.length !== points.length) {
        throw new UpstreamError('Сервис вернул неполный прогноз для алертов');
    }
    return forecasts;
}

async function searchPlaces(query) {
    const url = new URL(GEOCODING_BASE_URL);
    url.searchParams.set('name', query);
    url.searchParams.set('count', '8');
    url.searchParams.set('language', 'ru');
    url.searchParams.set('format', 'json');

    const data = await requestForecastData(url, 'геокодинга');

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
    LAYER_CURRENT_FIELDS,
    fetchWeatherForPoints,
    fetchLayerValuesForPoints,
    fetchAlertForecasts,
    searchPlaces
};
