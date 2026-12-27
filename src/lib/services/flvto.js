/**
 * Scraper YouTube -> MP3 lewat https://flvto.world/
 * flvto.world memakai layanan embed.dlsrv.online (Cap proof-of-work + /api/v3).
 */
const crypto = require('crypto');
const vm = require('vm');
const zlib = require('zlib');
const axios = require('axios');

const EMBED_ORIGIN = 'https://embed.dlsrv.online';
const CAP_ENDPOINT = 'https://check.dlsrv.online/30bb427100/';
const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const VALID_QUALITIES = ['320', '256', '128', '96', '64'];

const EMBED_HEADERS = {
    'User-Agent': DEFAULT_UA,
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Origin': EMBED_ORIGIN,
    'Referer': `${EMBED_ORIGIN}/`,
    'Sec-Ch-Ua': '"Chromium";v="120", "Not-A.Brand";v="24"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin'
};

const CAP_HEADERS = {
    'User-Agent': DEFAULT_UA,
    'Accept': '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Origin': EMBED_ORIGIN,
    'Referer': `${EMBED_ORIGIN}/`,
    'Content-Type': 'text/plain;charset=UTF-8',
    'Sec-Ch-Ua': '"Chromium";v="120", "Not-A.Brand";v="24"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"Windows"',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin'
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const RETRY_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EPIPE']);

function isRetryable(err) {
    const status = err?.response?.status || err?.status;
    if (RETRY_CODES.has(err?.code)) return true;
    if (Number.isInteger(status) && status >= 500) return true;
    return false;
}

async function withRetry(fn, attempts = 2, baseDelay = 800) {
    let last;
    for (let i = 0; i < attempts; i++) {
        try {
            return await fn();
        } catch (err) {
            last = err;
            if (i === attempts - 1 || !isRetryable(err)) throw err;
            await sleep(baseDelay * (i + 1));
        }
    }
    throw last;
}

function extractVideoId(input) {
    const str = String(input || '').trim();
    if (!str) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const m = str.match(/(?:youtu\.be\/|(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|v\/|live\/))([a-zA-Z0-9_-]{11})/i);
    if (m) return m[1];
    const q = str.match(/[?&](?:videoId|v)=([a-zA-Z0-9_-]{11})(?:&|$)/);
    return q ? q[1] : null;
}

function bitrateToQuality(bitrate) {
    const n = parseInt(String(bitrate || '128').replace(/[^0-9]/g, ''), 10) || 128;
    if (VALID_QUALITIES.includes(String(n))) return String(n);
    return VALID_QUALITIES.reduce((best, q) => (Math.abs(Number(q) - n) < Math.abs(Number(best) - n) ? q : best), '128');
}

/* ───────────────────────── Cap proof-of-work ───────────────────────── */

const MASK = 0xFFFFFFFF;

function fnv1aLike(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h >>> 0;
}

function xorshift32(x) {
    x = x >>> 0;
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    return x >>> 0;
}

function derive(input, length) {
    let x = fnv1aLike(input);
    let out = '';
    while (out.length < length) {
        x = xorshift32(x);
        out += x.toString(16).padStart(8, '0');
    }
    return out.slice(0, length);
}

function solveOne(salt, target) {
    const prefix = Buffer.from(salt);
    let nonce = 0;
    for (;;) {
        const hash = crypto.createHash('sha256').update(prefix).update(String(nonce)).digest('hex');
        if (hash.startsWith(target)) return nonce;
        nonce++;
    }
}

function solveChallenge(token, count, saltSize, difficulty) {
    const solutions = [];
    for (let k = 1; k <= count; k++) {
        const salt = derive(`${token}${k}`, saltSize);
        const target = derive(`${token}${k}d`, difficulty);
        solutions.push(solveOne(salt, target));
    }
    return solutions;
}

function makeFakeNode() {
    const node = {
        style: {},
        children: [],
        innerText: '',
        parentNode: null,
        appendChild(child) {
            child.parentNode = node;
            node.children.push(child);
            return child;
        },
        removeChild(child) {
            const index = node.children.indexOf(child);
            if (index >= 0) node.children.splice(index, 1);
            if (child) child.parentNode = null;
        },
        get lastElementChild() {
            return node.children.length ? node.children[node.children.length - 1] : null;
        }
    };
    return node;
}

function computeInstrumentation(script) {
    const src = String(script || '');
    const idMatch = src.match(/nonce\s*:\s*"([^"]+)"/);
    const id = idMatch && idMatch[1];
    if (!id) throw new Error('ID instrumentation tidak ditemukan');

    const blockRe = /(?:var|let|const)\s+[A-Za-z_$][\w$]*\s*=\s*\d+\s*(?:;\s*(?:var|let|const)\s+[A-Za-z_$][\w$]*\s*=\s*\d+\s*){1,5};/g;
    const matches = [...src.matchAll(blockRe)];
    const match = matches[matches.length - 1];
    if (!match) throw new Error('Blok instrumentation tidak dikenali');

    const start = match.index;
    const end = src.indexOf(';})();', start);
    if (end < 0) throw new Error('Akhir blok instrumentation tidak ditemukan');

    const sandbox = {
        document: { body: makeFakeNode(), createElement: () => makeFakeNode() },
        navigator: { userAgent: DEFAULT_UA },
        Math,
        Date,
        parseInt,
        String,
        Number
    };
    vm.createContext(sandbox);
    const state = vm.runInContext(`(function(){${src.slice(start, end + 1)}})()`, sandbox, { timeout: 5000 });
    if (!state || typeof state !== 'object') throw new Error('Instrumentation gagal dihitung');
    return { id, state };
}

