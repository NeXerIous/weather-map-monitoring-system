const express = require('express');
const authController = require('../controllers/authController');
const authenticateToken = require('../middleware/auth');

const router = express.Router();

router.get('/', authenticateToken, authController.getProfile);
router.patch('/alerts-sound', authenticateToken, authController.setAlertSound);

module.exports = router;
