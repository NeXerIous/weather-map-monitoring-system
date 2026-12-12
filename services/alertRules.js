const HOUR_MS = 60 * 60 * 1000;
const RAIN_THRESHOLD = 5;
const WIND_THRESHOLD = 60;

function checkForecastAlerts(forecast, now = Date.now()) {
    const hourly = forecast?.hourly;
    if (!Array.isArray(hourly?.time) || !forecast.timezone) return [];

    let localDate;
    try {
        localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: forecast.timezone });
    } catch {
        return [];
    }

    const alerts = new Map();
    for (const [index, time] of hourly.time.entries()) {
        if (!Number.isFinite(time)) continue;

        // Open-Meteo указывает конец часа, за который рассчитана сумма или максимум.
        const endsAt = time * 1000;
        if (endsAt <= now || endsAt > now + 24 * HOUR_MS) continue;

        const startsAt = endsAt - HOUR_MS;
        const date = localDate.format(startsAt);
        const rain = hourly.rain?.[index];
        const showers = hourly.showers?.[index];
        const gusts = hourly.wind_gusts_10m?.[index];
        const rainTotal = Number.isFinite(rain) && Number.isFinite(showers) ? rain + showers : null;
        for (const [type, value, threshold] of [
            ['heavy_rain', rainTotal, RAIN_THRESHOLD],
            ['wind_gusts', gusts, WIND_THRESHOLD]
        ]) {
            if (!Number.isFinite(value) || value < threshold) continue;
            const key = `${type}:${date}`;
            const previous = alerts.get(key);
            if (!previous || startsAt < previous.startsAt.getTime()) {
                alerts.set(key, { key, type, value, startsAt: new Date(startsAt), timezone: forecast.timezone });
            }
        }
    }
    return [...alerts.values()];
}

module.exports = { checkForecastAlerts, HOUR_MS };
