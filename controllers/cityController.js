const { City, User, sequelize } = require('../models');
const { isSameCity } = require('../services/savedCities');

const MAX_CITY_ID = 2 ** 31 - 1;

function toFiniteNumber(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) {
        return null;
    }

    const number = Number(value);

    return Number.isFinite(number) ? number : null;
}

function validateCityPayload(body) {
    if (typeof body !== 'object' || body === null) {
        return 'Укажите данные города';
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const latitude = toFiniteNumber(body.latitude);
    const longitude = toFiniteNumber(body.longitude);

    if (!name) {
        return 'Укажите название города';
    }

    if (name.length > 255) {
        return 'Название города слишком длинное';
    }

    if (latitude === null || latitude < -90 || latitude > 90) {
        return 'Широта должна быть числом от -90 до 90';
    }

    if (longitude === null || longitude < -180 || longitude > 180) {
        return 'Долгота должна быть числом от -180 до 180';
    }

    return null;
}

function cityNotFound(res) {
    return res.status(404).json({ error: { message: 'Город не найден' } });
}

async function getCities(req, res) {
    const cities = await City.findAll({
        where: { userId: req.user.id },
        order: [['createdAt', 'DESC']]
    });

    res.status(200).json(cities);
}

async function getCitiesGeoJSON(req, res) {
    const cities = await City.findAll({
        where: { userId: req.user.id },
        order: [['name', 'ASC']]
    });

    res.status(200).json({
        type: 'FeatureCollection',
        features: cities.map((city) => {
            return {
                type: 'Feature',
                geometry: {
                    type: 'Point',
                    coordinates: [city.longitude, city.latitude]
                },
                properties: {
                    id: city.id,
                    name: city.name,
                    country: city.country,
                    countryCode: city.countryCode,
                    admin1: city.admin1,
                    alertsEnabled: city.alertsEnabled
                }
            };
        })
    });
}

async function createCity(req, res) {
    const validationError = validateCityPayload(req.body);

    if (validationError) {
        return res.status(400).json({
            error: {
                message: validationError
            }
        });
    }

    const name = req.body.name.trim();
    const latitude = toFiniteNumber(req.body.latitude);
    const longitude = toFiniteNumber(req.body.longitude);
    const externalId = typeof req.body.externalId === 'string' && req.body.externalId.trim()
        ? req.body.externalId.trim()
        : `${name.toLowerCase().slice(0, 200)}@${latitude.toFixed(4)},${longitude.toFixed(4)}`;
    const userId = req.user.id;

    if (externalId.length > 255 || ['country', 'countryCode', 'admin1'].some((key) =>
        typeof req.body[key] === 'string' && req.body[key].length > 255)) {
        return res.status(400).json({ error: { message: 'Данные города слишком длинные' } });
    }

    try {
        const result = await sequelize.transaction(async (transaction) => {
            // Два одновременных сохранения одного пользователя выполняются по очереди.
            const user = await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
            if (!user) {
                return { status: 401, message: 'Пользователь не найден' };
            }

            const cities = await City.findAll({
                where: { userId },
                attributes: ['externalId', 'latitude', 'longitude'],
                transaction
            });
            if (cities.some((city) => isSameCity(city, { externalId, latitude, longitude }))) {
                return { status: 409, message: 'Город уже сохранён' };
            }

            const city = await City.create({
                externalId,
                name,
                country: typeof req.body.country === 'string' ? req.body.country : null,
                countryCode: typeof req.body.countryCode === 'string' ? req.body.countryCode : null,
                admin1: typeof req.body.admin1 === 'string' ? req.body.admin1 : null,
                latitude,
                longitude,
                userId
            }, { transaction });
            return { city };
        });

        if (result.message) {
            return res.status(result.status).json({ error: { message: result.message } });
        }
        res.status(201).json(result.city);
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(409).json({
                error: {
                    message: 'Город уже сохранён'
                }
            });
        }

        throw error;
    }
}

async function deleteCity(req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > MAX_CITY_ID) {
        return cityNotFound(res);
    }

    const deleted = await City.destroy({
        where: {
            id,
            userId: req.user.id
        }
    });

    if (!deleted) {
        return cityNotFound(res);
    }

    res.status(204).send();
}

async function setCityAlerts(req, res) {
    const { enabled } = req.body || {};
    if (typeof enabled !== 'boolean') {
        return res.status(400).json({ error: { message: 'Укажите, включены ли алерты' } });
    }

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1 || id > MAX_CITY_ID) {
        return cityNotFound(res);
    }

    const [updated] = await City.update({ alertsEnabled: enabled }, {
        where: { id, userId: req.user.id }
    });
    if (!updated) {
        return cityNotFound(res);
    }

    res.json({ alertsEnabled: enabled });
}

module.exports = {
    getCities,
    getCitiesGeoJSON,
    createCity,
    deleteCity,
    setCityAlerts
};
