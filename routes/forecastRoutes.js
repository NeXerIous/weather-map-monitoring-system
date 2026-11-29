const express = require('express');
const forecastController = require('../controllers/forecastController');
const forecastTileController = require('../controllers/forecastTileController');

const router = express.Router();

router.get('/point', forecastController.getForecastPoint);
router.get('/grid', forecastController.getForecastGrid);
router.get('/tiles/:layer/:z/:x/:y.png', forecastTileController.getWeatherTile);

module.exports = router;
