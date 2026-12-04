const { MongoClient } = require('mongodb');

const DEFAULT_MONGODB_URL = 'mongodb://127.0.0.1:27017/weather_map_v4';
let client;
let connection;

function getMongoDatabase() {
    if (!connection) {
        const newClient = new MongoClient(process.env.MONGODB_URL || DEFAULT_MONGODB_URL, {
            connectTimeoutMS: 1500,
            serverSelectionTimeoutMS: 1500,
            socketTimeoutMS: 1500,
            waitQueueTimeoutMS: 1500,
            maxPoolSize: 5,
            ignoreUndefined: true
        });

        client = newClient;
        connection = newClient.connect().then(() => newClient.db()).catch(async (error) => {
            if (client === newClient) {
                client = null;
                connection = null;
            }
            await newClient.close().catch(() => {});
            throw error;
        });
    }

    return connection;
}

async function closeMongoConnection() {
    const activeClient = client;
    client = null;
    connection = null;
    await activeClient?.close();
}

module.exports = { getMongoDatabase, closeMongoConnection };
