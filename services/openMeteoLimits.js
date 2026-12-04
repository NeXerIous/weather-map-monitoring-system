const { setTimeout: wait } = require('node:timers/promises');
const { reserveQuota, getQuotaStatus, recordProviderObservation } = require('./openMeteoQuotaStore');
const { WORLD_WARMUP_COST } = require('./worldImages');

const SHARED_QUOTA = {
    scope: 'open-meteo',
    limits: { minute: 550, hour: 4600, day: 9000 }
};
const FORECAST_HOST = 'api.open-meteo.com';
const UPSTREAM_TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS) || 8000;
const WARMUP_MINUTE_LIMIT = 450;

// Наши запросы прогнозов используют один набор моделей и покрывают меньше 14 дней.
function estimateRequestCost(url) {
    const coordinates = url.searchParams.get('latitude')?.split(',').length ?? 1;
    const variables = ['current', 'minutely_15', 'hourly', 'daily'].reduce((count, parameter) => {
        return count + (url.searchParams.get(parameter)?.split(',').length ?? 0);
    }, 0);

    return coordinates * Math.max(1, variables / 10);
}

function readNumberHeader(headers, name) {
    const raw = headers.get(name);
    if (raw === null || raw.trim() === '') return null;

    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : null;
}

function quotaError(retryAt, message = 'Временно исчерпан лимит запросов к Open-Meteo. Попробуйте позже.') {
    const error = new Error(message);
    error.name = 'UpstreamError';
    error.status = 429;
    error.retryAt = retryAt;
    return error;
}

async function useQuotaStore(operation) {
    try {
        return await operation();
    } catch (cause) {
        const error = new Error('Общий счётчик квоты Open-Meteo недоступен. Проверьте подключение к MongoDB.', { cause });
        error.name = 'UpstreamError';
        error.status = 503;
        throw error;
    }
}

async function getRateStats() {
    const checkedAt = Date.now();
    const status = await useQuotaStore(() => getQuotaStatus({ ...SHARED_QUOTA, now: checkedAt }));
    return { checkedAt, ...status, worldWarmupCost: WORLD_WARMUP_COST };
}

async function checkWarmupBudget(estimatedCost) {
    const { windows, provider } = await getRateStats();
    if (estimatedCost > windows.day.remaining) {
        throw quotaError(windows.day.resetsAt, 'На оставшиеся пакеты не хватает суточного бюджета проекта.');
    }
    const providerRemaining = provider?.estimatedRemaining ?? provider?.remaining;
    if (provider?.windowSeconds === 86400 && provider.resetAt > Date.now()
        && Number.isFinite(providerRemaining) && estimatedCost > providerRemaining) {
        throw quotaError(provider.resetAt, 'Последнего известного суточного остатка Open-Meteo не хватает на прогрев.');
    }
}

async function waitForReservation(cost, maxWaitMs, warmup) {
    const deadline = Date.now() + maxWaitMs;
    const limits = warmup ? { ...SHARED_QUOTA.limits, minute: WARMUP_MINUTE_LIMIT } : SHARED_QUOTA.limits;

    for (;;) {
        const attempt = await useQuotaStore(() => reserveQuota({ ...SHARED_QUOTA, cost, limits }));
        if (attempt.reserved) return;

        if (attempt.retryAt > deadline) throw quotaError(attempt.retryAt);
        await wait(Math.max(1, attempt.retryAt - Date.now()));
    }
}

function providerObservation(response, cost) {
    const observedAt = Date.now();
    const remaining = readNumberHeader(response.headers, 'x-ratelimit-remaining');
    const reset = readNumberHeader(response.headers, 'x-ratelimit-reset');
    const resetAt = reset === null ? null : reset * 1000;
    let blockedUntil = null;

    if (response.status === 429) {
        const retryAfter = readNumberHeader(response.headers, 'retry-after');
        const pauseMs = retryAfter === null ? 15_000 : Math.max(1000, retryAfter * 1000 + 500);
        const reportedWait = remaining !== null && remaining < cost ? resetAt ?? 0 : 0;
        blockedUntil = Math.max(observedAt + pauseMs, reportedWait);
    }

    return {
        observedAt,
        remaining,
        limit: readNumberHeader(response.headers, 'x-ratelimit-limit'),
        windowSeconds: readNumberHeader(response.headers, 'x-ratelimit-window'),
        resetAt,
        lastCost: readNumberHeader(response.headers, 'x-ratelimit-cost'),
        blockedUntil
    };
}

async function pacedFetch(url, { maxWaitMs = 1500, warmup = false } = {}) {
    const cost = estimateRequestCost(url);
    await waitForReservation(cost, maxWaitMs, warmup);
    const response = await fetch(url, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
    const observation = providerObservation(response, cost);
    const hasQuotaHeaders = observation.remaining !== null && observation.resetAt !== null;

    // У геокодинга свой хост. Учитываем его запросы в бюджете проекта,
    // но показываем фактические заголовки только от сервера прогнозов.
    if (url.hostname === FORECAST_HOST && (hasQuotaHeaders || observation.blockedUntil !== null)) {
        await useQuotaStore(() => recordProviderObservation({ scope: SHARED_QUOTA.scope, observation }));
    }

    if (observation.blockedUntil !== null) throw quotaError(observation.blockedUntil);
    return response;
}

module.exports = { pacedFetch, getRateStats, estimateRequestCost, checkWarmupBudget };
