module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            await queryInterface.createTable('weather_alerts', {
                id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
                userId: {
                    type: Sequelize.INTEGER,
                    allowNull: false,
                    references: { model: 'users', key: 'id' },
                    onDelete: 'CASCADE'
                },
                cityId: {
                    type: Sequelize.INTEGER,
                    references: { model: 'cities', key: 'id' },
                    onDelete: 'SET NULL'
                },
                cityName: { type: Sequelize.STRING, allowNull: false },
                type: { type: Sequelize.STRING, allowNull: false },
                startsAt: { type: Sequelize.DATE, allowNull: false },
                timezone: { type: Sequelize.STRING, allowNull: false },
                value: { type: Sequelize.DOUBLE, allowNull: false },
                source: { type: Sequelize.STRING, allowNull: false },
                deduplicationKey: { type: Sequelize.STRING },
                readAt: { type: Sequelize.DATE },
                createdAt: {
                    type: Sequelize.DATE,
                    allowNull: false,
                    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
                }
            }, { transaction });
            await queryInterface.addIndex('weather_alerts', ['userId', 'deduplicationKey'], {
                unique: true,
                transaction
            });
            await queryInterface.addIndex('weather_alerts', ['userId', 'createdAt'], { transaction });
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('weather_alerts');
    }
};
