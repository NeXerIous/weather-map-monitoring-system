const express = require('express');
const authController = require('../controllers/authController');

const router = express.Router();

router.post('/register/request-code', authController.requestRegistrationCode);
router.post('/register', authController.register);
router.post('/login', authController.login);

module.exports = router;
