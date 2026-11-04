module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('cities', {
            id: {
                type: Sequelize.INTEGER,
                autoIncrement: true,
                primaryKey: true,
                allowNull: false
            },
            externalId: {
                type: Sequelize.STRING,
                allowNull: false,
                unique: true
            },
            name: {
                type: Sequelize.STRING,
                allowNull: false
            },
            country: {
                type: Sequelize.STRING,
                allowNull: true
            },
            countryCode: {
                type: Sequelize.STRING,
                allowNull: true
            },
            admin1: {
                type: Sequelize.STRING,
                allowNull: true
            },
            latitude: {
                type: Sequelize.DOUBLE,
                allowNull: false
            },
            longitude: {
                type: Sequelize.DOUBLE,
                allowNull: false
            },
            userId: {
                type: Sequelize.INTEGER,
                allowNull: true,
                references: {
                    model: 'users',
                    key: 'id'
                },
                onUpdate: 'CASCADE',
                onDelete: 'SET NULL'
            },
            createdAt: {
                type: Sequelize.DATE,
                allowNull: false,
                defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
            }
        });

        await queryInterface.addIndex('cities', ['latitude', 'longitude']);
    },

    async down(queryInterface) {
        await queryInterface.dropTable('cities');
    }
};
