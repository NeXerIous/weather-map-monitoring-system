module.exports = (sequelize, DataTypes) => {
    return sequelize.define('City', {
        id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true
        },
        externalId: {
            type: DataTypes.STRING,
            allowNull: false
        },
        name: {
            type: DataTypes.STRING,
            allowNull: false,
            validate: {
                notEmpty: true
            }
        },
        country: {
            type: DataTypes.STRING,
            allowNull: true
        },
        countryCode: {
            type: DataTypes.STRING,
            allowNull: true
        },
        admin1: {
            type: DataTypes.STRING,
            allowNull: true
        },
        latitude: {
            type: DataTypes.DOUBLE,
            allowNull: false,
            validate: {
                min: -90,
                max: 90
            }
        },
        longitude: {
            type: DataTypes.DOUBLE,
            allowNull: false,
            validate: {
                min: -180,
                max: 180
            }
        },
        userId: {
            type: DataTypes.INTEGER,
            allowNull: true
        },
        alertsEnabled: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false
        }
    }, {
        tableName: 'cities',
        timestamps: true,
        updatedAt: false,
        indexes: [{
            name: 'cities_user_external_id_unique',
            unique: true,
            fields: ['userId', 'externalId']
        }]
    });
};
