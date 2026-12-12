import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { io as connect } from 'socket.io-client';
import request from 'supertest';

process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:1/weather_test';
process.env.JWT_SECRET = 'local-test-secret';
delete process.env.DEMO_ALERT_SECRET;

const require = createRequire(import.meta.url);
const jwt = require('jsonwebtoken');
const app = require('../app');
const models = require('../models');
const { attachAlertSockets } = require('../sockets/alertSockets');
const { checkSubscribedCities } = require('../services/weatherAlerts');
const openMeteo = require('../services/openMeteo');
const registrationMail = require('../services/registrationMail');

function token(id, expiresIn = '1h') {
    return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn });
}

const city = { id: 8, name: 'Минск', latitude: 53.9, longitude: 27.56, alertsEnabled: true, userId: 1 };
const cityPayload = { name: 'Минск', latitude: 53.9, longitude: 27.56, externalId: 'minsk' };

beforeEach(() => {
    const transaction = { LOCK: { UPDATE: 'UPDATE' } };
    vi.spyOn(models.sequelize, 'transaction').mockImplementation((run) => run(transaction));
});

afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.DEMO_ALERT_SECRET;
});

function mockRegistrationCodes() {
    const records = new Map();
    vi.spyOn(models.sequelize, 'query').mockResolvedValue([]);
    vi.spyOn(models.RegistrationCode, 'findByPk').mockImplementation(async (email) => records.get(email) ?? null);
    vi.spyOn(models.RegistrationCode, 'upsert').mockImplementation(async (values) => {
        const record = {
            ...values,
            update: async (changes) => Object.assign(record, changes),
            destroy: async () => records.delete(values.email)
        };
        records.set(values.email, record);
    });
    vi.spyOn(models.RegistrationCode, 'destroy').mockImplementation(async ({ where }) => {
        if (where.email && records.get(where.email)?.digest === where.digest) {
            records.delete(where.email);
        }
    });
    const sendMail = vi.spyOn(registrationMail, 'sendRegistrationCode').mockResolvedValue();
    return { records, sendMail };
}

