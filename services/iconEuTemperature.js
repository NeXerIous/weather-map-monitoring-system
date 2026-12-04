const fs = require('node:fs/promises');
const path = require('node:path');
const { encodeRgbaPng } = require('./pngEncoder');
const { colorForValue } = require('./weatherPalette');
const { temperature: palette } = require('../my-app/src/lib/weatherPalettes.json');

const DATA_DIR = path.join(__dirname, '..', 'data', 'icon-eu');
const META_PATH = path.join(DATA_DIR, 'meta.json');
const TILE_SIZE = 256;
const MAX_TILE_ZOOM = 8;
const MAX_CACHED_FRAMES = 3;
const MAX_CACHED_TILES = 256;
const FLOAT_SIZE = 4;
const TEMPERATURE_SCALE = 10;

const minColorIndex = palette[0][0] * TEMPERATURE_SCALE;
const maxColorIndex = palette.at(-1)[0] * TEMPERATURE_SCALE;
const colors = Array.from({ length: maxColorIndex - minColorIndex + 1 }, (_, index) => {
    return colorForValue(palette, (index + minColorIndex) / TEMPERATURE_SCALE);
});
const emptyTile = encodeRgbaPng(TILE_SIZE, TILE_SIZE, Buffer.alloc(TILE_SIZE ** 2 * 4));

let cachedManifest = null;
const cachedFrames = new Map();
const pendingFrames = new Map();
const cachedTiles = new Map();
const pendingTiles = new Map();

function normalizeTime(time) {
    if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(time)) {
        return null;
    }

    const timeMs = Date.parse(time);

    if (!Number.isFinite(timeMs)) return null;

    const normalized = new Date(timeMs).toISOString();
    return (time.length === 20 ? normalized.replace('.000Z', 'Z') : normalized) === time
        ? normalized
        : null;
}

function parseManifest(raw) {
    const { source, model, grid, frames } = raw;
    const runTime = normalizeTime(raw.runTime);

    if (source !== 'DWD' || model !== 'ICON-EU' || !runTime || !grid
        || !Array.isArray(frames) || frames.length === 0) {
        throw new Error('Invalid ICON-EU manifest');
    }

    const { west, south, stepLon, stepLat, cols, rows } = grid;
    const east = west + (cols - 1) * stepLon;
    const north = south + (rows - 1) * stepLat;

    if (![west, south, east, north, stepLon, stepLat].every(Number.isFinite)
        || west < -180 || south < -90 || east > 180 || north > 90
        || stepLon <= 0 || stepLat <= 0
        || !Number.isInteger(cols) || cols < 2 || !Number.isInteger(rows) || rows < 2) {
        throw new Error('Invalid ICON-EU grid');
    }

    const frameFiles = new Map();

    for (const { validTime: time, file } of frames) {
        const validTime = normalizeTime(time);

        if (!validTime || validTime < runTime || frameFiles.has(validTime)
            || typeof file !== 'string' || !/^[a-z0-9][a-z0-9._-]*\.f32$/i.test(file)) {
            throw new Error('Invalid ICON-EU frame');
        }

        frameFiles.set(validTime, file);
    }

    return {
        metadata: {
            source,
            model,
            runTime,
            grid: { west, south, stepLon, stepLat, cols, rows },
            bounds: [west, south, east, north],
            frames: [...frameFiles.keys()].sort().map((validTime) => ({ validTime }))
        },
        frameFiles
    };
}

