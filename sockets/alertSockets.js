const { Server } = require('socket.io');
const { verifyToken } = require('../middleware/auth');

function userRoom(userId) {
    return `alerts:${userId}`;
}

function attachAlertSockets(server) {
    const io = new Server(server, { cors: { origin: true } });
    io.use((socket, next) => {
        try {
            const user = verifyToken(socket.handshake.auth.token);
            socket.data.user = user;
            next();
        } catch {
            next(new Error('Требуется действующий вход'));
        }
    });

    io.on('connection', (socket) => {
        const { id, exp } = socket.data.user;
        socket.join(userRoom(id));
        const timeout = setTimeout(() => socket.disconnect(true), Math.max(0, exp * 1000 - Date.now()));
        socket.on('disconnect', () => clearTimeout(timeout));
    });

    return {
        io,
        notifyUser: (userId, alert) => io.to(userRoom(userId)).emit('alert:new', alert)
    };
}

module.exports = { attachAlertSockets };
