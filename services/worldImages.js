const path = require('node:path');

// Константы whole-world слоя v5 (см. scripts/precache-world.js)
const PRECACHED_LAYERS = ['temperature', 'wind'];
const WORLD_HOURS = 25;
const WORLD_GRID_STEP = 5;
const WORLD_GRID_COLUMNS = 360 / WORLD_GRID_STEP;
const WORLD_GRID_ROWS = 180 / WORLD_GRID_STEP;
// Два параметра на 25 часов стоят одну единицу Open-Meteo на точку.
const WORLD_WARMUP_COST = WORLD_GRID_COLUMNS * WORLD_GRID_ROWS;
const WORLD_DIR = path.join(__dirname, '..', 'data', 'world');

function worldImageFilename(layer, hour) {
    return `${layer}_hour_${String(hour).padStart(2, '0')}.png`;
}

function worldImagePath(layer, hour) {
    return path.join(WORLD_DIR, worldImageFilename(layer, hour));
}

const worldMetaPath = path.join(WORLD_DIR, 'meta.json');

module.exports = {
    PRECACHED_LAYERS,
    WORLD_HOURS,
    WORLD_GRID_STEP,
    WORLD_GRID_COLUMNS,
    WORLD_GRID_ROWS,
    WORLD_WARMUP_COST,
    WORLD_DIR,
    worldImageFilename,
    worldImagePath,
    worldMetaPath
};
