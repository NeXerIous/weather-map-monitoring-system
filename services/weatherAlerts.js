const { Op } = require('sequelize');
const { sequelize, City, User, WeatherAlert } = require('../models');
const openMeteo = require('./openMeteo');
const { checkForecastAlerts, HOUR_MS } = require('./alertRules');

const BATCH_SIZE = 20;
const DEFAULT_DEMO_CITY = { name: 'Минск', latitude: 53.9, longitude: 27.56, countryCode: 'BY' };

function alertPayload(alert) {
    const { id, cityId, cityName, latitude = null, longitude = null, countryCode = null,
        type, startsAt, timezone, value, createdAt, readAt, source } = alert;
    return { id, cityId, cityName, latitude, longitude, countryCode, type, startsAt, timezone, value, createdAt, readAt, source };
}

function alertValues(userId, city, forecastAlert, source) {
    return {
        userId,
        cityId: city.id ?? null,
        cityName: city.name,
        latitude: city.latitude ?? null,
        longitude: city.longitude ?? null,
        countryCode: city.countryCode ?? null,
        type: forecastAlert.type,
        startsAt: forecastAlert.startsAt,
        timezone: forecastAlert.timezone,
        value: forecastAlert.value,
        source
    };
}

async function saveForecastAlert(city, forecastAlert, notifyUser) {
    const alert = await sequelize.transaction(async (transaction) => {
        // Пока загружался прогноз, пользователь мог выключить подписку или удалить город.
        const subscribedCity = await City.findOne({
            where: { id: city.id, userId: city.userId, alertsEnabled: true },
            transaction,
            lock: transaction.LOCK.UPDATE
        });
        if (!subscribedCity) return null;

        const [record, created] = await WeatherAlert.findOrCreate({
            where: { userId: city.userId, deduplicationKey: `${city.id}:${forecastAlert.key}` },
            defaults: alertValues(city.userId, subscribedCity, forecastAlert, 'forecast'),
            transaction
        });
        return created ? record : null;
    });

    if (alert) notifyUser(city.userId, alertPayload(alert));
}

async function checkSubscribedCities(notifyUser) {
    const cities = await City.findAll({ where: { alertsEnabled: true, userId: { [Op.ne]: null } } });
    const citiesByPoint = new Map();
    for (const city of cities) {
        const key = `${city.latitude},${city.longitude}`;
        if (!citiesByPoint.has(key)) citiesByPoint.set(key, []);
        citiesByPoint.get(key).push(city);
    }

    const groups = [...citiesByPoint.values()];
    for (let offset = 0; offset < groups.length; offset += BATCH_SIZE) {
        const batch = groups.slice(offset, offset + BATCH_SIZE);
        const forecasts = await openMeteo.fetchAlertForecasts(batch.map(([city]) => city));
        for (const [index, forecast] of forecasts.entries()) {
            for (const forecastAlert of checkForecastAlerts(forecast)) {
                for (const city of batch[index]) {
                    await saveForecastAlert(city, forecastAlert, notifyUser);
                }
            }
        }
    }
}

function startAlertChecks(notifyUser) {
    let checking = false;
    async function check() {
        if (checking) return;
        checking = true;
        try {
            await checkSubscribedCities(notifyUser);
        } catch (error) {
            console.error(`Проверка алертов завершилась с ошибкой: ${error.message}`);
        } finally {
            checking = false;
        }
    }

    check();
    const timer = setInterval(check, HOUR_MS);
    timer.unref();
    return () => clearInterval(timer);
}

async function sendDemoAlerts({ all, email }, notifyUser) {
    const users = await User.findAll({ where: all ? {} : { email }, attributes: ['id'] });
    if (!all && users.length === 0) return null;

    const now = Date.now();
    const forecast = {
        timezone: 'Europe/Minsk',
        hourly: {
            time: [((Math.ceil(now / HOUR_MS) + 1) * HOUR_MS) / 1000],
            rain: [6],
            showers: [1],
            wind_gusts_10m: [30]
        }
    };
    const [forecastAlert] = checkForecastAlerts(forecast, now);
    for (const user of users) {
        const city = await City.findOne({
            where: { userId: user.id, alertsEnabled: true },
            order: [['id', 'ASC']]
        });
        const alert = await WeatherAlert.create(alertValues(
            user.id,
            city ?? DEFAULT_DEMO_CITY,
            forecastAlert,
            'demo'
        ));
        notifyUser(user.id, alertPayload(alert));
    }
    return users.length;
}

module.exports = { alertPayload, checkSubscribedCities, sendDemoAlerts, startAlertChecks };
