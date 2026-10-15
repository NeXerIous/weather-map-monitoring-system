const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { User } = require('../models');

async function register(req, res) {
    const { email, password } = req.body || {};

    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        return res.status(400).json({
            error: {
                message: 'Укажите email и пароль'
            }
        });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({
        where: {
            email: normalizedEmail
        }
    });

    if (existingUser) {
        return res.status(409).json({
            error: {
                message: 'Пользователь с таким email уже существует'
            }
        });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
        email: normalizedEmail,
        passwordHash: passwordHash
    });

    res.status(201).json({
        id: user.id,
        email: user.email
    });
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
    const user = await User.findOne({
        where: {
            email: normalizedEmail
        }
    });

    if (!user) {
        return res.status(401).json({
            error: {
                message: 'Неверный email или пароль'
            }
        });
    }

    const currentTime = new Date();

    if (user.lockUntil && user.lockUntil > currentTime) {
        return res.status(423).json({
            error: {
                message: 'Вход временно заблокирован. Попробуйте позже'
            }
        });
    }

    const passwordIsCorrect = await bcrypt.compare(password, user.passwordHash);

    if (!passwordIsCorrect) {
        const failedLoginAttempts = user.failedLoginAttempts + 1;

        if (failedLoginAttempts >= 5) {
            await user.update({
                failedLoginAttempts: 0,
                lockUntil: new Date(currentTime.getTime() + 5 * 60 * 1000)
            });

            return res.status(423).json({
                error: {
                    message: 'Слишком много неверных попыток. Вход заблокирован на 5 минут'
                }
            });
        }

        await user.update({
            failedLoginAttempts: failedLoginAttempts
        });

        return res.status(401).json({
            error: {
                message: 'Неверный email или пароль'
            }
        });
    }

    await user.update({
        failedLoginAttempts: 0,
        lockUntil: null
    });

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
        attributes: ['id', 'email']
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

module.exports = {
    register,
    login,
    getProfile
};
