const COORDINATE_DUPLICATE_PRECISION = 0.001;

function isSameCity(first, second) {
    return first.externalId === second.externalId
        || (Math.abs(first.latitude - second.latitude) < COORDINATE_DUPLICATE_PRECISION
            && Math.abs(first.longitude - second.longitude) < COORDINATE_DUPLICATE_PRECISION);
}

module.exports = { isSameCity };
