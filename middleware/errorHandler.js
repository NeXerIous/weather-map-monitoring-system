function notFoundHandler(req, res) {
    res.status(404).json({
        error: {
            message: 'Маршрут не найден'
        }
    });
}

function errorHandler(error, req, res, next) {
    if (error instanceof SyntaxError && error.status === 400 && error.body) {
        return res.status(400).json({
            error: {
                message: 'Тело запроса должно содержать правильный JSON'
            }
        });
    }

    if (error.name === 'SequelizeValidationError') {
        return res.status(400).json({
            error: {
                message: error.errors[0].message
            }
        });
    }

    if (error.name === 'UpstreamError') {
        console.error(`Upstream ${req.method} ${req.originalUrl}: ${error.status} — ${error.message}`);

        return res.status(error.status || 502).json({
            error: {
                message: error.message
            }
        });
    }

    if (error.name === 'SequelizeUniqueConstraintError') {
        return res.status(409).json({
            error: {
                message: 'Пользователь с таким email уже существует'
            }
        });
    }

    res.status(500).json({
        error: {
            message: 'Внутренняя ошибка сервера'
        }
    });
}

module.exports = {
    notFoundHandler,
    errorHandler
};
