module.exports = (sequelize, DataTypes) => {
    return sequelize.define('City', {
        id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true
        },
        externalId: {
            type: DataTypes.STRING,
            allowNull: false,
            unique: true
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
        }
    }, {
        tableName: 'cities',
        timestamps: true,
        updatedAt: false
    });
};
