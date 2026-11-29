const geoUtils = require('./geoUtils');
const openMeteo = require('./openMeteo');
const weatherCache = require('./weatherCache');
const { encodeRgbaPng } = require('./pngEncoder');
const TEMPERATURE_STOPS = require('../my-app/src/lib/temperaturePalette.json');

const TILE_SIZE = 256;
const GRID_SEGMENTS = 8;
const MAX_TILE_ZOOM = 8;
const TILE_CACHE_TTL_MS = Number(process.env.WEATHER_TILE_CACHE_TTL_MS) || 60 * 60 * 1000;
const TILE_CACHE_MAX_ENTRIES = Number(process.env.WEATHER_TILE_CACHE_MAX_ENTRIES) || 256;
const tileCache = new Map();
const inFlightTiles = new Map();

function pointForTilePosition(zoom, x, y, column, row) {
    const worldTiles = 2 ** zoom;
    const tileX = x + column / GRID_SEGMENTS;
    const tileY = y + row / GRID_SEGMENTS;
    const longitude = (tileX / worldTiles) * 360 - 180;
    const mercatorY = Math.PI * (1 - 2 * tileY / worldTiles);
    const latitude = Math.atan(Math.sinh(mercatorY)) * 180 / Math.PI;

    return geoUtils.canonicalizePoint({ latitude, longitude });
}

function buildTileSamples(zoom, x, y) {
    const grid = [];
    const uniquePoints = new Map();

    for (let row = 0; row <= GRID_SEGMENTS; row += 1) {
        const gridRow = [];

        for (let column = 0; column <= GRID_SEGMENTS; column += 1) {
            const point = pointForTilePosition(zoom, x, y, column, row);
            const cacheKey = geoUtils.buildTemperatureCacheKey(point.latitude, point.longitude);

            uniquePoints.set(cacheKey, { cacheKey, point });
            gridRow.push(cacheKey);
        }

        grid.push(gridRow);
    }

    return { grid, points: [...uniquePoints.values()] };
}

async function loadSampleValues(points) {
    const values = await weatherCache.getMany(points.map(({ cacheKey }) => cacheKey));
    const missing = points.filter(({ cacheKey }) => !values.has(cacheKey));

    if (missing.length > 0) {
        const fetched = await openMeteo.fetchTemperaturesForPoints(missing.map(({ point }) => point));

        if (fetched.length !== missing.length) {
            throw new openMeteo.UpstreamError('Сервис погоды вернул неполный набор точек', 502);
        }

        const cacheEntries = [];

        for (let index = 0; index < missing.length; index += 1) {
            const { cacheKey } = missing[index];
            const weather = fetched[index];

            if (Number.isFinite(weather.temperature)) {
                cacheEntries.push({ cacheKey, payload: weather });
                values.set(cacheKey, weather);
            }
        }

        await weatherCache.setMany(cacheEntries);
    }

    return values;
}

function colorForTemperature(value) {
    const first = TEMPERATURE_STOPS[0];
    const last = TEMPERATURE_STOPS[TEMPERATURE_STOPS.length - 1];

    if (value <= first[0]) return hexToRgb(first[1]);
    if (value >= last[0]) return hexToRgb(last[1]);

    for (let index = 0; index < TEMPERATURE_STOPS.length - 1; index += 1) {
        const [fromValue, fromColor] = TEMPERATURE_STOPS[index];
        const [toValue, toColor] = TEMPERATURE_STOPS[index + 1];

        if (value >= fromValue && value <= toValue) {
            const fraction = (value - fromValue) / (toValue - fromValue);
            const from = hexToRgb(fromColor);
            const to = hexToRgb(toColor);

            return from.map((channel, channelIndex) => {
                return Math.round(channel + (to[channelIndex] - channel) * fraction);
            });
        }
    }

    return [200, 200, 200];
}

function hexToRgb(hex) {
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16)
    ];
}

function interpolate(grid, values, pixelX, pixelY) {
    const fractionX = (pixelX / (TILE_SIZE - 1)) * GRID_SEGMENTS;
    const fractionY = (pixelY / (TILE_SIZE - 1)) * GRID_SEGMENTS;
    const column = Math.min(Math.floor(fractionX), GRID_SEGMENTS - 1);
    const row = Math.min(Math.floor(fractionY), GRID_SEGMENTS - 1);
    const amountX = fractionX - column;
    const amountY = fractionY - row;
    const sample = (sampleRow, sampleColumn) => values.get(grid[sampleRow][sampleColumn])?.temperature;
    const topLeft = sample(row, column);
    const topRight = sample(row, column + 1);
    const bottomLeft = sample(row + 1, column);
    const bottomRight = sample(row + 1, column + 1);

    if (![topLeft, topRight, bottomLeft, bottomRight].every(Number.isFinite)) {
        return null;
    }

    const top = topLeft * (1 - amountX) + topRight * amountX;
    const bottom = bottomLeft * (1 - amountX) + bottomRight * amountX;

    return top * (1 - amountY) + bottom * amountY;
}

function renderTemperatureTile(grid, values) {
    const rgba = Buffer.alloc(TILE_SIZE * TILE_SIZE * 4);

    for (let y = 0; y < TILE_SIZE; y += 1) {
        for (let x = 0; x < TILE_SIZE; x += 1) {
            const value = interpolate(grid, values, x, y);

            if (value === null) continue;

            const [red, green, blue] = colorForTemperature(value);
            const offset = (y * TILE_SIZE + x) * 4;
            rgba[offset] = red;
            rgba[offset + 1] = green;
            rgba[offset + 2] = blue;
            rgba[offset + 3] = 255;
        }
    }

    return encodeRgbaPng(TILE_SIZE, TILE_SIZE, rgba);
}

function getCachedTile(cacheKey) {
    const entry = tileCache.get(cacheKey);

    if (!entry) return null;
    if (Date.now() - entry.createdAt >= TILE_CACHE_TTL_MS) {
        tileCache.delete(cacheKey);
        return null;
    }

    tileCache.delete(cacheKey);
    tileCache.set(cacheKey, entry);

    return entry.png;
}

function rememberTile(cacheKey, png) {
    tileCache.delete(cacheKey);
    tileCache.set(cacheKey, { png, createdAt: Date.now() });

    while (tileCache.size > TILE_CACHE_MAX_ENTRIES) {
        tileCache.delete(tileCache.keys().next().value);
    }
}

async function createTemperatureTile(zoom, x, y) {
    const { grid, points } = buildTileSamples(zoom, x, y);
    const values = await loadSampleValues(points);

    return renderTemperatureTile(grid, values);
}

async function getTemperatureTile(zoom, x, y) {
    const cacheKey = `temperature-v1:${zoom}/${x}/${y}`;
    const cachedTile = getCachedTile(cacheKey);

    if (cachedTile) return cachedTile;
    if (inFlightTiles.has(cacheKey)) return inFlightTiles.get(cacheKey);

    const generation = createTemperatureTile(zoom, x, y)
        .then((png) => {
            rememberTile(cacheKey, png);
            return png;
        })
        .finally(() => inFlightTiles.delete(cacheKey));

    inFlightTiles.set(cacheKey, generation);

    return generation;
}

module.exports = {
    MAX_TILE_ZOOM,
    TILE_CACHE_TTL_MS,
    getTemperatureTile
};
