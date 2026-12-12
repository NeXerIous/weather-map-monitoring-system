const { createHmac, randomInt, timingSafeEqual } = require('node:crypto');
const bcrypt = require('bcrypt');
const { Op } = require('sequelize');
const { RegistrationCode, User, sequelize } = require('../models');
const registrationMail = require('./registrationMail');

const CODE_LIFETIME_MS = 10 * 60 * 1000;
const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5;

function hashCode(email, code) {
    return createHmac('sha256', process.env.JWT_SECRET)
        .update(`registration:${email}\0${code}`)
        .digest('hex');
}

function withEmailLock(email, processRegistration) {
    return sequelize.transaction(async (transaction) => {
        // Блокировка действует до конца транзакции, даже если записи с кодом ещё нет.
        await sequelize.query("SELECT pg_advisory_xact_lock(hashtext('registration'), hashtext(:email))", {
            replacements: { email },
            transaction
        });
        return processRegistration(transaction);
    });
}

async function issueRegistrationCode(email) {
    await RegistrationCode.destroy({ where: { expiresAt: { [Op.lt]: new Date() } } });

    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const digest = hashCode(email, code);
    const reservation = await withEmailLock(email, async (transaction) => {
        const existingUser = await User.findOne({ where: { email }, transaction });
        if (existingUser) return { status: 'email-in-use' };

        const now = Date.now();
        const pending = await RegistrationCode.findByPk(email, { transaction });
        if (pending?.resendAt > now) {
            return { status: 'cooldown', retryAfter: Math.ceil((pending.resendAt - now) / 1000) };
        }

        const expiresAt = new Date(now + CODE_LIFETIME_MS);
        await RegistrationCode.upsert({
            email,
            digest,
            expiresAt,
            resendAt: new Date(now + RESEND_SECONDS * 1000),
            failedAttempts: 0
        }, { transaction });
        return { status: 'reserved', expiresAt };
    });

    if (reservation.status !== 'reserved') return reservation;

    try {
        await registrationMail.sendRegistrationCode(email, code);
    } catch (error) {
        console.warn('Не удалось отправить код регистрации через Gmail (%s)', error.code ?? 'UNKNOWN');
        await RegistrationCode.destroy({ where: { email, digest, expiresAt: reservation.expiresAt } });
        return { status: 'delivery-failed' };
    }

    return { status: 'sent', retryAfter: RESEND_SECONDS };
}

async function confirmRegistration(email, code, password) {
    return withEmailLock(email, async (transaction) => {
        const existingUser = await User.findOne({ where: { email }, transaction });
        if (existingUser) return { status: 'email-in-use' };

        const pending = await RegistrationCode.findByPk(email, { transaction });
        if (!pending || pending.expiresAt <= Date.now()) return { status: 'expired' };
        if (pending.failedAttempts >= MAX_ATTEMPTS) return { status: 'attempts-exhausted' };

        const correct = timingSafeEqual(Buffer.from(pending.digest, 'hex'), Buffer.from(hashCode(email, code), 'hex'));
        if (!correct) {
            const failedAttempts = pending.failedAttempts + 1;
            await pending.update({ failedAttempts }, { transaction });
            return { status: failedAttempts >= MAX_ATTEMPTS ? 'attempts-exhausted' : 'wrong-code' };
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const user = await User.create({ email, passwordHash }, { transaction });
        await pending.destroy({ transaction });
        return { status: 'created', user };
    });
}

module.exports = { issueRegistrationCode, confirmRegistration };
