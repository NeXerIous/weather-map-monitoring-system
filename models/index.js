const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const Weather = require('./weather')(sequelize, DataTypes);
const User = require('./user')(sequelize, DataTypes);

module.exports = {
    sequelize,
    Weather,
    User
};
