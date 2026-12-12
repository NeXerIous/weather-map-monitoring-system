const express = require('express');
const cityController = require('../controllers/cityController');
const authenticateToken = require('../middleware/auth');

const router = express.Router();

router.use(authenticateToken);
router.get('/', cityController.getCities);
router.get('/geojson', cityController.getCitiesGeoJSON);
router.post('/', cityController.createCity);
router.patch('/:id/alerts', cityController.setCityAlerts);
router.delete('/:id', cityController.deleteCity);

module.exports = router;
