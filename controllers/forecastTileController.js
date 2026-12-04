const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const weatherTiles = require('../services/weatherTiles');
const { PRECACHED_LAYERS, WORLD_HOURS, WORLD_DIR, worldImageFilename, worldImagePath, worldMetaPath } = require('../services/worldImages');

const SNAPSHOT_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

function isSnapshotId(value) {
    return typeof value === 'string' && SNAPSHOT_ID.test(value);
}

// Whole-world PNG из предпрогрева (v5): раздача статики, Open-Meteo не участвует
function sendPngWithEtag(req, res, png, pinned) {
    const etag = `"${createHash('sha1').update(png).digest('hex')}"`;

    res.set({
        'Content-Type': 'image/png',
        'Cache-Control': pinned ? 'public, max-age=31536000, immutable' : 'public, max-age=1800',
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
    const snapshot = req.query.snapshot;

    if (!PRECACHED_LAYERS.includes(layer)
        || !Number.isInteger(hour) || hour < 0 || hour >= WORLD_HOURS) {
        return res.status(400).json({
            error: { message: 'Укажите корректные слой и час' }
        });
    }

    if (snapshot !== undefined && !isSnapshotId(snapshot)) {
        return res.status(400).json({ error: { message: 'Некорректный идентификатор снимка погоды' } });
    }

    try {
        const snapshotId = snapshot ?? JSON.parse(fs.readFileSync(worldMetaPath, 'utf8')).snapshotId;
        const filename = isSnapshotId(snapshotId)
            ? path.join(WORLD_DIR, 'snapshots', snapshotId, worldImageFilename(layer, hour))
            : worldImagePath(layer, hour);

        return sendPngWithEtag(req, res, fs.readFileSync(filename), snapshot !== undefined);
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