async function capAttempt() {
    const challengeRes = await withRetry(() => axios.post(`${CAP_ENDPOINT}challenge`, '{}', {
        headers: CAP_HEADERS,
        timeout: 20000,
        validateStatus: () => true
    }), 2, 600);
    const challenge = challengeRes.data;
    if (challengeRes.status !== 200 || !challenge?.challenge || !challenge?.token) {
        const err = new Error(challenge?.error || `Gagal mengambil challenge Cap (HTTP ${challengeRes.status})`);
        err.status = challengeRes.status;
        throw err;
    }

    const solutions = solveChallenge(
        challenge.token,
        Number(challenge.challenge.c) || 0,
        Number(challenge.challenge.s) || 32,
        Number(challenge.challenge.d) || 4
    );

    let instr = null;
    if (challenge.instrumentation) {
        try {
            const script = zlib.inflateRawSync(Buffer.from(challenge.instrumentation, 'base64')).toString('utf8');
            const { id, state } = computeInstrumentation(script);
            instr = { i: id, state, ts: Date.now() };
        } catch (err) {
            throw new Error(`Instrumentation Cap gagal: ${err.message}`);
        }
    }

    const redeemRes = await withRetry(() => axios.post(`${CAP_ENDPOINT}redeem`, {
        token: challenge.token,
        solutions,
        ...(instr ? { instr } : {})
    }, {
        headers: { ...CAP_HEADERS, 'Content-Type': 'application/json' },
        timeout: 20000,
        validateStatus: () => true
    }), 2, 600);
    const redeemed = redeemRes.data;
    if (redeemRes.status !== 200 || !redeemed?.success || !redeemed?.token) {
        const err = new Error(redeemed?.error || `Redeem Cap gagal (HTTP ${redeemRes.status})`);
        err.status = redeemRes.status;
        throw err;
    }
    return redeemed.token;
}

async function solveCap() {
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            return await capAttempt();
        } catch (err) {
            lastErr = err;
            if (attempt < 2) await sleep(700 * (attempt + 1));
        }
    }
    throw lastErr;
}

/* ───────────────────────── Session / download ───────────────────────── */

let session = { token: '', expiresAt: 0 };

