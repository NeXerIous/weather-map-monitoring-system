const { Op } = require('sequelize');
const { WeatherCache } = require('../models');
const { PAYLOAD_VERSION } = require('./openMeteo');

const CACHE_TTL_MS = Number(process.env.WEATHER_CACHE_TTL_MS) || 10 * 60 * 1000;
const STALE_CLEANUP_MS = 60 * 60 * 1000;
const CLEANUP_PROBABILITY = 0.05;
const MEMORY_CACHE_MAX_ENTRIES = Number(process.env.WEATHER_MEMORY_CACHE_MAX_ENTRIES) || 20000;

// L1 — память процесса (мгновенно, сбрасывается при рестарте)
const memoryCache = new Map();

function remember(cacheKey, entry) {
    memoryCache.delete(cacheKey);
    memoryCache.set(cacheKey, entry);

    while (memoryCache.size > MEMORY_CACHE_MAX_ENTRIES) {
        const oldestKey = memoryCache.keys().next().value;
        memoryCache.delete(oldestKey);
    }
}

function isFresh(fetchedAtMs) {
    return Date.now() - fetchedAtMs < CACHE_TTL_MS;
}

function isCurrentPayload(payload) {
    return payload && payload.v === PAYLOAD_VERSION;
}

async function get(cacheKey) {
    const entries = await getMany([cacheKey]);

    return entries.get(cacheKey) || null;
}

async function getMany(cacheKeys) {
    const uniqueKeys = [...new Set(cacheKeys)];
    const entries = new Map();
    const missingKeys = [];

    for (const cacheKey of uniqueKeys) {
        const localEntry = memoryCache.get(cacheKey);

        if (localEntry && isCurrentPayload(localEntry.payload) && isFresh(localEntry.fetchedAtMs)) {
            remember(cacheKey, localEntry);
            entries.set(cacheKey, {
                ...localEntry.payload,
                cached: true,
                fetchedAt: new Date(localEntry.fetchedAtMs).toISOString()
            });
            continue;
        }

        if (localEntry) {
            memoryCache.delete(cacheKey);
        }

        missingKeys.push(cacheKey);
    }

    if (missingKeys.length === 0) {
        return entries;
    }

    const rows = await WeatherCache.findAll({
        where: {
            cacheKey: {
                [Op.in]: missingKeys
            }
        }
    });

    for (const row of rows) {
        const fetchedAtMs = row.fetchedAt.getTime();

        if (!isFresh(fetchedAtMs) || !isCurrentPayload(row.payload)) {
            continue;
        }

        remember(row.cacheKey, {
            payload: row.payload,
            fetchedAtMs
        });
        entries.set(row.cacheKey, {
            ...row.payload,
            cached: true,
            fetchedAt: row.fetchedAt.toISOString()
        });
    }

    return entries;
}

async function set(cacheKey, payload) {
    return setMany([{ cacheKey, payload }]);
}

async function setMany(entries) {
    if (entries.length === 0) {
        return;
    }

    const fetchedAt = new Date();

    const rows = entries.map(({ cacheKey, payload }) => {
        remember(cacheKey, {
            payload,
            fetchedAtMs: fetchedAt.getTime()
        });

        return {
            cacheKey,
            payload,
            fetchedAt
        };
    });

    await WeatherCache.bulkCreate(rows, {
        updateOnDuplicate: ['payload', 'fetchedAt']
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
    getMany,
    set,
    setMany
};