describe('account API', () => {
    it('requires an emailed code before creating the account and allows normal login afterward', async () => {
        const { records, sendMail } = mockRegistrationCodes();
        let account;
        vi.spyOn(models.User, 'findOne').mockImplementation(async () => account ?? null);
        vi.spyOn(models.User, 'create').mockImplementation(async (values) => {
            account = { ...values, id: 1, failedLoginAttempts: 0, update: vi.fn() };
            return account;
        });
        vi.spyOn(models.User, 'findByPk').mockImplementation(async () => ({
            id: account.id, email: account.email, alertSoundEnabled: false
        }));
        const password = 'TestPassword42';

        await request(app).post('/auth/register').send({ email: 'test@example.com', password }).expect(400);
        const issued = await request(app).post('/auth/register/request-code').send({ email: '  Test@example.com ' }).expect(200);
        expect(issued.body).toEqual({ retryAfter: 60 });
        const [[recipient, code]] = sendMail.mock.calls;
        expect(recipient).toBe('test@example.com');
        expect(code).toMatch(/^\d{6}$/);
        expect(records.get(recipient).digest).toMatch(/^[a-f0-9]{64}$/);
        expect(account).toBeUndefined();
        const registration = { email: '  Test@example.com ', password, code };

        const registered = await request(app).post('/auth/register').send(registration).expect(201);
        expect(registered.body.email).toBe('test@example.com');
        expect(account.passwordHash).toMatch(/^\$2/);
        expect(records.has(recipient)).toBe(false);
        await request(app).post('/auth/register').send(registration).expect(409);

        const login = await request(app).post('/auth/login').send({ email: account.email, password }).expect(200);
        const profile = await request(app).get('/profile').auth(login.body.token, { type: 'bearer' }).expect(200);
        expect(profile.body).toEqual({ id: 1, email: 'test@example.com', alertSoundEnabled: false });
    });

    it('enforces expiry, resend delay and a limit on wrong codes', async () => {
        const { records, sendMail } = mockRegistrationCodes();
        vi.spyOn(models.User, 'findOne').mockResolvedValue(null);
        const email = 'expiry@example.com';
        const password = 'TestPassword42';

        await request(app).post('/auth/register/request-code').send({ email }).expect(200);
        const cooldown = await request(app).post('/auth/register/request-code').send({ email }).expect(429);
        expect(cooldown.body.retryAfter).toBeGreaterThan(0);
        expect(cooldown.headers['retry-after']).toBe(String(cooldown.body.retryAfter));
        expect(sendMail).toHaveBeenCalledOnce();

        const [, code] = sendMail.mock.calls[0];
        const wrongCode = code === '000000' ? '111111' : '000000';
        for (let attempt = 0; attempt < 5; attempt++) {
            await request(app).post('/auth/register').send({ email, password, code: wrongCode }).expect(400);
        }
        const blocked = await request(app).post('/auth/register').send({ email, password, code }).expect(400);
        expect(blocked.body.error.message).toMatch(/Попытки закончились/);
        expect(records.get(email).failedAttempts).toBe(5);

        records.get(email).resendAt = new Date(Date.now() - 1);
        await request(app).post('/auth/register/request-code').send({ email }).expect(200);
        expect(records.get(email).failedAttempts).toBe(0);
        records.get(email).expiresAt = new Date(Date.now() - 1);
        const expired = await request(app).post('/auth/register').send({
            email, password, code: sendMail.mock.calls[1][1]
        }).expect(400);
        expect(expired.body.error.message).toMatch(/Код истёк/);
    });

    it('allows immediate retry when email delivery fails', async () => {
        const { records, sendMail } = mockRegistrationCodes();
        vi.spyOn(models.User, 'findOne').mockResolvedValue(null);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        sendMail.mockRejectedValueOnce(new Error('mail unavailable'));
        const email = 'retry@example.com';

        await request(app).post('/auth/register/request-code').send({ email }).expect(503);
        expect(records.has(email)).toBe(false);
        await request(app).post('/auth/register/request-code').send({ email }).expect(200);
        expect(sendMail).toHaveBeenCalledTimes(2);
        expect(warn).toHaveBeenCalledOnce();
    });

    it('rejects invalid credentials and expired tokens', async () => {
        vi.spyOn(models.User, 'findOne').mockResolvedValue(null);
        await request(app).post('/auth/login').send({ email: 'missing@example.com', password: 'TestPassword42' }).expect(401);
        await request(app).get('/profile').auth(token(1, -1), { type: 'bearer' }).expect(401);
    });

    it('saves the alert sound preference for the signed-in account', async () => {
        const users = [
            { id: 1, email: 'first@example.com', alertSoundEnabled: false },
            { id: 2, email: 'second@example.com', alertSoundEnabled: false }
        ];
        vi.spyOn(models.User, 'findByPk').mockImplementation(async (id) => users.find((user) => user.id === id));
        const update = vi.spyOn(models.User, 'update').mockImplementation(async (values, { where }) => {
            const user = users.find(({ id }) => where.id === id);
            if (!user) return [0];
            Object.assign(user, values);
            return [1];
        });

        await request(app).patch('/profile/alerts-sound').send({ enabled: true }).expect(401);
        await request(app).patch('/profile/alerts-sound').auth(token(1), { type: 'bearer' })
            .send({ enabled: 'true' }).expect(400);
        const enabled = await request(app).patch('/profile/alerts-sound').auth(token(1), { type: 'bearer' })
            .send({ enabled: true, userId: 2 }).expect(200);
        expect(enabled.body).toEqual({ alertSoundEnabled: true });
        expect(update).toHaveBeenCalledOnce();
        const profile = await request(app).get('/profile').auth(token(1), { type: 'bearer' }).expect(200);
        expect(profile.body.alertSoundEnabled).toBe(true);
        expect(users[1].alertSoundEnabled).toBe(false);
    });
});

