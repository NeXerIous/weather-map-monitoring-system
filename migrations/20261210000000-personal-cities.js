module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            await queryInterface.addConstraint('cities', {
                fields: ['userId', 'externalId'],
                type: 'unique',
                name: 'cities_user_external_id_unique',
                transaction
            });
            await queryInterface.removeConstraint('cities', 'cities_externalId_key', { transaction });
            await queryInterface.addColumn('cities', 'alertsEnabled', {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: false
            }, { transaction });
        });
    },

    async down(queryInterface) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            await queryInterface.addConstraint('cities', {
                fields: ['externalId'],
                type: 'unique',
                name: 'cities_externalId_key',
                transaction
            });
            await queryInterface.removeConstraint('cities', 'cities_user_external_id_unique', { transaction });
            await queryInterface.removeColumn('cities', 'alertsEnabled', { transaction });
        });
    }
};
