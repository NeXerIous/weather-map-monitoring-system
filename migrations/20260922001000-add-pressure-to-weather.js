module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn('weather', 'pressure', {
            type: Sequelize.INTEGER,
            allowNull: false,
            defaultValue: 1013
        });
    },

    async down(queryInterface) {
        await queryInterface.removeColumn('weather', 'pressure');
    }
};
