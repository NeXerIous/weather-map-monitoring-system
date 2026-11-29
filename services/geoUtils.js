// Точность ключа кэша: 0.05° ≈ 5.5 км — достаточная для «текущей погоды»
const CACHE_COORDINATE_PRECISION = 0.05;

const MAX_GRID_POINTS = 25;

function roundCoordinate(value) {
    const factor = 1 / CACHE_COORDINATE_PRECISION;
    const rounded = Math.round(value * factor) / factor;

    return Object.is(rounded, -0) ? 0 : rounded;
}

function canonicalizePoint(point) {
    const latitude = roundCoordinate(point.latitude);
    let longitude = roundCoordinate(point.longitude);

    if (longitude >= 180) {
        longitude = -180;
    }

    return { latitude, longitude };
}

function buildCacheKey(latitude, longitude) {
    const point = canonicalizePoint({ latitude, longitude });

    return `point:v3:${point.latitude.toFixed(2)},${point.longitude.toFixed(2)}`;
}

// Ключ кэша значения для слоя тайлов: `${layer}:v1:lat,lon` —
// каждая ячейка фиксированной сетки хранит значение конкретного слоя
function buildLayerCacheKey(layer, latitude, longitude) {
    const point = canonicalizePoint({ latitude, longitude });

    return `${layer}:v1:${point.latitude.toFixed(2)},${point.longitude.toFixed(2)}`;
}

function validateBbox(query) {
    const minLat = Number(query.minLat);
    const minLon = Number(query.minLon);
    const maxLat = Number(query.maxLat);
    const maxLon = Number(query.maxLon);

    if (![minLat, minLon, maxLat, maxLon].every(Number.isFinite)) {
        return null;
    }

    if (minLat >= maxLat || minLon >= maxLon) {
        return null;
    }

    if (minLat < -90 || maxLat > 90 || minLon < -180 || maxLon > 180) {
        return null;
    }

    return {
        minLat: Math.max(minLat, -90),
        minLon: Math.max(minLon, -180),
        maxLat: Math.min(maxLat, 90),
        maxLon: Math.min(maxLon, 180)
    };
}

// Сетка центров ячеек по bbox: не более maxPoints точек.
// Оси с нулевым размахом схлопываются в одну точку.
function buildViewportGrid(bbox, maxPoints = MAX_GRID_POINTS) {
    const side = Math.max(1, Math.floor(Math.sqrt(maxPoints)));
    const latSpan = bbox.maxLat - bbox.minLat;
    const lonSpan = bbox.maxLon - bbox.minLon;
    const rows = latSpan < 1e-6 ? 1 : side;
    const cols = lonSpan < 1e-6 ? 1 : side;
    const latStep = latSpan / rows;
    const lonStep = lonSpan / cols;
    const points = [];

    for (let row = 0; row < rows; row += 1) {
        for (let col = 0; col < cols; col += 1) {
            points.push({
                latitude: Number((bbox.minLat + latStep * (row + 0.5)).toFixed(4)),
                longitude: Number((bbox.minLon + lonStep * (col + 0.5)).toFixed(4))
            });
        }
    }

    return points;
}

module.exports = {
    MAX_GRID_POINTS,
    roundCoordinate,
    canonicalizePoint,
    buildCacheKey,
    buildLayerCacheKey,
    validateBbox,
    buildViewportGrid
};