describe('saved cities API', () => {
    it('requires an account and scopes GeoJSON to the signed-in user', async () => {
        const findCities = vi.spyOn(models.City, 'findAll').mockResolvedValue([city]);
        await request(app).get('/cities/geojson').expect(401);
        expect(findCities).not.toHaveBeenCalled();
        const response = await request(app).get('/cities/geojson').auth(token(1), { type: 'bearer' }).expect(200);
        expect(response.body.features[0].properties).toMatchObject({ name: 'Минск', alertsEnabled: true });
        expect(findCities).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 1 } }));
    });

    it('permits the same city for separate accounts and rejects a duplicate in one account', async () => {
        vi.spyOn(models.User, 'findByPk').mockResolvedValue({ id: 1 });
        const records = [];
        vi.spyOn(models.City, 'findAll').mockImplementation(async ({ where }) => records.filter((row) => row.userId === where.userId));
        vi.spyOn(models.City, 'create').mockImplementation(async (values) => {
            const record = { id: records.length + 1, ...values };
            records.push(record);
            return record;
        });

        await request(app).post('/cities').auth(token(1), { type: 'bearer' }).send({ ...cityPayload, userId: 9 }).expect(201);
        await request(app).post('/cities').auth(token(1), { type: 'bearer' }).send(cityPayload).expect(409);
        await request(app).post('/cities').auth(token(2), { type: 'bearer' }).send(cityPayload).expect(201);
        expect(records.map(({ userId }) => userId)).toEqual([1, 2]);
    });

    it('only lets the owner delete their city or change its alerts', async () => {
        const update = vi.spyOn(models.City, 'update').mockImplementation(async (_, { where }) => [where.userId === 1 ? 1 : 0]);
        const destroy = vi.spyOn(models.City, 'destroy').mockResolvedValue(0);
        await request(app).patch('/cities/8/alerts').auth(token(2), { type: 'bearer' }).send({ enabled: true }).expect(404);
        await request(app).delete('/cities/8').auth(token(2), { type: 'bearer' }).expect(404);
        expect(destroy).toHaveBeenCalledWith({ where: { id: 8, userId: 2 } });
        const enabled = await request(app).patch('/cities/8/alerts').auth(token(1), { type: 'bearer' }).send({ enabled: true }).expect(200);
        expect(enabled.body).toEqual({ alertsEnabled: true });
        expect(update).toHaveBeenLastCalledWith({ alertsEnabled: true }, { where: { id: 8, userId: 1 } });
    });

    it('explains how to update the database if saving needs a missing column', async () => {
        vi.spyOn(models.User, 'findByPk').mockResolvedValue({ id: 1 });
        vi.spyOn(models.City, 'findAll').mockResolvedValue([]);
        vi.spyOn(models.City, 'create').mockRejectedValue({
            name: 'SequelizeDatabaseError', original: { code: '42703' }
        });
        vi.spyOn(console, 'error').mockImplementation(() => {});

        const response = await request(app).post('/cities').auth(token(1), { type: 'bearer' }).send(cityPayload).expect(503);
        expect(response.body.error.message).toContain('npm run db:migrate');
    });
});

