const geoUtils = require('./geoUtils');
const openMeteo = require('./openMeteo');
const weatherCache = require('./weatherCache');
const { encodeRgbaPng } = require('./pngEncoder');
const PALETTES = require('../my-app/src/lib/weatherPalettes.json');

const TILE_SIZE = 256;
// 5×5 выборок на тайл: дешевле по бюджету Open-Meteo (600 единиц/мин, многоточечный
// запрос стоит по числу точек), а билинейная интерполяция всё равно сглаживает —
// детальнее реального разрешения метеомодели (~7-11 км) всё равно не станет
const GRID_SEGMENTS = 4;
const MAX_TILE_ZOOM = 8;
const ALLOWED_LAYERS = Object.keys(PALETTES);
// Дождя меньше 0.1 мм не видно: пиксель прозрачный, чтобы не путать
// «нет дождя» с «нет данных» (данные — прозрачный пиксель при промахе)
const PRECIPITATION_VISIBLE_THRESHOLD = 0.1;
const TILE_CACHE_TTL_MS = Number(process.env.WEATHER_TILE_CACHE_TTL_MS) || 60 * 60 * 1000;
const TILE_CACHE_MAX_ENTRIES = Number(process.env.WEATHER_TILE_CACHE_MAX_ENTRIES) || 512;
// Open-Meteo троттлит burst-нагрузку: при загрузке вьюпорта MapLibre просит
// десятки тайлов разом. Ограничиваем параллельные вызовы наружу очередью
const MAX_UPSTREAM_CONCURRENCY = Number(process.env.UPSTREAM_MAX_CONCURRENCY) || 2;
const tileCache = new Map();
const staleTileCache = new Map();
const inFlightTiles = new Map();
let runningUpstreamCalls = 0;
const upstreamQueue = [];

// Очередь на максимум N одновременных апстрим-вызовов
function withUpstreamLimit(task) {
    if (runningUpstreamCalls < MAX_UPSTREAM_CONCURRENCY) {
        runningUpstreamCalls += 1;

        return task().finally(() => {
            runningUpstreamCalls -= 1;
            const next = upstreamQueue.shift();

            if (next) next();
        });
    }

    return new Promise((resolve) => {
        upstreamQueue.push(() => resolve(withUpstreamLimit(task)));
    });
}

function pointForTilePosition(zoom, x, y, column, row) {
    const worldTiles = 2 ** zoom;
    const tileX = x + column / GRID_SEGMENTS;
    const tileY = y + row / GRID_SEGMENTS;
    const longitude = (tileX / worldTiles) * 360 - 180;
    const mercatorY = Math.PI * (1 - 2 * tileY / worldTiles);
    const latitude = Math.atan(Math.sinh(mercatorY)) * 180 / Math.PI;

    return geoUtils.canonicalizePoint({ latitude, longitude });
}

function buildTileSamples(layer, zoom, x, y) {
    const grid = [];
    const uniquePoints = new Map();

    for (let row = 0; row <= GRID_SEGMENTS; row += 1) {
        const gridRow = [];

        for (let column = 0; column <= GRID_SEGMENTS; column += 1) {
            const point = pointForTilePosition(zoom, x, y, column, row);
            const cacheKey = geoUtils.buildLayerCacheKey(layer, point.latitude, point.longitude);

            uniquePoints.set(cacheKey, { cacheKey, point });
            gridRow.push(cacheKey);
        }

        grid.push(gridRow);
    }

    return { grid, points: [...uniquePoints.values()] };
}

async function loadSampleValues(layer, points) {
    const values = await weatherCache.getMany(points.map(({ cacheKey }) => cacheKey));
    const missing = points.filter(({ cacheKey }) => !values.has(cacheKey));

    if (missing.length > 0) {
        const fetched = await openMeteo.fetchLayerValuesForPoints(layer, missing.map(({ point }) => point));

        if (fetched.length !== missing.length) {
            throw new openMeteo.UpstreamError('Сервис погоды вернул неполный набор точек', 502);
        }

        const cacheEntries = [];

        for (let index = 0; index < missing.length; index += 1) {
            const { cacheKey } = missing[index];
            const weather = fetched[index];

            if (Number.isFinite(weather.value)) {
                cacheEntries.push({ cacheKey, payload: weather });
                values.set(cacheKey, weather);
            }
        }

        await weatherCache.setMany(cacheEntries);
    }

    return values;
}

