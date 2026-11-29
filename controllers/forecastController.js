const openMeteo = require('../services/openMeteo');
const weatherCache = require('../services/weatherCache');
const geoUtils = require('../services/geoUtils');

function validateCoordinates(query) {
    const latitude = Number(query.lat);
    const longitude = Number(query.lon);

    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
        return null;
    }

    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        return null;
    }

    return {
        latitude: latitude,
        longitude: longitude
    };
}

async function getForecastPoint(req, res) {
    const requestedPoint = validateCoordinates(req.query);

    if (!requestedPoint) {
        return res.status(400).json({
            error: {
                message: 'Укажите корректные координаты: lat от -90 до 90, lon от -180 до 180'
            }
        });
    }

    const point = geoUtils.canonicalizePoint(requestedPoint);
    const cacheKey = geoUtils.buildCacheKey(point.latitude, point.longitude);
    const cachedWeather = await weatherCache.get(cacheKey);

    if (cachedWeather) {
        return res.status(200).json(cachedWeather);
    }

    const [weather] = await openMeteo.fetchWeatherForPoints([point]);

    await weatherCache.set(cacheKey, weather);

    res.status(200).json({
        ...weather,
        cached: false,
        fetchedAt: new Date().toISOString()
    });
}

async function getForecastGrid(req, res) {
    const bbox = geoUtils.validateBbox(req.query);

    if (!bbox) {
        return res.status(400).json({
            error: {
                message: 'Укажите корректный bbox: minLat < maxLat в пределах [-90, 90], minLon < maxLon в пределах [-180, 180]'
            }
        });
    }

    const requestedCount = req.query.count === undefined ? geoUtils.MAX_GRID_POINTS : Number(req.query.count);

    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > geoUtils.MAX_GRID_POINTS) {
        return res.status(400).json({
            error: {
                message: `count должен быть целым числом от 1 до ${geoUtils.MAX_GRID_POINTS}`
            }
        });
    }

    const pointsByKey = new Map();

    for (const requestedPoint of geoUtils.buildViewportGrid(bbox, requestedCount)) {
        const point = geoUtils.canonicalizePoint(requestedPoint);
        pointsByKey.set(geoUtils.buildCacheKey(point.latitude, point.longitude), point);
    }

    const points = [...pointsByKey.values()];

    // Пакетно читаем L1/L2, а наружу запрашиваем только промахи.
    const cacheKeyByPoint = new Map(points.map((point) => [
        point,
        geoUtils.buildCacheKey(point.latitude, point.longitude)
    ]));
    const cachedByPoint = await weatherCache.getMany([...cacheKeyByPoint.values()]);
    const missedPoints = points.filter((point) => {
        return !cachedByPoint.has(geoUtils.buildCacheKey(point.latitude, point.longitude));
    });

    const fetchedByPoint = new Map();

    if (missedPoints.length > 0) {
        const fetchedWeather = await openMeteo.fetchWeatherForPoints(missedPoints);
        const cacheEntries = [];

        for (let index = 0; index < missedPoints.length; index += 1) {
            const cacheKey = geoUtils.buildCacheKey(missedPoints[index].latitude, missedPoints[index].longitude);
            const weather = fetchedWeather[index];

            cacheEntries.push({ cacheKey, payload: weather });
            fetchedByPoint.set(cacheKey, {
                ...weather,
                cached: false,
                fetchedAt: new Date().toISOString()
            });
        }

        await weatherCache.setMany(cacheEntries);
    }

    res.status(200).json({
        type: 'FeatureCollection',
        features: points.map((point) => {
            const cacheKey = cacheKeyByPoint.get(point);
            const weather = cachedByPoint.get(cacheKey) || fetchedByPoint.get(cacheKey);

            return {
                type: 'Feature',
                geometry: {
                    type: 'Point',
                    coordinates: [point.longitude, point.latitude]
                },
                properties: weather
            };
        })
    });
}

async function searchGeocoding(req, res) {
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    if (query.length < 2 || query.length > 100) {
        return res.status(400).json({
            error: {
                message: 'Укажите поисковый запрос от 2 до 100 символов'
            }
        });
    }

    const places = await openMeteo.searchPlaces(query);

    res.status(200).json(places);
}

module.exports = {
    getForecastPoint,
    getForecastGrid,
    searchGeocoding
};