describe('alerts', () => {
    it('checks one forecast for shared coordinates and notifies each account once across repeated runs', async () => {
        const secondCity = { ...city, id: 9, userId: 2 };
        const unsubscribedCity = { ...city, id: 10, userId: 3 };
        vi.spyOn(models.City, 'findAll').mockResolvedValue([city, secondCity, unsubscribedCity]);
        vi.spyOn(models.City, 'findOne').mockImplementation(async ({ where }) => {
            return [city, secondCity].find(({ id }) => id === where.id) ?? null;
        });
        const fetchAlerts = vi.spyOn(openMeteo, 'fetchAlertForecasts').mockResolvedValue([{
            timezone: 'Europe/Minsk',
            hourly: {
                time: [Math.floor(Date.now() / 1000) + 3600],
                rain: [8],
                showers: [0],
                wind_gusts_10m: [20]
            }
        }]);
        const saved = new Map();
        vi.spyOn(models.WeatherAlert, 'findOrCreate').mockImplementation(async ({ where, defaults }) => {
            const key = `${where.userId}:${where.deduplicationKey}`;
            if (saved.has(key)) return [saved.get(key), false];
            const record = { id: saved.size + 1, ...defaults };
            saved.set(key, record);
            return [record, true];
        });
        const notify = vi.fn();

        await checkSubscribedCities(notify);
        await checkSubscribedCities(notify);
        expect(fetchAlerts.mock.calls.map(([points]) => points.length)).toEqual([1, 1]);
        expect(notify.mock.calls.map(([userId, alert]) => [userId, alert.type])).toEqual([
            [1, 'heavy_rain'],
            [2, 'heavy_rain']
        ]);
    });

    it('returns saved alerts after reconnect and only allows their owner to mark them read', async () => {
        const alert = { id: 5, userId: 1, cityName: 'Минск', readAt: null };
        alert.update = async ({ readAt }) => { alert.readAt = readAt; };
        const findAlerts = vi.spyOn(models.WeatherAlert, 'findAll').mockResolvedValue([alert]);
        vi.spyOn(models.WeatherAlert, 'findOne').mockImplementation(async ({ where }) => where.userId === 1 ? alert : null);

        const list = await request(app).get('/alerts').auth(token(1), { type: 'bearer' }).expect(200);
        expect(list.body).toEqual([{ id: 5, cityName: 'Минск', latitude: null, longitude: null, countryCode: null, readAt: null }]);
        expect(findAlerts).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 1 } }));
        await request(app).patch('/alerts/5/read').auth(token(2), { type: 'bearer' }).expect(404);
        const marked = await request(app).patch('/alerts/5/read').auth(token(1), { type: 'bearer' }).expect(200);
        const repeated = await request(app).patch('/alerts/5/read').auth(token(1), { type: 'bearer' }).expect(200);
        expect(marked.body.readAt).toBeTruthy();
        expect(repeated.body.readAt).toBe(marked.body.readAt);
    });

    it('marks submitted alerts in bulk without changing their original read time or touching another owner', async () => {
        const savedReadAt = new Date('2026-12-10T09:00:00Z');
        const alerts = [
            { id: 5, userId: 1, cityName: 'Минск', latitude: 53.9, longitude: 27.56, countryCode: 'BY', readAt: null },
            { id: 6, userId: 1, readAt: savedReadAt },
            { id: 7, userId: 2, readAt: null },
            { id: 8, userId: 1, readAt: null }
        ];
        function findSelected({ id, userId }) {
            const selectedIds = id[Reflect.ownKeys(id)[0]];
            return alerts.filter((alert) => userId === alert.userId && selectedIds.includes(alert.id));
        }
        vi.spyOn(models.WeatherAlert, 'update').mockImplementation(async ({ readAt }, { where }) => {
            for (const alert of findSelected(where)) {
                if (alert.readAt === where.readAt) alert.readAt = readAt;
            }
        });
        vi.spyOn(models.WeatherAlert, 'findAll').mockImplementation(async ({ where }) => findSelected(where));

        const path = '/alerts/read';
        await request(app).patch(path).send({ ids: [5] }).expect(401);
        await request(app).patch(path).auth(token(1), { type: 'bearer' }).send({ ids: ['5'] }).expect(400);
        const result = await request(app).patch(path).auth(token(1), { type: 'bearer' })
            .send({ ids: [5, 6, 7, 5] }).expect(200);
        expect(result.body.alerts.map(({ id }) => id)).toEqual([5, 6]);
        expect(result.body.alerts[0]).toMatchObject({ latitude: 53.9, longitude: 27.56, countryCode: 'BY' });
        expect(result.body.alerts[0].readAt).toBeTruthy();
        expect(result.body.alerts[1].readAt).toBe(savedReadAt.toISOString());
        expect(alerts[2].readAt).toBeNull();
        expect(alerts[3].readAt).toBeNull();
    });

    it('gates demo mode and persists the fixture before sending the event', async () => {
        await request(app).post('/internal/alerts/demo').send({ all: true }).expect(404);
        process.env.DEMO_ALERT_SECRET = 'demo-test-secret';
        await request(app).post('/internal/alerts/demo').send({ all: true }).expect(404);
        vi.spyOn(models.User, 'findAll').mockResolvedValue([{ id: 1 }]);
        vi.spyOn(models.City, 'findOne').mockResolvedValue(city);
        const create = vi.spyOn(models.WeatherAlert, 'create').mockImplementation(async (values) => ({ id: 5, ...values }));
        app.locals.notifyAlert = vi.fn();

        const result = await request(app).post('/internal/alerts/demo')
            .auth('demo-test-secret', { type: 'bearer' }).send({ email: 'test@example.com' }).expect(200);
        expect(result.body).toEqual({ count: 1 });
        expect(create).toHaveBeenCalledWith(expect.objectContaining({ source: 'demo', value: 7 }));
        expect(app.locals.notifyAlert).toHaveBeenCalledWith(1, expect.objectContaining({ id: 5, source: 'demo' }));
        expect(create.mock.invocationCallOrder[0]).toBeLessThan(app.locals.notifyAlert.mock.invocationCallOrder[0]);
    });

    it('delivers live events only to the private room created from the JWT', async () => {
        const server = createServer();
        const { io, notifyUser } = attachAlertSockets(server);
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        const endpoint = `http://127.0.0.1:${server.address().port}`;
        const user1 = connect(endpoint, { auth: { token: token(1) }, reconnection: false });
        const user2 = connect(endpoint, { auth: { token: token(2), userId: 1 }, reconnection: false });
        const guest = connect(endpoint, { reconnection: false });

        try {
            const rejected = new Promise((resolve) => guest.once('connect_error', resolve));
            await Promise.all([once(user1, 'connect'), once(user2, 'connect'), rejected]);
            expect(guest.connected).toBe(false);
            const received = once(user1, 'alert:new');
            const otherReceived = vi.fn();
            user2.on('alert:new', otherReceived);
            notifyUser(1, { id: 42 });
            expect(await received).toEqual([{ id: 42 }]);
            expect(otherReceived).not.toHaveBeenCalled();
        } finally {
            user1.disconnect();
            user2.disconnect();
            guest.disconnect();
            await io.close();
        }
    });
});
