const { getMongoDatabase } = require('./mongoConnection');

const COLLECTION_NAME = 'forecast_cache';
const RETRY_DELAY_MS = 30_000;

let indexedDatabase;
let indexPromise;
let nextRetryTime = 0;

async function getCollection() {
    const database = await getMongoDatabase();
    const collection = database.collection(COLLECTION_NAME);

    if (indexedDatabase !== database) {
        indexedDatabase = database;
        indexPromise = collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch((error) => {
            if (indexedDatabase === database) indexedDatabase = null;
            throw error;
        });
    }

    await indexPromise;
    return collection;
}

async function useCache(operation, fallback) {
    if (Date.now() < nextRetryTime) return fallback;

    try {
        return await operation(await getCollection());
    } catch (error) {
        if (Date.now() >= nextRetryTime) {
            nextRetryTime = Date.now() + RETRY_DELAY_MS;
            console.warn(`Кэш погоды MongoDB временно недоступен (${error.name}). Используется кэш в памяти.`);
        }

        return fallback;
    }
}

function readForecasts(cacheKeys, payloadVersion) {
    return useCache((collection) => collection.find({
        _id: { $in: cacheKeys },
        'payload.v': payloadVersion,
        expiresAt: { $gt: new Date() }
    }).toArray(), []);
}

function writeForecasts(documents) {
    return useCache((collection) => collection.bulkWrite(documents.map(({ _id, ...fields }) => ({
        updateOne: {
            filter: { _id },
            update: { $set: fields },
            upsert: true
        }
    })), { ordered: false }));
}

module.exports = { readForecasts, writeForecasts };
