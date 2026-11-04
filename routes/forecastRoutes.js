const express = require('express');
const forecastController = require('../controllers/forecastController');

const router = express.Router();

router.get('/point', forecastController.getForecastPoint);
router.get('/grid', forecastController.getForecastGrid);

module.exports = router;