function hexToRgb(hex) {
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16)
    ];
}

function colorForValue(stops, value) {
    const first = stops[0];
    const last = stops[stops.length - 1];

    if (value <= first[0]) return hexToRgb(first[1]);
    if (value >= last[0]) return hexToRgb(last[1]);

    for (let index = 0; index < stops.length - 1; index += 1) {
        const [fromValue, fromColor] = stops[index];
        const [toValue, toColor] = stops[index + 1];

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

function interpolate(grid, values, pixelX, pixelY) {
    const fractionX = (pixelX / (TILE_SIZE - 1)) * GRID_SEGMENTS;
    const fractionY = (pixelY / (TILE_SIZE - 1)) * GRID_SEGMENTS;
    const column = Math.min(Math.floor(fractionX), GRID_SEGMENTS - 1);
    const row = Math.min(Math.floor(fractionY), GRID_SEGMENTS - 1);
    const amountX = fractionX - column;
    const amountY = fractionY - row;
    const sample = (sampleRow, sampleColumn) => values.get(grid[sampleRow][sampleColumn])?.value;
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

function isPixelVisible(layer, value) {
    if (layer !== 'precipitation') return true;

    return value >= PRECIPITATION_VISIBLE_THRESHOLD;
}

function renderTile(layer, grid, values) {
    const stops = PALETTES[layer];
    const rgba = Buffer.alloc(TILE_SIZE * TILE_SIZE * 4);

    for (let y = 0; y < TILE_SIZE; y += 1) {
        for (let x = 0; x < TILE_SIZE; x += 1) {
            const value = interpolate(grid, values, x, y);

            if (value === null || !isPixelVisible(layer, value)) continue;

            const [red, green, blue] = colorForValue(stops, value);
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
        // свежести нет, но сам тайл не выбрасываем: он идёт в fallback
        staleTileCache.set(cacheKey, entry.png);
        tileCache.delete(cacheKey);
        return null;
    }

    tileCache.delete(cacheKey);
    tileCache.set(cacheKey, entry);

    return entry.png;
}

// Деградация вместо ошибки: если когда-то уже рендерили этот тайл,
// при сбое апстрима отдаём устаревшую версию (погода «вчерашнего часа»
// лучше дырки на карте)
function getStaleTile(cacheKey) {
    return staleTileCache.get(cacheKey) || null;
}

function rememberTile(cacheKey, png) {
    tileCache.delete(cacheKey);
    staleTileCache.delete(cacheKey);
    tileCache.set(cacheKey, { png, createdAt: Date.now() });

    while (tileCache.size > TILE_CACHE_MAX_ENTRIES) {
        const oldestKey = tileCache.keys().next().value;

        staleTileCache.set(oldestKey, tileCache.get(oldestKey).png);
        tileCache.delete(oldestKey);
    }

    while (staleTileCache.size > TILE_CACHE_MAX_ENTRIES * 2) {
        staleTileCache.delete(staleTileCache.keys().next().value);
    }
}

async function createTile(layer, zoom, x, y) {
    // апстрим — под ограничителем параллелизма
    return withUpstreamLimit(async () => {
        const { grid, points } = buildTileSamples(layer, zoom, x, y);
        const values = await loadSampleValues(layer, points);

        return renderTile(layer, grid, values);
    });
}

async function getWeatherTile(layer, zoom, x, y) {
    const cacheKey = `${layer}-v1:${zoom}/${x}/${y}`;
    const cachedTile = getCachedTile(cacheKey);

    if (cachedTile) return cachedTile;
    if (inFlightTiles.has(cacheKey)) return inFlightTiles.get(cacheKey);

    const generation = createTile(layer, zoom, x, y)
        .then((png) => {
            rememberTile(cacheKey, png);
            return png;
        })
        .catch((tileError) => {
            const stale = getStaleTile(cacheKey);

            if (stale) {
                console.error(`Тайл ${cacheKey}: апстрим сбоил, отдаю устаревшую версию —`, tileError.message);
                return stale;
            }

            throw tileError;
        })
        .finally(() => inFlightTiles.delete(cacheKey));

    inFlightTiles.set(cacheKey, generation);

    return generation;
}

module.exports = {
    MAX_TILE_ZOOM,
    TILE_CACHE_TTL_MS,
    ALLOWED_LAYERS,
    getWeatherTile
};
