module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            await queryInterface.addColumn('users', 'alertSoundEnabled', {
                type: Sequelize.BOOLEAN,
                allowNull: false,
                defaultValue: false
            }, { transaction });
            await queryInterface.addColumn('weather_alerts', 'latitude', { type: Sequelize.DOUBLE }, { transaction });
            await queryInterface.addColumn('weather_alerts', 'longitude', { type: Sequelize.DOUBLE }, { transaction });
            await queryInterface.addColumn('weather_alerts', 'countryCode', { type: Sequelize.STRING }, { transaction });

            await queryInterface.sequelize.query(`
                UPDATE weather_alerts AS alert
                SET latitude = city.latitude, longitude = city.longitude, "countryCode" = city."countryCode"
                FROM cities AS city
                WHERE alert."cityId" = city.id AND alert."userId" = city."userId"
            `, { transaction });
            await queryInterface.sequelize.query(`
                UPDATE weather_alerts
                SET latitude = 53.9, longitude = 27.56, "countryCode" = 'BY'
                WHERE source = 'demo' AND "cityId" IS NULL AND "cityName" = 'Минск'
            `, { transaction });
        });
    },

    async down(queryInterface) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            await queryInterface.removeColumn('weather_alerts', 'countryCode', { transaction });
            await queryInterface.removeColumn('weather_alerts', 'longitude', { transaction });
            await queryInterface.removeColumn('weather_alerts', 'latitude', { transaction });
            await queryInterface.removeColumn('users', 'alertSoundEnabled', { transaction });
        });
    }
};
