const express = require('express');
const forecastController = require('../controllers/forecastController');
const { getRateStats } = require('../services/openMeteoLimits');
const forecastTileController = require('../controllers/forecastTileController');
const iconEuTemperatureController = require('../controllers/iconEuTemperatureController');
const { getAllPreparationStatuses } = require('../services/forecastPreparation');

const router = express.Router();

router.get('/point', forecastController.getForecastPoint);
router.get('/grid', forecastController.getForecastGrid);
router.get('/rate-limit', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await getRateStats());
});
router.get('/preparation', (_req, res) => res.set('Cache-Control', 'no-store').json(getAllPreparationStatuses()));
router.get('/tiles/:layer/:z/:x/:y.png', forecastTileController.getWeatherTile);
router.get('/world/meta.json', forecastTileController.getWorldMeta);
router.get('/world/:layer/:hour.png', forecastTileController.getWorldImage);
router.get('/icon-eu/meta.json', iconEuTemperatureController.getMetadata);
router.get('/icon-eu/temperature/:z/:x/:y.png', iconEuTemperatureController.getTemperatureTile);
router.get('/icon-eu/point', iconEuTemperatureController.getTemperaturePoint);

module.exports = router;
