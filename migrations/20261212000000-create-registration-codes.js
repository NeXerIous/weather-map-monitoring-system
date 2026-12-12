module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            await queryInterface.createTable('registration_codes', {
                email: { type: Sequelize.STRING, allowNull: false, primaryKey: true },
                digest: { type: Sequelize.STRING(64), allowNull: false },
                expiresAt: { type: Sequelize.DATE, allowNull: false },
                resendAt: { type: Sequelize.DATE, allowNull: false },
                failedAttempts: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 }
            }, { transaction });
            await queryInterface.addIndex('registration_codes', ['expiresAt'], { transaction });
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('registration_codes');
    }
};
