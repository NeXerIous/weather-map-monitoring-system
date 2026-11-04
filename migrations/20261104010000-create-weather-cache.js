module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('weather_cache', {
            cacheKey: {
                type: Sequelize.STRING,
                primaryKey: true,
                allowNull: false
            },
            payload: {
                type: Sequelize.JSONB,
                allowNull: false
            },
            fetchedAt: {
                type: Sequelize.DATE,
                allowNull: false
            }
        });

        await queryInterface.addIndex('weather_cache', ['fetchedAt']);
    },

    async down(queryInterface) {
        await queryInterface.dropTable('weather_cache');
    }
};
