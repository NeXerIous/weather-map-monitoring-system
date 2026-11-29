const express = require('express');
const forecastController = require('../controllers/forecastController');
const forecastTileController = require('../controllers/forecastTileController');

const router = express.Router();

router.get('/point', forecastController.getForecastPoint);
router.get('/grid', forecastController.getForecastGrid);
router.get('/tiles/temperature/:z/:x/:y.png', forecastTileController.getTemperatureTile);

module.exports = router;
