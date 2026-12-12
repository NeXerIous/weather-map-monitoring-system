const express = require('express');
const cors = require('cors');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const cityRoutes = require('./routes/cityRoutes');
const forecastRoutes = require('./routes/forecastRoutes');
const geocodingRoutes = require('./routes/geocodingRoutes');
const alertRoutes = require('./routes/alertRoutes');
const demoAlertRoute = require('./routes/demoAlertRoute');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.use(express.json());
app.use(cors());

if (!process.env.JWT_SECRET) {
    throw new Error('Не задана переменная JWT_SECRET в файле .env');
}

app.use('/auth', authRoutes);
app.use('/profile', profileRoutes);
app.use('/cities', cityRoutes);
app.use('/forecast', forecastRoutes);
app.use('/geocoding', geocodingRoutes);
app.use('/alerts', alertRoutes);
app.get('/health', (req, res) => res.json({ status: 'ok' }));
app.post('/internal/alerts/demo', demoAlertRoute);
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
