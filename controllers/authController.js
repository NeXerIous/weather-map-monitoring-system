const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Validator } = require('sequelize');
const { User, sequelize } = require('../models');
const { issueRegistrationCode, confirmRegistration } = require('../services/registrationCodes');

const EMAIL_IN_USE = 'Пользователь с таким email уже существует';
const INVALID_CREDENTIALS = 'Неверный email или пароль';
const LOGIN_ATTEMPTS = 5;
const LOCK_TIME_MS = 5 * 60 * 1000;
const CODE_REQUESTS_PER_MINUTE = 20;
const codeRequestsByIp = new Map();
let codeRequestWindowEnds = 0;

function registrationEmail(email) {
    if (typeof email !== 'string') return null;
    const normalizedEmail = email.trim().toLowerCase();
    return normalizedEmail.length <= 255 && Validator.isEmail(normalizedEmail) ? normalizedEmail : null;
}

function codeRequestRetryAfter(ip) {
    const now = Date.now();
    if (now >= codeRequestWindowEnds) {
        codeRequestsByIp.clear();
        codeRequestWindowEnds = now + 60_000;
    }

    const used = codeRequestsByIp.get(ip) ?? 0;
    if (used >= CODE_REQUESTS_PER_MINUTE) return Math.ceil((codeRequestWindowEnds - now) / 1000);
    codeRequestsByIp.set(ip, used + 1);
    return 0;
}

function replyWithRetryAfter(res, retryAfter, message) {
    return res.set('Retry-After', String(retryAfter)).status(429).json({ error: { message }, retryAfter });
}

async function requestRegistrationCode(req, res) {
    const email = registrationEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: { message: 'Укажите действительную почту' } });

    const ipRetryAfter = codeRequestRetryAfter(req.ip);
    if (ipRetryAfter) {
        return replyWithRetryAfter(res, ipRetryAfter, 'Слишком много запросов кода. Попробуйте позже');
    }

    const result = await issueRegistrationCode(email);
    if (result.status === 'email-in-use') {
        return res.status(409).json({ error: { message: EMAIL_IN_USE } });
    }
    if (result.status === 'cooldown') {
        return replyWithRetryAfter(res, result.retryAfter, 'Подождите перед повторной отправкой кода');
    }
    if (result.status === 'delivery-failed') {
        return res.status(503).json({ error: { message: 'Не удалось отправить код. Попробуйте ещё раз позже' } });
    }

    res.json({ retryAfter: result.retryAfter });
}

async function register(req, res) {
    const { password, code } = req.body || {};
    const email = registrationEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: { message: 'Укажите действительную почту' } });

    if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
        return res.status(400).json({
            error: { message: 'Пароль должен содержать не менее 8 символов и не более 72 байт' }
        });
    }

    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: { message: 'Введите шестизначный код из письма' } });
    }

    const result = await confirmRegistration(email, code, password);
    if (result.status === 'email-in-use') {
        return res.status(409).json({ error: { message: EMAIL_IN_USE } });
    }
    if (result.status === 'expired') {
        return res.status(400).json({ error: { message: 'Код истёк. Запросите новый' } });
    }
    if (result.status === 'attempts-exhausted') {
        return res.status(400).json({ error: { message: 'Попытки закончились. Запросите новый код' } });
    }
    if (result.status === 'wrong-code') {
        return res.status(400).json({ error: { message: 'Неверный код' } });
    }

    res.status(201).json({ id: result.user.id, email: result.user.email });
}

async function login(req, res) {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        return res.status(400).json({
            error: {
                message: 'Укажите email и пароль'
            }
        });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const result = await sequelize.transaction(async (transaction) => {
        const user = await User.findOne({
            where: { email: normalizedEmail },
            transaction,
            lock: transaction.LOCK.UPDATE
        });

        if (!user) return { status: 401, message: INVALID_CREDENTIALS };

        const currentTime = new Date();
        if (user.lockUntil && user.lockUntil > currentTime) {
            return { status: 423, message: 'Вход временно заблокирован. Попробуйте позже' };
        }

        const passwordIsCorrect = await bcrypt.compare(password, user.passwordHash);
        if (!passwordIsCorrect) {
            const failedLoginAttempts = user.failedLoginAttempts + 1;
            if (failedLoginAttempts >= LOGIN_ATTEMPTS) {
                await user.update({
                    failedLoginAttempts: 0,
                    lockUntil: new Date(currentTime.getTime() + LOCK_TIME_MS)
                }, { transaction });

                return { status: 423, message: 'Слишком много неверных попыток. Вход заблокирован на 5 минут' };
            }

            await user.update({ failedLoginAttempts }, { transaction });
            return { status: 401, message: INVALID_CREDENTIALS };
        }

        await user.update({ failedLoginAttempts: 0, lockUntil: null }, { transaction });
        return { user };
    });

    if (result.message) {
        return res.status(result.status).json({ error: { message: result.message } });
    }

    const { user } = result;
    const token = jwt.sign({
        id: user.id,
        email: user.email
    }, process.env.JWT_SECRET, {
        expiresIn: '1h'
    });

    res.status(200).json({
        token: token,
        tokenType: 'Bearer',
        expiresIn: '1h'
    });
}

async function getProfile(req, res) {
    const user = await User.findByPk(req.user.id, {
        attributes: ['id', 'email', 'alertSoundEnabled']
    });

    if (!user) {
        return res.status(401).json({
            error: {
                message: 'Пользователь не найден'
            }
        });
    }

    res.status(200).json(user);
}

async function setAlertSound(req, res) {
    const { enabled } = req.body ?? {};
    if (typeof enabled !== 'boolean') {
        return res.status(400).json({ error: { message: 'Укажите, включён ли звук алертов' } });
    }

    const [updated] = await User.update({ alertSoundEnabled: enabled }, {
        where: { id: req.user.id }
    });
    if (!updated) {
        return res.status(401).json({ error: { message: 'Пользователь не найден' } });
    }

    res.json({ alertSoundEnabled: enabled });
}

module.exports = {
    requestRegistrationCode,
    register,
    login,
    getProfile,
    setAlertSound
};
