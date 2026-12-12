const express = require('express');
const { Op } = require('sequelize');
const authenticateToken = require('../middleware/auth');
const { WeatherAlert } = require('../models');
const { alertPayload } = require('../services/weatherAlerts');

const router = express.Router();
router.use(authenticateToken);

function validAlertId(id) {
    return Number.isInteger(id) && id >= 1 && id <= 2147483647;
}

router.get('/', async (req, res) => {
    const alerts = await WeatherAlert.findAll({
        where: { userId: req.user.id },
        order: [['id', 'DESC']],
        limit: 100
    });
    res.json(alerts.map(alertPayload));
});

router.patch('/read', async (req, res) => {
    const { ids } = req.body ?? {};
    if (!Array.isArray(ids) || ids.length > 100 || !ids.every(validAlertId)) {
        return res.status(400).json({ error: { message: 'Передайте до 100 номеров уведомлений' } });
    }
    if (!ids.length) return res.json({ alerts: [] });

    const where = { id: { [Op.in]: [...new Set(ids)] }, userId: req.user.id };
    await WeatherAlert.update({ readAt: new Date() }, { where: { ...where, readAt: null } });
    const alerts = await WeatherAlert.findAll({ where, order: [['id', 'DESC']] });
    res.json({ alerts: alerts.map(alertPayload) });
});

router.patch('/:id/read', async (req, res) => {
    const id = Number(req.params.id);
    if (!validAlertId(id)) {
        return res.status(400).json({ error: { message: 'Некорректный номер уведомления' } });
    }

    const alert = await WeatherAlert.findOne({ where: { id, userId: req.user.id } });
    if (!alert) return res.status(404).json({ error: { message: 'Уведомление не найдено' } });

    if (!alert.readAt) await alert.update({ readAt: new Date() });
    res.json(alertPayload(alert));
});

module.exports = router;
