require('dotenv').config();

async function main() {
    const args = process.argv.slice(2);
    const all = args.length === 1 && args[0] === '--all';
    const email = args.length === 2 && args[0] === '--user' ? args[1].trim() : '';
    if (!all && !email) throw new Error('npm run alerts:demo -- --user email@example.com или --all');
    if (!process.env.DEMO_ALERT_SECRET) throw new Error('Задай DEMO_ALERT_SECRET и запусти сервер с этим значением');

    const port = process.env.PORT || 3000;
    const response = await fetch(`http://127.0.0.1:${port}/internal/alerts/demo`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${process.env.DEMO_ALERT_SECRET}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(all ? { all } : { email }),
        signal: AbortSignal.timeout(10000)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message ?? 'Сервер не отправил демо-алерт');
    console.log(`Демо-алерт сохранён для пользователей: ${result.count}`);
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
