const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

const WORKER_FILE = __filename;
const METHODS = {
    mograph: ['mograph', 'makeMographVideoInline'],
    lyricVideo: ['lyricVideo', 'makeLyricVideoInline'],
    bratVideo: ['bratVideo', 'makeVideoInline'],
    vscodeVideo: ['vscodeVideo', 'makeVscodeVideoInline']
};

if (!isMainThread && workerData && workerData.__mediaRender) {
    (async () => {
        try {
            const spec = METHODS[workerData.kind];
            if (!spec) throw new Error(`Jenis render tidak dikenal: ${workerData.kind}`);
            const mod = require(`./${spec[0]}`);
            const fn = mod[spec[1]];
            if (typeof fn !== 'function') throw new Error(`Fungsi render tidak ditemukan: ${spec[1]}`);
            const payload = workerData.payload || {};
            if (payload.audioBuffer && !Buffer.isBuffer(payload.audioBuffer)) payload.audioBuffer = Buffer.from(payload.audioBuffer);
            if (payload.coverBuffer && !Buffer.isBuffer(payload.coverBuffer)) payload.coverBuffer = Buffer.from(payload.coverBuffer);
            if (workerData.wantProgress) {
                payload.onProgress = (current, total) => {
                    parentPort.postMessage({ __mediaRenderProgress: true, current, total });
                };
            }
            const result = await fn(payload);
            parentPort.postMessage({ __mediaRenderDone: true, result });
        } catch (err) {
            parentPort.postMessage({
                __mediaRenderError: true,
                error: {
                    message: err?.message || String(err),
                    code: err?.code || null,
                    stack: err?.stack || ''
                }
            });
        }
    })();
}

let queue = Promise.resolve();

function reviveResult(result) {
    if (!result || typeof result !== 'object') return result;
    for (const key of ['buffer', 'thumbnail']) {
        if (result[key] && !Buffer.isBuffer(result[key])) result[key] = Buffer.from(result[key]);
    }
    return result;
}

function runWorker(kind, payload, onProgress) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(WORKER_FILE, {
            workerData: { __mediaRender: true, kind, payload, wantProgress: typeof onProgress === 'function' }
        });
        let settled = false;
        const finish = (fn, value) => {
            if (settled) return;
            settled = true;
            try {
                const closing = worker.terminate();
                if (closing && closing.catch) closing.catch(() => {});
            } catch { /* abaikan */ }
            fn(value);
        };
        worker.on('message', (msg) => {
            if (msg?.__mediaRenderProgress) {
                if (onProgress) {
                    try { onProgress(msg.current, msg.total); } catch { /* abaikan */ }
                }
                return;
            }
            if (msg?.__mediaRenderDone) return finish(resolve, reviveResult(msg.result));
            if (msg?.__mediaRenderError) {
                const err = new Error(msg.error?.message || 'Render gagal');
                if (msg.error?.code) err.code = msg.error.code;
                if (msg.error?.stack) err.stack = msg.error.stack;
                return finish(reject, err);
            }
        });
        worker.once('error', (err) => finish(reject, err));
        worker.once('exit', (code) => {
            if (!settled) finish(reject, new Error(`Render worker berhenti sebelum selesai (kode ${code})`));
        });
    });
}

function runMediaRender(kind, args = {}, opts = {}) {
    const payload = { ...(args || {}) };
    const onProgress = typeof opts.onProgress === 'function'
        ? opts.onProgress
        : (typeof payload.onProgress === 'function' ? payload.onProgress : null);
    delete payload.onProgress;
    const job = queue.catch(() => {}).then(() => runWorker(kind, payload, onProgress));
    queue = job.catch(() => {});
    return job;
}

module.exports = { runMediaRender };
