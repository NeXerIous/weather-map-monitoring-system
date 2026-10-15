const jwt = require('jsonwebtoken');

function authenticateToken(req, res, next) {
    const authorizationHeader = req.headers.authorization;

    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
        return res.status(401).json({
            error: {
                message: 'Для доступа требуется токен'
            }
        });
    }

    const token = authorizationHeader.slice(7);

    try {
        const decodedToken = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decodedToken;
        next();
    } catch (error) {
        res.status(401).json({
            error: {
                message: 'Токен недействителен или срок его действия истёк'
            }
        });
    }
}

module.exports = authenticateToken;
