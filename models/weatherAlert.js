module.exports = (sequelize, DataTypes) => sequelize.define('WeatherAlert', {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    cityId: { type: DataTypes.INTEGER },
    cityName: { type: DataTypes.STRING, allowNull: false },
    latitude: { type: DataTypes.DOUBLE },
    longitude: { type: DataTypes.DOUBLE },
    countryCode: { type: DataTypes.STRING },
    type: { type: DataTypes.STRING, allowNull: false },
    startsAt: { type: DataTypes.DATE, allowNull: false },
    timezone: { type: DataTypes.STRING, allowNull: false },
    value: { type: DataTypes.DOUBLE, allowNull: false },
    source: { type: DataTypes.STRING, allowNull: false },
    deduplicationKey: { type: DataTypes.STRING },
    readAt: { type: DataTypes.DATE }
}, {
    tableName: 'weather_alerts',
    timestamps: true,
    updatedAt: false
});
