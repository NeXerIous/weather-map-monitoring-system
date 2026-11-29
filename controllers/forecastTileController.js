const { createHash } = require('node:crypto');
const fs = require('node:fs');
const weatherTiles = require('../services/weatherTiles');
const { PRECACHED_LAYERS, WORLD_HOURS, worldImagePath, worldMetaPath } = require('../services/worldImages');

// Whole-world PNG из предпрогрева (v5): раздача статики, Open-Meteo не участвует
function sendPngWithEtag(req, res, png) {
    const etag = `"${createHash('sha1').update(png).digest('hex')}"`;

    res.set({
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=1800',
        ETag: etag
    });

    if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
    }

    return res.status(200).send(png);
}

function getWorldMeta(req, res) {
    try {
        const meta = fs.readFileSync(worldMetaPath);

        res.set('Content-Type', 'application/json');
        res.set('Cache-Control', 'no-cache');

        return res.status(200).send(meta);
    } catch {
        return res.status(404).json({
            error: { message: 'Предпрогрев ещё не выполнялся — запусти node scripts/precache-world.js' }
        });
    }
}

function getWorldImage(req, res) {
    const layer = req.params.layer;
    const hour = Number(req.params.hour);

    if (!PRECACHED_LAYERS.includes(layer)
        || !Number.isInteger(hour) || hour < 0 || hour >= WORLD_HOURS) {
        return res.status(400).json({
            error: { message: 'Укажите корректные слой и час' }
        });
    }

    try {
        return sendPngWithEtag(req, res, fs.readFileSync(worldImagePath(layer, hour)));
    } catch {
        return res.status(404).json({
            error: { message: 'Мировой слой ещё не сгенерирован — запусти node scripts/precache-world.js' }
        });
    }
}

async function getWeatherTile(req, res) {
    const layer = req.params.layer;
    const zoom = Number(req.params.z);
    const x = Number(req.params.x);
    const y = Number(req.params.y);
    const tileCount = 2 ** zoom;

    if (!weatherTiles.ALLOWED_LAYERS.includes(layer)
        || !Number.isInteger(zoom) || zoom < 0 || zoom > weatherTiles.MAX_TILE_ZOOM
        || !Number.isInteger(x) || x < 0 || x >= tileCount
        || !Number.isInteger(y) || y < 0 || y >= tileCount) {
        return res.status(400).json({
            error: { message: 'Укажите корректные слой и координаты тайла' }
        });
    }

    const png = await weatherTiles.getWeatherTile(layer, zoom, x, y);
    const etag = `"${createHash('sha1').update(png).digest('hex')}"`;

    res.set({
        'Content-Type': 'image/png',
        'Cache-Control': 'public, max-age=3600',
        ETag: etag
    });

    if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
    }

    return res.status(200).send(png);
}

module.exports = { getWeatherTile, getWorldMeta, getWorldImage };
