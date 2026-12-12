module.exports = (sequelize, DataTypes) => {
    return sequelize.define('RegistrationCode', {
        email: { type: DataTypes.STRING, allowNull: false, primaryKey: true },
        digest: { type: DataTypes.STRING(64), allowNull: false },
        expiresAt: { type: DataTypes.DATE, allowNull: false },
        resendAt: { type: DataTypes.DATE, allowNull: false },
        failedAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }
    }, {
        tableName: 'registration_codes',
        timestamps: false
    });
};
