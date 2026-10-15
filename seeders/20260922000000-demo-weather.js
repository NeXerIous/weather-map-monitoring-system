module.exports = {
    async up(queryInterface) {
        await queryInterface.bulkInsert('weather', [
            {
                id: 1,
                city: 'Минск',
                temperature: 18,
                description: 'Облачно',
                humidity: 65,
                pressure: 1013
            },
            {
                id: 2,
                city: 'Брест',
                temperature: 21,
                description: 'Малооблачно',
                humidity: 54,
                pressure: 1015
            }
        ]);
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.bulkDelete('weather', {
            id: {
                [Sequelize.Op.in]: [1, 2]
            }
        });
    }
};
