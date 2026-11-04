module.exports = (sequelize, DataTypes) => {
    return sequelize.define('WeatherCache', {
        cacheKey: {
            type: DataTypes.STRING,
            primaryKey: true
        },
        payload: {
            type: DataTypes.JSONB,
            allowNull: false
        },
        fetchedAt: {
            type: DataTypes.DATE,
            allowNull: false
        }
    }, {
        tableName: 'weather_cache',
        timestamps: false
    });
};
