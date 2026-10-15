module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('weather', {
            id: {
                type: Sequelize.INTEGER,
                autoIncrement: true,
                primaryKey: true,
                allowNull: false
            },
            city: {
                type: Sequelize.STRING,
                allowNull: false
            },
            temperature: {
                type: Sequelize.INTEGER,
                allowNull: false
            },
            description: {
                type: Sequelize.STRING,
                allowNull: false,
                defaultValue: ''
            },
            humidity: {
                type: Sequelize.INTEGER,
                allowNull: false
            }
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('weather');
    }
};
