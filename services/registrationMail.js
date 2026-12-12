const nodemailer = require('nodemailer');

async function sendRegistrationCode(email, code) {
    const sender = process.env.GMAIL_USER?.trim();
    const appPassword = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, '');

    if (!sender || !appPassword) {
        const error = new Error('Для отправки письма нужны GMAIL_USER и GMAIL_APP_PASSWORD');
        error.code = 'GMAIL_NOT_CONFIGURED';
        throw error;
    }

    const mail = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user: sender, pass: appPassword },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000
    });

    await mail.sendMail({
        from: { name: 'Погодная карта', address: sender },
        to: { address: email },
        subject: 'Код регистрации в Погодной карте',
        text: `Ваш код регистрации: ${code}\n\nВведите его в форме регистрации. Код действует 10 минут.`
    });
}

module.exports = { sendRegistrationCode };
