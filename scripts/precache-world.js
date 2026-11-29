// Офлайн-предпрогрев «Земель» v5:
// 1. качает глобальную сетку 5°×5° (72×36 = 2592 точки) с почасовым прогнозом
//    на 25 часов (температура + ветер) — ~5200 единиц бюджета Open-Meteo;
// 2. рендерит whole-world PNG 720×360 (Меркатор, 0.5°/пиксель) на каждый
//    слой и час в data/world/{layer}_hour_{HH}.png;
// 3. чекпоинт raw-данных в data/global-grid-raw.json — скрипт можно
//    прерывать и докачивать в другой день (бюджет восстанавливается).
//
// Запуск: node scripts/precache-world.js
require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const openMeteo = require('../services/openMeteo');
const { encodeRgbaPng } = require('../services/pngEncoder');
const { colorForValue } = require('../services/weatherPalette');
const PALETTES = require('../my-app/src/lib/weatherPalettes.json');

const DATA_DIR = path.join(__dirname, '..', 'data');
const WORLD_DIR = path.join(DATA_DIR, 'world');
const RAW_FILE = path.join(DATA_DIR, 'global-grid-raw.json');

const GRID_STEP = 5;
const LON_COLS = 72; // -177.5 .. 177.5 — центры ячеек 5°×5°
const LAT_ROWS = 36; // -87.5 .. 87.5
const POINTS_PER_BATCH = 90; // ~180 единиц на запрос (2592 × 2 поля)
const HOURS_COUNT = 25;
const LAYERS = ['temperature', 'wind'];
const HOURLY_FIELDS = { temperature: 'temperature_2m', wind: 'wind_speed_10m' };
const IMAGE_WIDTH = 720;  // 0.5°/пиксель — как whole_world у Ventusky
const IMAGE_HEIGHT = 360;
const MERCATOR_MAX_LAT = 85.05;

const latRows = Array.from({ length: LAT_ROWS }, (_, row) => -87.5 + row * GRID_STEP);
const lonCols = Array.from({ length: LON_COLS }, (_, col) => -177.5 + col * GRID_STEP);

function gridPoints() {
    const points = [];

    for (let row = 0; row < LAT_ROWS; row += 1) {
        for (let col = 0; col < LON_COLS; col += 1) {
            points.push({ latitude: latRows[row], longitude: lonCols[col] });
        }
    }

    return points;
}

async function fetchGrid() {
    const points = gridPoints();
    const batchCount = Math.ceil(points.length / POINTS_PER_BATCH);
    const raw = fs.existsSync(RAW_FILE)
        ? JSON.parse(fs.readFileSync(RAW_FILE, 'utf8'))
        : { batchesDone: 0, points: {} };

    console.log(`Сетка: ${points.length} точек, батчей: ${batchCount}, уже готово: ${raw.batchesDone}`);

    for (let batch = raw.batchesDone; batch < batchCount; batch += 1) {
        const slice = points.slice(batch * POINTS_PER_BATCH, (batch + 1) * POINTS_PER_BATCH);
        const url = new URL('https://api.open-meteo.com/v1/forecast');
        url.searchParams.set('latitude', slice.map((p) => p.latitude).join(','));
        url.searchParams.set('longitude', slice.map((p) => p.longitude).join(','));
        url.searchParams.set('hourly', Object.values(HOURLY_FIELDS).join(','));
        url.searchParams.set('forecast_hours', String(HOURS_COUNT));

        const response = await openMeteo.pacedFetch(url, { maxWaitMs: 300000 });

        if (!response.ok) {
            throw new Error(`Open-Meteo ${response.status} — повторите скрипт позже (чекпоинт сохранён)`);
        }

        const entries = await response.json();
        const list = Array.isArray(entries) ? entries : [entries];

        list.forEach((entry, index) => {
            const pointIndex = batch * POINTS_PER_BATCH + index;
            const hourly = entry.hourly || {};

            raw.points[pointIndex] = {
                latitude: entry.latitude,
                longitude: entry.longitude,
                time: hourly.time || [],
                temperature: hourly.temperature_2m || [],
                wind: hourly.wind_speed_10m || []
            };
        });

        raw.batchesDone = batch + 1;
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(RAW_FILE, JSON.stringify(raw));

        const unitsUsed = list.length * Object.keys(HOURLY_FIELDS).length;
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
    const fx = ((lon + 180 + GRID_STEP / 2) / 360) * LON_COLS;
    const fy = (lat + 87.5) / GRID_STEP;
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
    const raw = await fetchGrid();
    const firstPoint = raw.points[0];

    if (!firstPoint?.time?.length) {
        throw new Error('В raw-данных нет временных рядов');
    }

    const hours = firstPoint.time.slice(0, HOURS_COUNT);
    const hoursDone = hours.length;

    console.log(`Рендер: ${LAYERS.length} слоя × ${hoursDone} часов, ${IMAGE_WIDTH}×${IMAGE_HEIGHT}`);

    fs.mkdirSync(WORLD_DIR, { recursive: true });

    for (const layer of LAYERS) {
        for (let hour = 0; hour < hoursDone; hour += 1) {
            const png = renderWorldImage(raw, layer, hour);
            const filename = `${layer}_hour_${String(hour).padStart(2, '0')}.png`;

            fs.writeFileSync(path.join(WORLD_DIR, filename), png);
            console.log(`  ${filename}: ${png.length} байт`);
        }
    }

    fs.writeFileSync(path.join(WORLD_DIR, 'meta.json'), JSON.stringify({
        generatedAt: new Date().toISOString(),
        layers: LAYERS,
        hours: hours,
        image: { width: IMAGE_WIDTH, height: IMAGE_HEIGHT },
        grid: { step: GRID_STEP, cols: LON_COLS, rows: LAT_ROWS },
    }, null, 2));

    console.log(`Готово за ${Math.round((Date.now() - startedAt) / 1000)} с. Файлы: ${WORLD_DIR}`);
}

main().catch((error) => {
    console.error('ПРЕКЭШ УПАЛ:', error.message);
    console.error('Чекпоинт сохранён — просто запусти скрипт ещё раз.');
    process.exit(1);
});
