const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const User = require('./user')(sequelize, DataTypes);
const City = require('./city')(sequelize, DataTypes);
const WeatherCache = require('./weatherCache')(sequelize, DataTypes);

module.exports = {
    sequelize,
    User,
    City,
    WeatherCache
};
