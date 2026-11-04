const express = require('express');
require('dotenv').config();

const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const cityRoutes = require('./routes/cityRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.use(express.json());

if (!process.env.JWT_SECRET) {
    throw new Error('Не задана переменная JWT_SECRET в файле .env');
}

app.use('/auth', authRoutes);
app.use('/profile', profileRoutes);
app.use('/cities', cityRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
