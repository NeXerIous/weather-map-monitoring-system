const express = require('express');
const forecastController = require('../controllers/forecastController');
const openMeteo = require('../services/openMeteo');
const forecastTileController = require('../controllers/forecastTileController');

const router = express.Router();

router.get('/point', forecastController.getForecastPoint);
router.get('/grid', forecastController.getForecastGrid);
router.get('/rate-limit', (req, res) => res.status(200).json(openMeteo.getRateStats()));
router.get('/tiles/:layer/:z/:x/:y.png', forecastTileController.getWeatherTile);
router.get('/world/meta.json', forecastTileController.getWorldMeta);
router.get('/world/:layer/:hour.png', forecastTileController.getWorldImage);

module.exports = router;
