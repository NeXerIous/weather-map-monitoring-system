const express = require('express');
require('dotenv').config();

const weatherRoutes = require('./routes/weatherRoutes');
const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

if (!process.env.JWT_SECRET) {
    throw new Error('Не задана переменная JWT_SECRET в файле .env');
}

app.use('/auth', authRoutes);
app.use('/profile', profileRoutes);
app.use('/weather', weatherRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

app.listen(port, () => {
    console.log(`Сервер запущен на порту ${port}`);
});
