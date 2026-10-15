const { Weather } = require('../models');

async function getAllWeather(req, res) {
    const weather = await Weather.findAll();

    res.status(200).json(weather);
}

async function getWeatherById(req, res) {
    const id = Number(req.params.id);
    const weatherItem = await Weather.findByPk(id);

    if (!weatherItem) {
        return res.status(404).json({
            error: {
                message: 'Наблюдение за погодой не найдено'
            }
        });
    }

    res.status(200).json(weatherItem);
}

async function createWeather(req, res) {
    const newWeatherItem = await Weather.create(req.body || {});

    res.status(201).json(newWeatherItem);
}

async function updateWeather(req, res) {
    const id = Number.parseInt(req.params.id, 10);
    const weatherItem = await Weather.findByPk(id);

    if (!weatherItem) {
        return res.status(404).json({
            error: {
                message: 'Наблюдение за погодой не найдено'
            }
        });
    }

    await Weather.update(req.body || {}, {
        where: {
            id: id
        }
    });

    const updatedWeatherItem = await Weather.findByPk(id);

    res.status(200).json(updatedWeatherItem);
}

async function deleteWeather(req, res) {
    const id = Number(req.params.id);
    const deleted = await Weather.destroy({
        where: {
            id: id
        }
    });

    if (!deleted) {
        return res.status(404).json({
            error: {
                message: 'Наблюдение за погодой не найдено'
            }
        });
    }

    res.status(204).send();
}

module.exports = {
    getAllWeather,
    getWeatherById,
    createWeather,
    updateWeather,
    deleteWeather
};
