import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['tests/**/*.test.mjs'],
        coverage: {
            include: [
                'controllers/authController.js',
                'controllers/cityController.js',
                'middleware/auth.js',
                'routes/*AlertRoute*.js',
                'routes/alertRoutes.js',
                'services/{alertRules,savedCities,weatherAlerts}.js',
                'sockets/alertSockets.js'
            ]
        }
    }
});
