const { createHash } = require('node:crypto');
const weatherTiles = require('../services/weatherTiles');

async function getTemperatureTile(req, res) {
    const zoom = Number(req.params.z);
    const x = Number(req.params.x);
    const y = Number(req.params.y);
    const tileCount = 2 ** zoom;

    if (!Number.isInteger(zoom) || zoom < 0 || zoom > weatherTiles.MAX_TILE_ZOOM
        || !Number.isInteger(x) || x < 0 || x >= tileCount
        || !Number.isInteger(y) || y < 0 || y >= tileCount) {
        return res.status(400).json({
            error: { message: 'Укажите корректные координаты тайла' }
        });
    }

    const png = await weatherTiles.getTemperatureTile(zoom, x, y);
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

module.exports = { getTemperatureTile };
