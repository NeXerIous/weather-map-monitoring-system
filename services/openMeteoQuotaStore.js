const { getMongoDatabase, closeMongoConnection } = require('./mongoConnection');

const COLLECTION_NAME = 'open_meteo_quota';
const WINDOW_LENGTHS_MS = { minute: 60_000, hour: 3_600_000, day: 86_400_000 };
const FRACTION_SCALE = 1000;
const MAX_UPDATE_ATTEMPTS = 40;

function toCounterUnits(cost) {
    // Учитываем дробные веса целыми тысячными, чтобы ошибки округления не накапливались.
    return Math.round(cost * FRACTION_SCALE);
}

function currentCounters(savedCounters, now) {
    return Object.fromEntries(Object.entries(WINDOW_LENGTHS_MS).map(([name, length]) => {
        const clockResetAt = (Math.floor(now / length) + 1) * length;
        const saved = savedCounters?.[name];

        // Запрос около границы окна не может затереть счётчик более нового окна.
        const resetsAt = Math.max(clockResetAt, saved?.resetsAt ?? 0);
        const used = saved?.resetsAt === resetsAt ? saved.used : 0;
        return [name, { resetsAt, used }];
    }));
}

function publicStatus(counters, limits, document, now) {
    const windows = Object.fromEntries(Object.entries(counters).map(([name, counter]) => {
        const limit = limits[name];
        return [name, {
            limit,
            used: counter.used / FRACTION_SCALE,
            remaining: Math.max(0, toCounterUnits(limit) - counter.used) / FRACTION_SCALE,
            resetsAt: counter.resetsAt
        }];
    }));
    const blockedUntil = document?.blockedUntil ?? 0;
    const hasProviderStatus = Boolean(document?.provider) || blockedUntil > now;
    const provider = hasProviderStatus ? {
        ...document?.provider,
        blockedUntil,
        estimatedRemaining: document?.provider?.resetAt > now ? document.providerRemaining / FRACTION_SCALE : null
    } : null;

    return { windows, provider };
}

async function collectionForQuota() {
    return (await getMongoDatabase()).collection(COLLECTION_NAME);
}

async function updateQuota(scope, decide) {
    const collection = await collectionForQuota();

    // Решение опирается на конкретную версию. Если другой процесс её изменил,
    // читаем новые остатки и заново проверяем все три окна.
    for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt += 1) {
        const document = await collection.findOne({ _id: scope });
        const { changes, result } = decide(document);
        if (!changes) return result;

        if (document) {
            const update = await collection.updateOne(
                { _id: scope, version: document.version },
                { $set: changes, $inc: { version: 1 } }
            );
            if (update.matchedCount) return result;
        } else {
            try {
                await collection.insertOne({ _id: scope, version: 1, ...changes });
                return result;
            } catch (error) {
                if (error.code !== 11000) throw error;
            }
        }
    }

    throw new Error('Не удалось зарезервировать квоту Open-Meteo: слишком много одновременных обновлений.');
}

async function getQuotaStatus({ scope, limits, now = Date.now() }) {
    const collection = await collectionForQuota();
    const document = await collection.findOne({ _id: scope });
    return publicStatus(currentCounters(document?.counters, now), limits, document, now);
}

function reserveQuota({ scope, cost, limits, now }) {
    const costUnits = toCounterUnits(cost);
    if (!Number.isSafeInteger(costUnits) || costUnits <= 0 ||
        Object.keys(WINDOW_LENGTHS_MS).some((name) => !Number.isFinite(limits[name]) || toCounterUnits(limits[name]) < costUnits)) {
        throw new RangeError('Вес запроса не помещается в бюджет Open-Meteo.');
    }

    return updateQuota(scope, (document) => {
        const checkedAt = now ?? Date.now();
        const counters = currentCounters(document?.counters, checkedAt);
        let retryAt = document?.blockedUntil ?? 0;

        for (const [name, counter] of Object.entries(counters)) {
            if (counter.used + costUnits > toCounterUnits(limits[name])) {
                retryAt = Math.max(retryAt, counter.resetsAt);
            }
        }

        const usesProviderWindow = document?.provider?.resetAt > checkedAt;
        if (usesProviderWindow && document.providerRemaining < costUnits) {
            retryAt = Math.max(retryAt, document.provider.resetAt);
        }

        if (retryAt > checkedAt) {
            return { result: { reserved: false, retryAt, ...publicStatus(counters, limits, document, checkedAt) } };
        }

        for (const counter of Object.values(counters)) counter.used += costUnits;

        const changes = { counters };
        if (usesProviderWindow) changes.providerRemaining = document.providerRemaining - costUnits;

        return {
            changes,
            result: {
                reserved: true,
                retryAt: null,
                ...publicStatus(counters, limits, { ...document, ...changes }, checkedAt)
            }
        };
    });
}

function recordProviderObservation({ scope, observation }) {
    return updateQuota(scope, (document) => {
        const { blockedUntil, ...provider } = observation;
        const changes = {};
        if (Number.isFinite(blockedUntil) && blockedUntil > (document?.blockedUntil ?? 0)) {
            changes.blockedUntil = blockedUntil;
        }

        const observedAt = provider.observedAt ?? Date.now();
        if (Number.isFinite(provider.remaining) && provider.remaining >= 0 && Number.isFinite(provider.resetAt) &&
            observedAt >= (document?.provider?.observedAt ?? 0)) {
            changes.provider = { ...provider, observedAt };
            const reportedRemaining = toCounterUnits(provider.remaining);
            changes.providerRemaining = document?.provider?.resetAt === provider.resetAt
                ? Math.min(document.providerRemaining, reportedRemaining)
                : reportedRemaining;
        }

        return { changes: Object.keys(changes).length ? changes : null };
    });
}

module.exports = {
    getQuotaStatus,
    reserveQuota,
    recordProviderObservation,
    closeQuotaStore: closeMongoConnection
};
