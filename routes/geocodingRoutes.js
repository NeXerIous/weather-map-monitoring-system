const express = require('express');
const forecastController = require('../controllers/forecastController');

const router = express.Router();

router.get('/search', forecastController.searchGeocoding);

module.exports = router;
