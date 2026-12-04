const { City } = require('../models');

const COORDINATE_DUPLICATE_PRECISION = 0.001;

function toFiniteNumber(value) {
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

    if (latitude === null || latitude < -90 || latitude > 90) {
        return 'Широта должна быть числом от -90 до 90';
    }

    if (longitude === null || longitude < -180 || longitude > 180) {
        return 'Долгота должна быть числом от -180 до 180';
    }

    return null;
}

async function cityWithSameCoordinatesExists(latitude, longitude) {
    const cities = await City.findAll({
        attributes: ['latitude', 'longitude']
    });

    return cities.some((city) => {
        return Math.abs(city.latitude - latitude) < COORDINATE_DUPLICATE_PRECISION
            && Math.abs(city.longitude - longitude) < COORDINATE_DUPLICATE_PRECISION;
    });
}

async function getCities(req, res) {
    const cities = await City.findAll({
        order: [['createdAt', 'DESC']]
    });

    res.status(200).json(cities);
}

async function getCitiesGeoJSON(req, res) {
    const cities = await City.findAll({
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
                    admin1: city.admin1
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
        : `${name.toLowerCase()}@${latitude.toFixed(4)},${longitude.toFixed(4)}`;

    const existingByExternalId = await City.findOne({
        where: {
            externalId: externalId
        }
    });

    if (existingByExternalId) {
        return res.status(409).json({
            error: {
                message: 'Город уже сохранён'
            }
        });
    }

    if (await cityWithSameCoordinatesExists(latitude, longitude)) {
        return res.status(409).json({
            error: {
                message: 'Город с такими координатами уже сохранён'
            }
        });
    }

    try {
        const city = await City.create({
            externalId: externalId,
            name: name,
            country: typeof req.body.country === 'string' ? req.body.country : null,
            countryCode: typeof req.body.countryCode === 'string' ? req.body.countryCode : null,
            admin1: typeof req.body.admin1 === 'string' ? req.body.admin1 : null,
            latitude: latitude,
            longitude: longitude
        });

        res.status(201).json(city);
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
    const deleted = await City.destroy({
        where: {
            id: id
        }
    });

    if (!deleted) {
        return res.status(404).json({
            error: {
                message: 'Город не найден'
            }
        });
    }

    res.status(204).send();
}

module.exports = {
    getCities,
    getCitiesGeoJSON,
    createCity,
    deleteCity
};
