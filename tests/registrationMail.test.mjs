import { createRequire } from 'node:module';
import { afterEach, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const nodemailer = require('nodemailer');
const { sendRegistrationCode } = require('../services/registrationMail');

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
});

it('sends the code from the configured Gmail account over TLS', async () => {
    vi.stubEnv('GMAIL_USER', ' weather.sender@gmail.com ');
    vi.stubEnv('GMAIL_APP_PASSWORD', 'abcd efgh ijkl mnop');
    const sendMail = vi.fn().mockResolvedValue({});
    const createTransport = vi.spyOn(nodemailer, 'createTransport').mockReturnValue({ sendMail });

    await sendRegistrationCode('student@example.com', '012345');

    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user: 'weather.sender@gmail.com', pass: 'abcdefghijklmnop' }
    }));
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
        from: { name: 'Погодная карта', address: 'weather.sender@gmail.com' },
        to: { address: 'student@example.com' },
        text: expect.stringContaining('012345')
    }));
});

it('skips the network request when Gmail credentials are missing', async () => {
    vi.stubEnv('GMAIL_USER', '');
    vi.stubEnv('GMAIL_APP_PASSWORD', '');
    const createTransport = vi.spyOn(nodemailer, 'createTransport');

    await expect(sendRegistrationCode('student@example.com', '012345'))
        .rejects.toMatchObject({ code: 'GMAIL_NOT_CONFIGURED' });

    expect(createTransport).not.toHaveBeenCalled();
});
