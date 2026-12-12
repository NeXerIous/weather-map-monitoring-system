const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const User = require('./user')(sequelize, DataTypes);
const City = require('./city')(sequelize, DataTypes);
const WeatherCache = require('./weatherCache')(sequelize, DataTypes);
const WeatherAlert = require('./weatherAlert')(sequelize, DataTypes);
const RegistrationCode = require('./registrationCode')(sequelize, DataTypes);

module.exports = {
    sequelize,
    User,
    City,
    WeatherCache,
    WeatherAlert,
    RegistrationCode
};
