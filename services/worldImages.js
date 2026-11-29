const path = require('node:path');

// Константы whole-world слоя v5 (см. scripts/precache-world.js)
const PRECACHED_LAYERS = ['temperature', 'wind'];
const WORLD_HOURS = 25;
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
    WORLD_DIR,
    worldImageFilename,
    worldImagePath,
    worldMetaPath
};
