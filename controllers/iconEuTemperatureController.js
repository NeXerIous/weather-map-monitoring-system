const iconEu = require('../services/iconEuTemperature');

function sendError(res, status, message) {
    return res.set('Cache-Control', 'no-store').status(status).json({ error: { message } });
}

function parseFrame(query) {
    const runTime = iconEu.normalizeTime(query.run);
    const validTime = iconEu.normalizeTime(query.time);
    return runTime && validTime ? { runTime, validTime } : null;
}

function parseIndex(value) {
    return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
}

function parseCoordinate(value) {
    return typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
}

async function getMetadata(req, res) {
    const metadata = await iconEu.getMetadata();

    if (!metadata) {
        return sendError(res, 404, 'Прогноз ICON-EU ещё не подготовлен');
    }

    return res.set('Cache-Control', 'no-cache').json(metadata);
}

async function getTemperatureTile(req, res) {
    const frame = parseFrame(req.query);
    const zoom = parseIndex(req.params.z);
    const x = parseIndex(req.params.x);
    const y = parseIndex(req.params.y);
    const tileCount = 2 ** zoom;

    if (!frame || !Number.isInteger(zoom) || zoom > iconEu.MAX_TILE_ZOOM
        || !Number.isInteger(x) || !Number.isInteger(y) || x >= tileCount || y >= tileCount) {
        return sendError(res, 400, 'Укажите координаты тайла и время выпуска и срока прогноза ICON-EU');
    }

    const png = await iconEu.getTemperatureTile({ ...frame, zoom, x, y });

    if (!png) {
        return sendError(res, 404, 'Кадр прогноза ICON-EU недоступен');
    }

    return res.set({
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=900'
    }).send(png);
}

async function getTemperaturePoint(req, res) {
    const frame = parseFrame(req.query);
    const latitude = parseCoordinate(req.query.lat);
    const longitude = parseCoordinate(req.query.lon);

    if (!frame || !Number.isFinite(latitude) || !Number.isFinite(longitude)
        || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        return sendError(res, 400, 'Укажите координаты и время выпуска и срока прогноза ICON-EU');
    }

    const data = await iconEu.getTemperaturePoint({ ...frame, latitude, longitude });

    if (!data) {
        return sendError(res, 404, 'Для этой точки и срока прогноза ICON-EU нет данных');
    }

    return res.set('Cache-Control', 'no-cache').json(data);
}

module.exports = { getMetadata, getTemperatureTile, getTemperaturePoint };
