// npm run precache — новый почасовой прогноз по глобальной сетке 5°×5°.
// npm run precache -- --rerender — перерисовка последней полной сетки с диска.
require('dotenv').config();

const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { closeQuotaStore } = require('../services/openMeteoQuotaStore');
const { pacedFetch, estimateRequestCost, checkWarmupBudget } = require('../services/openMeteoLimits');
const { encodeRgbaPng } = require('../services/pngEncoder');
const { colorForValue } = require('../services/weatherPalette');
const {
    PRECACHED_LAYERS: LAYERS,
    WORLD_DIR,
    WORLD_GRID_STEP: GRID_STEP,
    WORLD_GRID_COLUMNS: LON_COLS,
    WORLD_GRID_ROWS: LAT_ROWS,
    WORLD_HOURS: HOURS_COUNT,
    worldImageFilename,
    worldMetaPath
} = require('../services/worldImages');
const PALETTES = require('../my-app/src/lib/weatherPalettes.json');

const RAW_FILE = path.join(path.dirname(WORLD_DIR), 'global-grid-raw.json');
const CHECKPOINT_FILE = path.join(path.dirname(WORLD_DIR), 'global-grid-partial.json');

const POINTS_PER_BATCH = 90;
const HOUR_MS = 60 * 60 * 1000;
const HOURLY_FIELDS = { temperature: 'temperature_2m', wind: 'wind_speed_10m' };
const IMAGE_WIDTH = 720;  // 0.5°/пиксель — как whole_world у Ventusky
const IMAGE_HEIGHT = 360;
const MERCATOR_MAX_LAT = 85.05;

const latRows = Array.from({ length: LAT_ROWS }, (_, row) => -90 + (row + 0.5) * GRID_STEP);
const lonCols = Array.from({ length: LON_COLS }, (_, col) => -180 + (col + 0.5) * GRID_STEP);

function gridPoints() {
    const points = [];

    for (let row = 0; row < LAT_ROWS; row += 1) {
        for (let col = 0; col < LON_COLS; col += 1) {
            points.push({ latitude: latRows[row], longitude: lonCols[col] });
        }
    }

    return points;
}

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

function writeJson(file, data) {
    const temporaryFile = `${file}.${randomUUID()}.tmp`;

    try {
        fs.writeFileSync(temporaryFile, JSON.stringify(data));
        fs.renameSync(temporaryFile, file);
    } finally {
        fs.rmSync(temporaryFile, { force: true });
    }
}

function sameHours(actual, expected) {
    return Array.isArray(actual) && actual.length === expected.length
        && expected.every((hour, index) => hour === actual[index]);
}

function isCompleteSeries(point, hours) {
    return sameHours(point?.time, hours) && LAYERS.every((layer) => {
        return Array.isArray(point[layer]) && point[layer].length === hours.length;
    });
}

function formatForecastHour(timestamp) {
    return new Date(timestamp).toISOString().slice(0, 16);
}

