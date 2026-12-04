require('dotenv').config({ quiet: true });

const { getRateStats } = require('../services/openMeteoLimits');
const { closeQuotaStore } = require('../services/openMeteoQuotaStore');

const WINDOW_LABELS = { minute: 'Минута', hour: 'Час', day: 'Сутки' };
const PROVIDER_WINDOW_LABELS = { 60: 'минута', 3600: 'час', 86400: 'сутки' };
const numbers = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 });
const times = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
    timeZoneName: 'short'
});

async function main() {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && args[0] !== '--json')) {
        throw new Error('Использование: npm run forecast:quota [-- --json]');
    }

    const snapshot = await getRateStats();
    if (args.includes('--json')) {
        console.log(JSON.stringify(snapshot, null, 2));
        return;
    }

    const { checkedAt, windows, provider, worldWarmupCost } = snapshot;
    console.log(`Бюджет Open-Meteo по запросам проекта · ${times.format(checkedAt)}`);
    console.table(Object.entries(WINDOW_LABELS).map(([name, label]) => {
        const { used, limit, remaining, resetsAt } = windows[name];
        return {
            Окно: label,
            Потрачено: numbers.format(used),
            Лимит: numbers.format(limit),
            Остаток: numbers.format(remaining),
            Сброс: times.format(resetsAt)
        };
    }));

    if (Number.isFinite(provider?.observedAt)) {
        const window = PROVIDER_WINDOW_LABELS[provider.windowSeconds] ?? 'не указано';
        const active = provider.resetAt > checkedAt;
        const limit = provider.limit === null ? 'лимит не указан' : `из ${numbers.format(provider.limit)}`;
        console.log(`Последний ответ Open-Meteo: ${window}, остаток ${numbers.format(provider.remaining)} ${limit}.`);
        console.log(`Получен ${times.format(provider.observedAt)}, ${active ? 'сброс' : 'окно завершилось'} ${times.format(provider.resetAt)}.`);
    } else {
        console.log('Данных об остатке от Open-Meteo пока нет.');
    }
    if (provider?.blockedUntil > checkedAt) {
        console.log(`Пауза по ответу Open-Meteo до ${times.format(provider.blockedUntil)}.`);
    }

    const enoughForWorld = windows.day.remaining >= worldWarmupCost;
    console.log(`Полный прогрев мира: около ${numbers.format(worldWarmupCost)} ед. ${enoughForWorld
        ? 'Суточного бюджета проекта хватит.'
        : 'Суточного бюджета проекта пока не хватит.'}`);
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
}).finally(closeQuotaStore);