function jwtExpiresAt(token) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return 0;
    try {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        return payload?.exp ? payload.exp * 1000 : 0;
    } catch {
        return 0;
    }
}

async function createSession() {
    const capToken = await solveCap();
    const res = await withRetry(() => axios.post(`${EMBED_ORIGIN}/api/verify`, { capToken }, {
        headers: { ...EMBED_HEADERS, 'Content-Type': 'application/json' },
        timeout: 20000,
        validateStatus: () => true
    }), 2, 700);
    if (res.status !== 200 || !res.data?.token) {
        throw new Error(res.data?.error || `Verifikasi sesi gagal (HTTP ${res.status})`);
    }
    return res.data.token;
}

async function getSession(force = false) {
    if (!force && session.token && session.expiresAt - 30000 > Date.now()) return session.token;
    const token = await createSession();
    const expiresAt = jwtExpiresAt(token) || Date.now() + 4 * 60 * 1000;
    session = { token, expiresAt };
    return token;
}

function sessionError(message, status) {
    const err = new Error(message);
    err.status = status;
    return err;
}

async function touchSession(token, videoId) {
    await axios.post(`${EMBED_ORIGIN}/api/session/touch`, { videoId }, {
        headers: { ...EMBED_HEADERS, 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        timeout: 15000,
        validateStatus: () => true
    }).catch(() => null);
}

async function requestDownload(token, videoId, options = {}) {
    const format = options.format || 'mp3';
    const quality = String(options.quality || '128');
    const onProgress = typeof options.onProgress === 'function' ? options.onProgress : null;

    await touchSession(token, videoId);

    let start;
    for (let attempt = 0; attempt < 3; attempt++) {
        start = await withRetry(() => axios.post(`${EMBED_ORIGIN}/api/v3/download`, { videoId, format, quality }, {
            headers: { ...EMBED_HEADERS, 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            timeout: 30000,
            validateStatus: () => true
        }), 2, 700);
        if (start.status !== 429) break;
        await sleep(4000);
    }

    if (start.status === 401) throw sessionError('Sesi kedaluwarsa', 401);
    if (start.status !== 200 || !start.data?.job) {
        throw sessionError(start.data?.error || `Permintaan konversi gagal (HTTP ${start.status})`, start.status);
    }

    const job = start.data.job;
    const deadline = Date.now() + 5 * 60 * 1000;
    let lastProgress = -1;
    let lastChangeAt = Date.now();

    while (Date.now() < deadline) {
        await sleep(2000);
        let res;
        try {
            res = await axios.get(`${EMBED_ORIGIN}/api/v3/progress?${new URLSearchParams({ job })}`, {
                headers: EMBED_HEADERS,
                timeout: 20000,
                validateStatus: () => true
            });
        } catch {
            continue;
        }
        if (res.status === 429 || !res.data) continue;
        if (res.status !== 200) {
            throw sessionError(res.data?.error || `Progress gagal (HTTP ${res.status})`, res.status);
        }
        if (res.data.error && !res.data.done) {
            throw new Error(res.data.error);
        }
        const progress = Number(res.data.progress);
        if (Number.isFinite(progress) && progress > lastProgress) {
            lastProgress = progress;
            lastChangeAt = Date.now();
            if (onProgress) onProgress(progress);
        }
        if (res.data.done) {
            if (res.data.url) return res.data.url;
            throw new Error(res.data.error || 'Konversi gagal, coba lagi.');
        }
        if (lastProgress > 0 && Date.now() - lastChangeAt > 120000) {
            throw new Error('Konversi mandek, coba lagi.');
        }
    }

    throw new Error('Konversi timeout');
}

async function resolve(input, options = {}) {
    const videoId = extractVideoId(input);
    if (!videoId) throw new Error('Link/ID YouTube tidak dikenali');
    const quality = bitrateToQuality(options.quality || options.bitrate || '128');

    for (let attempt = 0; attempt < 2; attempt++) {
        const token = await getSession(attempt > 0 || options.forceSession === true);
        try {
            const url = await requestDownload(token, videoId, { ...options, quality });
            return { videoId, url, format: 'mp3', quality };
        } catch (err) {
            const refresh = err.status === 401 || /session not ready|session expired|kedaluwarsa/i.test(err.message || '');
            if (refresh && attempt === 0) {
                session = { token: '', expiresAt: 0 };
                await sleep(1200);
                continue;
            }
            throw err;
        }
    }
    throw new Error('Gagal membuat sesi unduhan');
}

function filenameFromDisposition(value) {
    const header = String(value || '');
    const star = header.match(/filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i);
    if (star) {
        try { return decodeURIComponent(star[1].trim().replace(/^["']|["']$/g, '')); } catch {}
    }
    const plain = header.match(/filename\s*=\s*("([^"]+)"|([^;]+))/i);
    if (plain) return (plain[2] || plain[3] || '').trim();
    return '';
}

async function download(input, options = {}) {
    let resolved = await resolve(input, options);
    for (let attempt = 0; attempt < 2; attempt++) {
        let res;
        try {
            res = await withRetry(() => axios.get(resolved.url, {
                responseType: 'arraybuffer',
                timeout: 120000,
                maxContentLength: 100 * 1024 * 1024,
                validateStatus: () => true,
                headers: { 'User-Agent': DEFAULT_UA }
            }), 2, 800);
        } catch (err) {
            if (attempt === 0 && isRetryable(err)) {
                resolved = await resolve(input, { ...options, forceSession: true });
                continue;
            }
            throw err;
        }
        if (res.status === 403 || res.status === 404 || res.status === 410 || res.status >= 500) {
            if (attempt === 0) {
                resolved = await resolve(input, { ...options, forceSession: true });
                continue;
            }
            throw new Error(`Unduhan gagal: HTTP ${res.status}`);
        }
        if (res.status !== 200) throw new Error(`Unduhan gagal: HTTP ${res.status}`);
        const buffer = Buffer.from(res.data);
        if (!buffer.length) throw new Error('Berkas audio kosong');
        const filename = filenameFromDisposition(res.headers['content-disposition']) || `${resolved.videoId}.mp3`;
        return { ...resolved, buffer, filename };
    }
    throw new Error('Gagal mengunduh audio');
}

async function getMeta(input) {
    const videoId = extractVideoId(input) || String(input || '').trim();
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const fallback = {
        videoId,
        title: 'YouTube Video',
        channel: '',
        durationSec: 0,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
    };
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return fallback;

    try {
        const yts = require('yt-search');
        const video = await yts({ videoId });
        if (video && video.title) {
            return {
                videoId,
                title: video.title,
                channel: video.author?.name || '',
                durationSec: video.seconds || 0,
                thumbnail: video.thumbnail || fallback.thumbnail
            };
        }
    } catch {}

    try {
        const res = await axios.get('https://www.youtube.com/oembed', {
            params: { url, format: 'json' },
            headers: { 'User-Agent': DEFAULT_UA },
            timeout: 10000,
            validateStatus: () => true
        });
        if (res.status === 200 && res.data?.title) {
            return {
                videoId,
                title: res.data.title,
                channel: res.data.author_name || '',
                durationSec: 0,
                thumbnail: res.data.thumbnail_url || fallback.thumbnail
            };
        }
    } catch {}

    return fallback;
}

module.exports = {
    EMBED_ORIGIN,
    CAP_ENDPOINT,
    DEFAULT_UA,
    extractVideoId,
    bitrateToQuality,
    resolve,
    download,
    getMeta,
    solveCap,
    getSession,
    _internals: {
        fnv1aLike,
        xorshift32,
        derive,
        solveOne,
        solveChallenge,
        computeInstrumentation,
        filenameFromDisposition,
        isRetryable,
        withRetry
    }
};
