require('dotenv').config();

const database = {
    use_env_variable: 'DATABASE_URL',
    dialect: 'postgres'
};

module.exports = {
    development: database,
    production: database,
    test: { ...database, use_env_variable: 'TEST_DATABASE_URL' }
};
