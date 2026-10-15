module.exports = (sequelize, DataTypes) => {
    return sequelize.define('Weather', {
        id: {
            type: DataTypes.INTEGER,
            autoIncrement: true,
            primaryKey: true
        },
        city: {
            type: DataTypes.STRING,
            allowNull: false,
            validate: {
                notEmpty: true
            }
        },
        temperature: {
            type: DataTypes.INTEGER,
            allowNull: false,
            validate: {
                isInt: true
            }
        },
        description: {
            type: DataTypes.STRING,
            allowNull: false,
            defaultValue: ''
        },
        humidity: {
            type: DataTypes.INTEGER,
            allowNull: false,
            validate: {
                isInt: true,
                min: 0,
                max: 100
            }
        },
        pressure: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 1013,
            validate: {
                isInt: true
            }
        }
    }, {
        tableName: 'weather',
        timestamps: false
    });
};
