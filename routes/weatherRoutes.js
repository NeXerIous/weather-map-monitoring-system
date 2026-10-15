const express = require('express');
const weatherController = require('../controllers/weatherController');

const router = express.Router();

router.get('/', weatherController.getAllWeather);
router.get('/:id', weatherController.getWeatherById);
router.post('/', weatherController.createWeather);
router.put('/:id', weatherController.updateWeather);
router.delete('/:id', weatherController.deleteWeather);

module.exports = router;
