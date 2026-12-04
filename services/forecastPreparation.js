const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { worldMetaPath } = require('./worldImages');

const DATA_ROOT = path.join(__dirname, '..', 'data');
const PREPARATION_DIR = path.join(DATA_ROOT, 'preparation');
const TARGETS = ['world', 'icon-eu'];
const HOUR_MS = 60 * 60 * 1000;

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

function manifestHours(target) {
    if (target === 'world') {
        return readJson(worldMetaPath)?.hours ?? [];
    }

    const manifest = readJson(path.join(DATA_ROOT, 'icon-eu', 'meta.json'));
    return manifest?.frames?.map(({ validTime }) => validTime) ?? [];
}

function forecastTimeMs(value) {
    if (typeof value !== 'string') return NaN;
    // У старых мировых кадров час записан без суффикса Z, но относится к UTC.
    const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ? `${value}Z` : value;
    return Date.parse(utc);
}

function dataWindow(target) {
    const hours = manifestHours(target).map(forecastTimeMs).filter(Number.isFinite);
    if (hours.length === 0) {
        return { dataStatus: 'missing', validFrom: null, validUntil: null };
    }

    const firstHour = Math.min(...hours);
    const lastHour = Math.max(...hours);
    return {
        dataStatus: Date.now() >= lastHour + HOUR_MS ? 'stale' : 'ready',
        validFrom: new Date(firstHour).toISOString(),
        validUntil: new Date(lastHour).toISOString()
    };
}

function attemptPath(target) {
    return path.join(PREPARATION_DIR, `${target}.json`);
}

function recordAttempt(target, attempt) {
    const destination = attemptPath(target);
    const temporaryFile = `${destination}.${randomUUID()}.tmp`;

    try {
        fs.writeFileSync(temporaryFile, JSON.stringify(attempt));
        fs.renameSync(temporaryFile, destination);
    } finally {
        fs.rmSync(temporaryFile, { force: true });
    }
}

function lockPath(target) {
    return path.join(PREPARATION_DIR, `${target}.lock`);
}

function readLockOwner(target) {
    try {
        const owner = fs.readdirSync(lockPath(target)).find((name) => /^\d+-[a-f\d-]+$/.test(name));
        return owner ? { name: owner, pid: Number(owner.split('-')[0]) } : null;
    } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

function processIsAlive(pid) {
    if (!Number.isSafeInteger(pid) || pid <= 0) return false;

    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return error.code === 'EPERM';
    }
}

function attemptIsRunning(owner, attempt) {
    return owner && (processIsAlive(owner.pid) ||
        (owner.name === attempt?.owner && processIsAlive(attempt.workerPid)));
}

function removeEmptyLock(target) {
    try {
        fs.rmdirSync(lockPath(target));
    } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST') {
            throw error;
        }
    }
}

function releasePreparation(target, owner) {
    const ownerFile = path.join(lockPath(target), owner);

    try {
        fs.unlinkSync(ownerFile);
    } catch (error) {
        if (error.code === 'ENOENT') return;
        throw error;
    }

    removeEmptyLock(target);
}

function acquirePreparation(target) {
    fs.mkdirSync(PREPARATION_DIR, { recursive: true });

    const owner = `${process.pid}-${randomUUID()}`;
    const staging = fs.mkdtempSync(path.join(PREPARATION_DIR, `${target}-`));
    const ownerFile = path.join(staging, owner);

    try {
        fs.writeFileSync(ownerFile, '');

        for (let attempt = 0; attempt < 4; attempt += 1) {
            try {
                // Публикуем каталог уже с владельцем. Пустая блокировка не считается активной.
                fs.renameSync(staging, lockPath(target));
                return owner;
            } catch (error) {
                if (!['EACCES', 'EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code)) throw error;
            }

            const existingOwner = readLockOwner(target);
            if (attemptIsRunning(existingOwner, readJson(attemptPath(target)))) {
                throw new Error(`Прогрев «${target}» уже запущен`);
            }

            if (existingOwner) {
                releasePreparation(target, existingOwner.name);
            } else {
                removeEmptyLock(target);
            }
        }

        throw new Error(`Не удалось получить блокировку прогрева «${target}»`);
    } finally {
        if (fs.existsSync(staging)) {
            fs.rmSync(ownerFile, { force: true });
            fs.rmdirSync(staging);
        }
    }
}

function getPreparationStatus(target) {
    const window = dataWindow(target);
    const attempt = readJson(attemptPath(target));
    const running = attemptIsRunning(readLockOwner(target), attempt);
    let status = window.dataStatus;

    if (running) {
        status = 'running';
    } else if (attempt?.status === 'failed') {
        status = 'failed';
    } else if (attempt?.status === 'paused') {
        status = 'paused';
    } else if (attempt?.status === 'running' || attempt?.status === 'interrupted') {
        status = 'interrupted';
    }

    return {
        ...window,
        status,
        startedAt: attempt?.startedAt ?? null,
        finishedAt: attempt?.finishedAt ?? null
    };
}

function getAllPreparationStatuses() {
    return Object.fromEntries(TARGETS.map((target) => [target, getPreparationStatus(target)]));
}

module.exports = {
    TARGETS,
    acquirePreparation,
    releasePreparation,
    recordAttempt,
    getPreparationStatus,
    getAllPreparationStatuses
};
