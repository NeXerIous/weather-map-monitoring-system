import { describe, expect, it } from 'vitest';
import rules from '../services/alertRules.js';
import savedCities from '../services/savedCities.js';

const { checkForecastAlerts, HOUR_MS } = rules;
const now = Date.parse('2026-12-10T12:00:00Z');

function forecast(hours, timezone = 'Europe/Minsk') {
    return {
        timezone,
        hourly: {
            time: hours.map(({ hour }) => (now + hour * HOUR_MS) / 1000),
            rain: hours.map(({ rain }) => rain),
            showers: hours.map(({ showers }) => showers),
            wind_gusts_10m: hours.map(({ gusts }) => gusts)
        }
    };
}

describe('forecast alert rules', () => {
    it('matches both thresholds and reports the beginning of the forecast hour', () => {
        const alerts = checkForecastAlerts(forecast([{ hour: 2, rain: 3, showers: 2, gusts: 60 }]), now);
        expect(alerts).toEqual([
            { key: 'heavy_rain:2026-12-10', type: 'heavy_rain', value: 5, startsAt: new Date(now + HOUR_MS), timezone: 'Europe/Minsk' },
            { key: 'wind_gusts:2026-12-10', type: 'wind_gusts', value: 60, startsAt: new Date(now + HOUR_MS), timezone: 'Europe/Minsk' }
        ]);
    });

    it('skips missing values and weather below the thresholds', () => {
        expect(checkForecastAlerts(forecast([
            { hour: 1, rain: 4.9, showers: 0, gusts: 59 },
            { hour: 2, rain: 8, showers: null, gusts: null }
        ]), now)).toEqual([]);
    });

    it('ignores past hours and those outside the next 24 hours', () => {
        const alerts = checkForecastAlerts(forecast([
            { hour: 0, rain: 6, showers: 0 },
            { hour: 24, rain: 6, showers: 0 },
            { hour: 25, gusts: 80 }
        ]), now);
        expect(alerts.map(({ type }) => type)).toEqual(['heavy_rain']);
    });

    it('keeps the first qualifying hour for each local date', () => {
        const alerts = checkForecastAlerts(forecast([
            { hour: 8, rain: 5, showers: 0 },
            { hour: 2, rain: 6, showers: 0 },
            { hour: 10, rain: 7, showers: 0 }
        ]), now);
        expect(alerts.map(({ key, value }) => [key, value])).toEqual([
            ['heavy_rain:2026-12-10', 6],
            ['heavy_rain:2026-12-11', 7]
        ]);
    });

    it('skips an incomplete response or an unknown timezone', () => {
        expect(checkForecastAlerts(null, now)).toEqual([]);
        expect(checkForecastAlerts(forecast([{ hour: 1, gusts: 80 }], 'Unknown/Zone'), now)).toEqual([]);
    });
});

it('matches cities by provider ID or nearby coordinates', () => {
    const minsk = { externalId: 'minsk', latitude: 53.9, longitude: 27.56 };
    expect(savedCities.isSameCity(minsk, { ...minsk, externalId: '2', latitude: 53.9004 })).toBe(true);
    expect(savedCities.isSameCity(minsk, { ...minsk, externalId: '2', latitude: 54 })).toBe(false);
    expect(savedCities.isSameCity(minsk, { ...minsk, latitude: 54 })).toBe(true);
});
