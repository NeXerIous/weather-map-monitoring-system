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
        console.error(`Upstream ${req.method} ${req.baseUrl}${req.path}: ${error.status} — ${error.message}`);

        if (error.status === 429 && Number.isFinite(error.retryAt)) {
            res.set('Retry-After', String(Math.max(1, Math.ceil((error.retryAt - Date.now()) / 1000))));
        }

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

    const databaseCode = error.original?.code;
    if (error.name === 'SequelizeDatabaseError' && ['42P01', '42703'].includes(databaseCode)) {
        console.error(`Схема PostgreSQL не соответствует запросу ${req.method} ${req.baseUrl}${req.path} (${databaseCode}). Проверьте npm run db:migrate.`);
        return res.status(503).json({
            error: {
                message: 'Схема базы не соответствует версии сервера. Выполните npm run db:migrate.'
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
