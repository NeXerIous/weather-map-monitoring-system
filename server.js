const { createServer } = require('node:http');
const app = require('./app');
const { attachAlertSockets } = require('./sockets/alertSockets');
const { startAlertChecks } = require('./services/weatherAlerts');

const port = process.env.PORT || 3000;
const server = createServer(app);
const { notifyUser } = attachAlertSockets(server);
app.locals.notifyAlert = notifyUser;

server.listen(port, () => {
    console.log(`Сервер запущен на порту ${port}`);
    if (process.env.ALERT_CHECKS_ENABLED !== 'false') {
        const stopChecks = startAlertChecks(notifyUser);
        server.on('close', stopChecks);
    }
});
