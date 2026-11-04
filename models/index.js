const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const User = require('./user')(sequelize, DataTypes);

module.exports = {
    sequelize,
    User
};
