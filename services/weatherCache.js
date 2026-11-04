const { Op } = require('sequelize');
const { WeatherCache } = require('../models');
const { PAYLOAD_VERSION } = require('./openMeteo');

const CACHE_TTL_MS = Number(process.env.WEATHER_CACHE_TTL_MS) || 10 * 60 * 1000;
const STALE_CLEANUP_MS = 60 * 60 * 1000;
const CLEANUP_PROBABILITY = 0.05;

// L1 — память процесса (мгновенно, сбрасывается при рестарте)
const memoryCache = new Map();

function isFresh(fetchedAtMs) {
    return Date.now() - fetchedAtMs < CACHE_TTL_MS;
}

function isCurrentPayload(payload) {
    return payload && payload.v === PAYLOAD_VERSION;
}

async function get(cacheKey) {
    const localEntry = memoryCache.get(cacheKey);

    if (localEntry && isCurrentPayload(localEntry.payload)) {
        if (isFresh(localEntry.fetchedAtMs)) {
            return {
                ...localEntry.payload,
                cached: true,
                fetchedAt: new Date(localEntry.fetchedAtMs).toISOString()
            };
        }

        memoryCache.delete(cacheKey);
    }

    const row = await WeatherCache.findByPk(cacheKey);

    if (row && isFresh(row.fetchedAt.getTime()) && isCurrentPayload(row.payload)) {
        memoryCache.set(cacheKey, {
            payload: row.payload,
            fetchedAtMs: row.fetchedAt.getTime()
        });

        return {
            ...row.payload,
            cached: true,
            fetchedAt: row.fetchedAt.toISOString()
        };
    }

    return null;
}

async function set(cacheKey, payload) {
    const fetchedAt = new Date();

    memoryCache.set(cacheKey, {
        payload: payload,
        fetchedAtMs: fetchedAt.getTime()
    });

    await WeatherCache.upsert({
        cacheKey: cacheKey,
        payload: payload,
        fetchedAt: fetchedAt
    });

    // Оппортунистическая чистка протухшего кэша (примерно в 5% записей)
    if (Math.random() < CLEANUP_PROBABILITY) {
        await WeatherCache.destroy({
            where: {
                fetchedAt: {
                    [Op.lt]: new Date(fetchedAt.getTime() - STALE_CLEANUP_MS)
                }
            }
        });
    }
}

module.exports = {
    CACHE_TTL_MS,
    get,
    set
};