async function fetchGrid() {
    const points = gridPoints();
    const batchCount = Math.ceil(points.length / POINTS_PER_BATCH);
    const start = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
    const hours = Array.from({ length: HOURS_COUNT }, (_, index) => formatForecastHour(start + index * HOUR_MS));
    const checkpoint = readJson(CHECKPOINT_FILE);
    const canResume = sameHours(checkpoint?.hours, hours)
        && Number.isInteger(checkpoint.batchesDone)
        && checkpoint.batchesDone > 0 && checkpoint.batchesDone < batchCount
        && points.slice(0, checkpoint.batchesDone * POINTS_PER_BATCH)
            .every((_, index) => isCompleteSeries(checkpoint.points?.[index], hours));
    const raw = canResume ? checkpoint : { hours, batchesDone: 0, points: {} };

    // У нас одна единица квоты на локацию. Не начинать, если остаток дня
    // уже меньше числа точек, которые ещё предстоит скачать.
    await checkWarmupBudget(points.length - raw.batchesDone * POINTS_PER_BATCH);
    console.log(`Сетка: ${points.length} точек, батчей: ${batchCount}, уже готово: ${raw.batchesDone}`);

    for (let batch = raw.batchesDone; batch < batchCount; batch += 1) {
        const slice = points.slice(batch * POINTS_PER_BATCH, (batch + 1) * POINTS_PER_BATCH);
        const url = new URL('https://api.open-meteo.com/v1/forecast');
        url.searchParams.set('latitude', slice.map((p) => p.latitude).join(','));
        url.searchParams.set('longitude', slice.map((p) => p.longitude).join(','));
        url.searchParams.set('hourly', Object.values(HOURLY_FIELDS).join(','));
        url.searchParams.set('timezone', 'GMT');
        url.searchParams.set('start_hour', hours[0]);
        url.searchParams.set('end_hour', hours.at(-1));

        const response = await pacedFetch(url, { maxWaitMs: 65_000, warmup: true });

        if (!response.ok) {
            throw new Error(`Open-Meteo ${response.status} — повторите скрипт позже (чекпоинт сохранён)`);
        }

        const entries = await response.json();
        const list = Array.isArray(entries) ? entries : [entries];
        const batchPoints = list.map((entry) => ({
            time: entry.hourly?.time,
            temperature: entry.hourly?.temperature_2m,
            wind: entry.hourly?.wind_speed_10m
        }));

        if (batchPoints.length !== slice.length || !batchPoints.every((point) => isCompleteSeries(point, hours))) {
            throw new Error('Open-Meteo вернул неполные данные или другой диапазон прогноза');
        }

        batchPoints.forEach((point, index) => {
            raw.points[batch * POINTS_PER_BATCH + index] = point;
        });

        raw.batchesDone = batch + 1;
        fs.mkdirSync(path.dirname(RAW_FILE), { recursive: true });

        if (raw.batchesDone === batchCount) {
            raw.fetchedAt = new Date().toISOString();
            writeJson(RAW_FILE, raw);
            fs.rmSync(CHECKPOINT_FILE, { force: true });
        } else {
            writeJson(CHECKPOINT_FILE, raw);
        }

        const unitsUsed = response.headers.get('x-ratelimit-cost') ?? estimateRequestCost(url);
        console.log(`Батч ${raw.batchesDone}/${batchCount} готов (+${unitsUsed} единиц бюджета)`);
    }

    return raw;
}

// широта пиксельного ряда whole-world изображения (линейно в Меркаторе)
function mercatorLatForRow(y) {
    const yFraction = (y + 0.5) / IMAGE_HEIGHT;
    const mercatorY = Math.PI * (1 - 2 * yFraction);

    return Math.atan(Math.sinh(mercatorY)) * 180 / Math.PI;
}

const rowLats = Array.from({ length: IMAGE_HEIGHT }, (_, y) => mercatorLatForRow(y));

function valueAtGridCell(raw, pointIndex, layer, hour) {
    const point = raw.points[pointIndex];

    if (!point) return null;

    const series = point[layer];

    return Number.isFinite(series?.[hour]) ? series[hour] : null;
}

// билинейная выборка по сетке с заворотом долготы через ±180°
function interpolateCell(raw, lon, lat, layer, hour) {
    const fx = (lon - lonCols[0]) / GRID_STEP;
    const fy = (lat - latRows[0]) / GRID_STEP;
    const col = Math.floor(fx);
    const row = Math.floor(fy);
    const tx = fx - col;
    const ty = fy - row;
    const col0 = ((col % LON_COLS) + LON_COLS) % LON_COLS;
    const col1 = (col0 + 1) % LON_COLS;
    const row0 = Math.max(0, Math.min(LAT_ROWS - 1, row));
    const row1 = Math.max(0, Math.min(LAT_ROWS - 1, row0 + 1));
    const i00 = row0 * LON_COLS + col0;
    const i01 = row0 * LON_COLS + col1;
    const i10 = row1 * LON_COLS + col0;
    const i11 = row1 * LON_COLS + col1;
    const v00 = valueAtGridCell(raw, i00, layer, hour);
    const v01 = valueAtGridCell(raw, i01, layer, hour);
    const v10 = valueAtGridCell(raw, i10, layer, hour);
    const v11 = valueAtGridCell(raw, i11, layer, hour);

    if (![v00, v01, v10, v11].every(Number.isFinite)) return null;

    const top = v00 * (1 - tx) + v01 * tx;
    const bottom = v10 * (1 - tx) + v11 * tx;

    return top * (1 - ty) + bottom * ty;
}

