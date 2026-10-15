module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.createTable('users', {
            id: {
                type: Sequelize.INTEGER,
                autoIncrement: true,
                primaryKey: true,
                allowNull: false
            },
            email: {
                type: Sequelize.STRING,
                allowNull: false,
                unique: true
            },
            passwordHash: {
                type: Sequelize.STRING,
                allowNull: false
            },
            failedLoginAttempts: {
                type: Sequelize.INTEGER,
                allowNull: false,
                defaultValue: 0
            },
            lockUntil: {
                type: Sequelize.DATE,
                allowNull: true
            }
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('users');
    }
};
