const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const {
    TARGETS,
    acquirePreparation,
    releasePreparation,
    recordAttempt,
    getPreparationStatus,
    getAllPreparationStatuses
} = require('../services/forecastPreparation');

require('dotenv').config({ quiet: true });

const PROJECT_DIR = path.join(__dirname, '..');
const UPSTREAM_LIMIT_EXIT_CODE = 75;
const USAGE = [
    'npm run forecast:prepare -- status [world|icon-eu]',
    'npm run forecast:prepare -- world [--rerender]',
    'npm run forecast:prepare -- icon-eu [--hours N] [--time ISO]'
].join('\n');

function pythonExecutable() {
    const venvPython = process.platform === 'win32'
        ? path.join(PROJECT_DIR, '.venv-icon-eu', 'Scripts', 'python.exe')
        : path.join(PROJECT_DIR, '.venv-icon-eu', 'bin', 'python');
    return process.env.ICON_EU_PYTHON || (fs.existsSync(venvPython) ? venvPython : 'python');
}

function workerCommand(target, options) {
    if (target === 'world') {
        if (options.length > 1 || (options.length === 1 && options[0] !== '--rerender')) {
            throw new Error(USAGE);
        }

        return { executable: process.execPath, args: ['scripts/precache-world.js', ...options] };
    }

    for (let index = 0; index < options.length; index += 2) {
        if (!['--hours', '--time'].includes(options[index]) || !options[index + 1]) throw new Error(USAGE);
    }

    return { executable: pythonExecutable(), args: ['scripts/precache-icon-eu.py', ...options] };
}

async function runWorker({ executable, args }, onStarted) {
    const child = spawn(executable, args, { cwd: PROJECT_DIR, stdio: 'inherit' });
    let interrupted = false;
    const interrupt = () => {
        interrupted = true;
        child.kill();
    };

    const finished = new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', (code, signal) => resolve({ code, interrupted: interrupted || Boolean(signal) }));
    });

    process.on('SIGINT', interrupt);
    process.on('SIGTERM', interrupt);

    try {
        try {
            if (child.pid) onStarted(child.pid);
        } catch (error) {
            child.kill();
            await finished.catch(() => {});
            throw error;
        }

        return await finished;
    } finally {
        process.off('SIGINT', interrupt);
        process.off('SIGTERM', interrupt);
    }
}

async function prepareForecast(target, command) {
    const owner = acquirePreparation(target);
    const attempt = { owner, status: 'running', startedAt: new Date().toISOString() };

    try {
        recordAttempt(target, attempt);
        const result = await runWorker(command, (workerPid) => {
            attempt.workerPid = workerPid;
            recordAttempt(target, attempt);
        });

        if (result.interrupted) {
            attempt.status = 'interrupted';
            process.exitCode = 130;
            console.error(`Прогрев «${target}» прерван`);
        } else if (result.code === UPSTREAM_LIMIT_EXIT_CODE) {
            attempt.status = 'paused';
            process.exitCode = UPSTREAM_LIMIT_EXIT_CODE;
            console.error(`Прогрев «${target}» приостановлен. Повтори команду после восстановления лимита.`);
        } else if (result.code !== 0) {
            throw new Error(`Прогрев «${target}» завершился с кодом ${result.code}`);
        } else {
            attempt.status = 'finished';
        }
    } catch (error) {
        attempt.status = 'failed';
        throw error;
    } finally {
        try {
            recordAttempt(target, { ...attempt, finishedAt: new Date().toISOString() });
        } finally {
            releasePreparation(target, owner);
        }
    }

    console.log(JSON.stringify(getPreparationStatus(target), null, 2));
}

async function main() {
    const [target, ...options] = process.argv.slice(2);
    if (!target || target === '--help') {
        console.log(USAGE);
        return;
    }

    if (target === 'status') {
        const [requestedTarget] = options;
        if (options.length > 1 || (requestedTarget && !TARGETS.includes(requestedTarget))) throw new Error(USAGE);

        const status = requestedTarget ? getPreparationStatus(requestedTarget) : getAllPreparationStatuses();
        console.log(JSON.stringify(status, null, 2));
        return;
    }

    if (!TARGETS.includes(target)) throw new Error(USAGE);

    await prepareForecast(target, workerCommand(target, options));
}

main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
