const { PAYLOAD_VERSION } = require('./openMeteo');
const mongoWeatherCache = require('./mongoWeatherCache');

const CACHE_TTL_MS = readPositiveInteger(process.env.WEATHER_CACHE_TTL_MS, 10 * 60 * 1000);
const MEMORY_CACHE_MAX_ENTRIES = readPositiveInteger(process.env.WEATHER_MEMORY_CACHE_MAX_ENTRIES, 20_000);

const memoryCache = new Map();

function readPositiveInteger(value, fallback) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function remember(document) {
    memoryCache.delete(document._id);
    memoryCache.set(document._id, document);

    while (memoryCache.size > MEMORY_CACHE_MAX_ENTRIES) {
        const oldestKey = memoryCache.keys().next().value;
        memoryCache.delete(oldestKey);
    }
}

function isUsable(document) {
    return document?.payload?.v === PAYLOAD_VERSION && document.expiresAt > new Date();
}

function toCachedForecast(document) {
    return {
        ...document.payload,
        cached: true,
        fetchedAt: document.fetchedAt.toISOString()
    };
}

async function get(cacheKey) {
    const entries = await getMany([cacheKey]);

    return entries.get(cacheKey) || null;
}

async function getMany(cacheKeys) {
    const entries = new Map();
    const missingKeys = [];

    for (const cacheKey of new Set(cacheKeys)) {
        const document = memoryCache.get(cacheKey);

        if (isUsable(document)) {
            remember(document);
            entries.set(cacheKey, toCachedForecast(document));
            continue;
        }

        memoryCache.delete(cacheKey);
        missingKeys.push(cacheKey);
    }

    if (missingKeys.length === 0) return entries;

    for (const document of await mongoWeatherCache.readForecasts(missingKeys, PAYLOAD_VERSION)) {
        if (!isUsable(document)) continue;

        remember(document);
        entries.set(document._id, toCachedForecast(document));
    }

    return entries;
}

async function set(cacheKey, payload) {
    return setMany([{ cacheKey, payload }]);
}

async function setMany(entries) {
    if (entries.length === 0) return;

    const fetchedAt = new Date();
    const expiresAt = new Date(fetchedAt.getTime() + CACHE_TTL_MS);
    const documents = entries.map(({ cacheKey, payload }) => ({
        _id: cacheKey,
        payload,
        fetchedAt,
        expiresAt
    }));

    for (const document of documents) remember(document);

    await mongoWeatherCache.writeForecasts(documents);
}

module.exports = {
    CACHE_TTL_MS,
    get,
    getMany,
    set,
    setMany
};
