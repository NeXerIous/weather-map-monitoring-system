const { isSameCity } = require('../services/savedCities');

async function main() {
    const [option, email, ...rest] = process.argv.slice(2);
    if (option !== '--email' || !email?.trim() || rest.length) {
        console.error('Укажите аккаунт: npm run cities:claim -- --email you@example.com');
        process.exitCode = 1;
        return;
    }

    const { City, User, sequelize } = require('../models');

    try {
        const result = await sequelize.transaction(async (transaction) => {
            const user = await User.findOne({
                where: { email: email.trim().toLowerCase() },
                transaction,
                lock: transaction.LOCK.UPDATE
            });
            if (!user) {
                throw new Error('Пользователь с таким email не найден. Сначала зарегистрируйтесь.');
            }

            const personalCities = await City.findAll({ where: { userId: user.id }, transaction });
            const legacyCities = await City.findAll({
                where: { userId: null },
                order: [['id', 'ASC']],
                transaction,
                lock: transaction.LOCK.UPDATE
            });
            const skipped = [];
            let moved = 0;

            for (const city of legacyCities) {
                if (personalCities.some((personalCity) => isSameCity(city, personalCity))) {
                    skipped.push(city.name);
                    continue;
                }

                await city.update({ userId: user.id, alertsEnabled: false }, { transaction });
                personalCities.push(city);
                moved += 1;
            }

            return { email: user.email, moved, skipped };
        });

        console.log(`Перенесено городов в ${result.email}: ${result.moved}.`);
        if (result.skipped.length) {
            console.log(`Уже есть в аккаунте, оставлены в старом списке: ${result.skipped.join(', ')}.`);
        }
    } finally {
        await sequelize.close();
    }
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