function renderWorldImage(raw, layer, hour) {
    const rgba = Buffer.alloc(IMAGE_WIDTH * IMAGE_HEIGHT * 4);
    const stops = PALETTES[layer];

    for (let y = 0; y < IMAGE_HEIGHT; y += 1) {
        const lat = rowLats[y];

        // Меркатор ограничен ±85.05° — за пределами пиксель прозрачный
        if (Math.abs(lat) > MERCATOR_MAX_LAT) continue;

        for (let x = 0; x < IMAGE_WIDTH; x += 1) {
            const lon = -180 + ((x + 0.5) / IMAGE_WIDTH) * 360;
            const value = interpolateCell(raw, lon, lat, layer, hour);

            if (value === null) continue;

            const [red, green, blue] = colorForValue(stops, value);
            const offset = (y * IMAGE_WIDTH + x) * 4;

            rgba[offset] = red;
            rgba[offset + 1] = green;
            rgba[offset + 2] = blue;
            rgba[offset + 3] = 255;
        }
    }

    return encodeRgbaPng(IMAGE_WIDTH, IMAGE_HEIGHT, rgba);
}

async function main() {
    const startedAt = Date.now();
    const args = process.argv.slice(2);

    if (args.length > 1 || (args.length === 1 && args[0] !== '--rerender')) {
        throw new Error('Запуск: npm run precache [-- --rerender]');
    }

    const rerender = args.includes('--rerender');
    const raw = rerender ? readJson(RAW_FILE) : await fetchGrid();
    const hours = raw?.hours ?? raw?.points?.[0]?.time;

    if (!Array.isArray(hours) || hours.length !== HOURS_COUNT
        || !gridPoints().every((_, index) => isCompleteSeries(raw.points?.[index], hours))) {
        throw new Error('На диске нет полной глобальной сетки с единым диапазоном прогноза');
    }

    const previousMeta = rerender ? readJson(worldMetaPath) : null;
    const generatedAt = raw.fetchedAt
        ?? (sameHours(previousMeta?.hours, hours) ? previousMeta.generatedAt : null)
        ?? null;
    const snapshotId = randomUUID();
    const snapshotDir = path.join(WORLD_DIR, 'snapshots', snapshotId);
    const stagingDir = path.join(WORLD_DIR, 'snapshots', `.${snapshotId}.tmp`);

    console.log(`Рендер: ${LAYERS.length} слоя × ${hours.length} часов, ${IMAGE_WIDTH}×${IMAGE_HEIGHT}`);
    fs.mkdirSync(stagingDir, { recursive: true });

    try {
        for (const layer of LAYERS) {
            for (let hour = 0; hour < hours.length; hour += 1) {
                const png = renderWorldImage(raw, layer, hour);
                const filename = worldImageFilename(layer, hour);

                fs.writeFileSync(path.join(stagingDir, filename), png);
                console.log(`  ${filename}: ${png.length} байт`);
            }
        }

        fs.renameSync(stagingDir, snapshotDir);
        writeJson(worldMetaPath, {
            snapshotId,
            generatedAt,
            layers: LAYERS,
            hours,
            image: { width: IMAGE_WIDTH, height: IMAGE_HEIGHT },
            grid: { step: GRID_STEP, cols: LON_COLS, rows: LAT_ROWS },
        });
    } catch (error) {
        const intendedSnapshotsDir = fs.realpathSync(path.join(WORLD_DIR, 'snapshots'));
        const resolvedStage = path.resolve(stagingDir);

        if (path.dirname(resolvedStage) === intendedSnapshotsDir) {
            fs.rmSync(resolvedStage, { force: true, recursive: true });
        }

        throw error;
    }

    console.log(`Готово за ${Math.round((Date.now() - startedAt) / 1000)} с. Файлы: ${snapshotDir}`);
}

main().catch((error) => {
    if (error.status === 429) {
        const retryAt = new Date(error.retryAt).toISOString();
        console.error(`Прогрев приостановлен: ${error.message} Можно повторить после ${retryAt}.`);
        process.exitCode = 75;
    } else {
        console.error('Ошибка прогрева:', error.message);
        process.exitCode = 1;
    }
}).finally(closeQuotaStore);
