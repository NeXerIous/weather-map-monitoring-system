const jwt = require('jsonwebtoken');

function verifyToken(token) {
    const user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!Number.isSafeInteger(user.id) || user.id <= 0 || !Number.isSafeInteger(user.exp)) {
        throw new Error('В токене нет данных пользователя или срока действия');
    }

    return user;
}

function authenticateToken(req, res, next) {
    const authorizationHeader = req.headers.authorization;

    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            error: {
                message: 'Для доступа требуется токен'
            }
        });
    }

    try {
        req.user = verifyToken(authorizationHeader.slice(7));
    } catch (error) {
        return res.status(401).json({
            error: {
                message: 'Токен недействителен или срок его действия истёк'
            }
        });
    }

    next();
}

module.exports = authenticateToken;
module.exports.verifyToken = verifyToken;