async function loadManifest() {
    try {
        const stat = await fs.stat(META_PATH);
        const version = `${stat.ino}:${stat.size}:${stat.mtimeMs}`;

        if (cachedManifest?.version !== version) {
            const raw = JSON.parse(await fs.readFile(META_PATH, 'utf8'));
            cachedManifest = { version, ...parseManifest(raw) };
        }

        return cachedManifest;
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

function readCached(cache, key) {
    const value = cache.get(key);

    if (value) {
        cache.delete(key);
        cache.set(key, value);
    }

    return value;
}

function cacheValue(cache, key, value, limit) {
    cache.set(key, value);

    if (cache.size > limit) {
        cache.delete(cache.keys().next().value);
    }

    return value;
}

async function readFrame(file, expectedLength) {
    try {
        const values = await fs.readFile(path.join(DATA_DIR, file));

        if (values.length !== expectedLength) {
            throw new Error('Invalid ICON-EU frame size');
        }

        return values;
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

async function loadFrame(frame) {
    const cached = readCached(cachedFrames, frame.key);
    if (cached) return cached;

    const pending = pendingFrames.get(frame.key);
    if (pending) return pending;

    const { cols, rows } = frame.metadata.grid;
    const loading = readFrame(frame.file, rows * cols * FLOAT_SIZE)
        .then((values) => values && cacheValue(cachedFrames, frame.key, values, MAX_CACHED_FRAMES))
        .finally(() => pendingFrames.delete(frame.key));
    pendingFrames.set(frame.key, loading);
    return loading;
}

async function selectFrame(runTime, validTime) {
    const manifest = await loadManifest();

    if (!manifest || manifest.metadata.runTime !== runTime) return null;

    const file = manifest.frameFiles.get(validTime);

    return file ? { key: `${manifest.version}:${file}`, file, metadata: manifest.metadata } : null;
}

function gridPosition(coordinate, origin, step, size) {
    const offset = (coordinate - origin) / step;
    if (offset < 0 || offset > size - 1) return null;

    const lower = Math.min(Math.floor(offset), size - 2);
    return { lower, fraction: offset - lower };
}

function interpolate(values, cols, column, row) {
    const lowOffset = (row.lower * cols + column.lower) * FLOAT_SIZE;
    const highOffset = lowOffset + cols * FLOAT_SIZE;
    const westSouth = values.readFloatLE(lowOffset);
    const eastSouth = values.readFloatLE(lowOffset + FLOAT_SIZE);
    const westNorth = values.readFloatLE(highOffset);
    const eastNorth = values.readFloatLE(highOffset + FLOAT_SIZE);

    const south = westSouth + (eastSouth - westSouth) * column.fraction;
    const north = westNorth + (eastNorth - westNorth) * column.fraction;
    return south + (north - south) * row.fraction;
}

function tileLongitude(pixel, x, worldTiles) {
    return (x + (pixel + 0.5) / TILE_SIZE) / worldTiles * 360 - 180;
}

function tileLatitude(pixel, y, worldTiles) {
    const mercator = Math.PI * (1 - 2 * (y + (pixel + 0.5) / TILE_SIZE) / worldTiles);
    return Math.atan(Math.sinh(mercator)) * 180 / Math.PI;
}

async function renderTile(frame, zoom, x, y) {
    const { west, south, stepLat, stepLon, rows, cols } = frame.metadata.grid;
    const worldTiles = 2 ** zoom;
    const columns = Array.from({ length: TILE_SIZE }, (_, pixel) => {
        return gridPosition(tileLongitude(pixel, x, worldTiles), west, stepLon, cols);
    });
    const scanRows = Array.from({ length: TILE_SIZE }, (_, pixel) => {
        return gridPosition(tileLatitude(pixel, y, worldTiles), south, stepLat, rows);
    });

    if (!columns.some(Boolean) || !scanRows.some(Boolean)) return emptyTile;

    const values = await loadFrame(frame);
    if (!values) return null;

    const rgba = Buffer.alloc(TILE_SIZE ** 2 * 4);

    for (let py = 0; py < TILE_SIZE; py += 1) {
        const row = scanRows[py];
        if (!row) continue;

        for (let px = 0; px < TILE_SIZE; px += 1) {
            const column = columns[px];
            if (!column) continue;

            const temperature = interpolate(values, cols, column, row);
            if (!Number.isFinite(temperature)) continue;

            const index = Math.round(temperature * TEMPERATURE_SCALE);
            const colorIndex = Math.max(minColorIndex, Math.min(maxColorIndex, index));
            const [red, green, blue] = colors[colorIndex - minColorIndex];
            const offset = (py * TILE_SIZE + px) * 4;
            rgba[offset] = red;
            rgba[offset + 1] = green;
            rgba[offset + 2] = blue;
            rgba[offset + 3] = 255;
        }
    }

    return encodeRgbaPng(TILE_SIZE, TILE_SIZE, rgba);
}

async function getMetadata() {
    const manifest = await loadManifest();
    return manifest?.metadata ?? null;
}

async function getTemperatureTile({ runTime, validTime, zoom, x, y }) {
    const frame = await selectFrame(runTime, validTime);
    if (!frame) return null;

    const key = `${frame.key}:${zoom}/${x}/${y}`;
    const cached = readCached(cachedTiles, key);
    if (cached) return cached;

    const pending = pendingTiles.get(key);
    if (pending) return pending;

    const rendering = renderTile(frame, zoom, x, y)
        .then((png) => png && cacheValue(cachedTiles, key, png, MAX_CACHED_TILES))
        .finally(() => pendingTiles.delete(key));
    pendingTiles.set(key, rendering);
    return rendering;
}

async function getTemperaturePoint({ runTime, validTime, latitude, longitude }) {
    const frame = await selectFrame(runTime, validTime);
    if (!frame) return null;

    const { source, model, grid } = frame.metadata;
    const { west, south, stepLon, stepLat, cols, rows } = grid;
    const column = gridPosition(longitude, west, stepLon, cols);
    const row = gridPosition(latitude, south, stepLat, rows);

    if (!column || !row) return null;

    const values = await loadFrame(frame);
    if (!values) return null;

    const temperature = interpolate(values, cols, column, row);
    if (!Number.isFinite(temperature)) return null;

    return {
        temperature: Math.round(temperature * TEMPERATURE_SCALE) / TEMPERATURE_SCALE,
        validTime,
        runTime,
        source,
        model
    };
}

module.exports = {
    MAX_TILE_ZOOM,
    normalizeTime,
    getMetadata,
    getTemperatureTile,
    getTemperaturePoint
};
