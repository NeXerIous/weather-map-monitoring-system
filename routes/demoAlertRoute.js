const { sendDemoAlerts } = require('../services/weatherAlerts');

async function demoAlertRoute(req, res, next) {
    const localAddresses = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
    const secret = process.env.DEMO_ALERT_SECRET;
    if (!secret || !localAddresses.includes(req.socket.remoteAddress)
        || req.get('Authorization') !== `Bearer ${secret}`) {
        return next();
    }

    const all = req.body?.all === true;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (all === Boolean(email)) {
        return res.status(400).json({ error: { message: 'Выбери один аккаунт или всех пользователей' } });
    }

    const count = await sendDemoAlerts({ all, email }, req.app.locals.notifyAlert);
    if (count === null) return res.status(404).json({ error: { message: 'Аккаунт не найден' } });
    res.json({ count });
}

module.exports = demoAlertRoute;
