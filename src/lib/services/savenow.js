/**
 * Scraper YouTube lewat https://y2down.cc/ (backend p.savenow.to).
 * Alur: challenge proof-of-work -> token -> mulai unduhan -> poll progress -> ambil berkas.
 */
const crypto = require('crypto');
const downloadFile = require('./downloadFile');

const HOST = 'https://p.savenow.to';
const SITE = 'https://y2down.cc';
const APIKEY = 'dfcb6d76f2f6a9894gjkege8a4ab232222';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const REQUEST_TIMEOUT = 20000;
const PROGRESS_TIMEOUT = 3 * 60 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryable(err) {
    const status = err?.status;
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return true;
    if (['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EPIPE'].includes(err?.cause?.code || err?.code)) return true;
    return Number.isInteger(status) && status >= 500;
}

async function withRetry(fn, attempts = 3, baseDelay = 700) {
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

function httpError(message, status) {
    const err = new Error(message);
    err.status = status;
    return err;
}

function solvePow(salt, difficulty, budgetMs = 20000) {
    const prefix = '0'.repeat(Number(difficulty) || 0);
    const started = Date.now();
    let nonce = 0;
    while (Date.now() - started < budgetMs) {
        const hex = crypto.createHash('sha256').update(`${salt}:${nonce}`).digest('hex');
        if (hex.startsWith(prefix)) return nonce;
        nonce++;
    }
    return null;
}

let session = { token: '', expiresAt: 0 };

async function mintToken() {
    const challengeRes = await fetch(`${HOST}/api/pow/challenge`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT)
    });
    if (!challengeRes.ok) throw httpError(`Gagal mengambil challenge (HTTP ${challengeRes.status})`, challengeRes.status);
    const challenge = await challengeRes.json();
    if (!challenge?.salt) throw new Error('Challenge proof-of-work tidak valid.');

    const nonce = solvePow(challenge.salt, challenge.difficulty);
    if (nonce === null) throw new Error('Gagal menyelesaikan proof-of-work.');

    const verifyRes = await fetch(`${HOST}/api/pow/verify`, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
            salt: challenge.salt,
            difficulty: challenge.difficulty,
            expires_at: challenge.expires_at,
            signature: challenge.signature,
            nonce
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT)
    });
    const verified = await verifyRes.json().catch(() => null);
    if (!verifyRes.ok || !verified?.token) throw httpError(verified?.message || `Verifikasi gagal (HTTP ${verifyRes.status})`, verifyRes.status);

    session = {
        token: verified.token,
        expiresAt: (Number(verified.expires_at) || 0) * 1000
    };
    return session.token;
}

async function getToken(force = false) {
    if (!force && session.token && session.expiresAt - 30000 > Date.now()) return session.token;
    return withRetry(() => mintToken(), 3, 800);
}

function apiHeaders(token) {
    return {
        Authorization: `Bearer ${token}`,
        'User-Agent': UA,
        Origin: SITE,
        Referer: `${SITE}/`
    };
}

async function startDownload(token, url, quality) {
    const query = new URLSearchParams({ format: String(quality || '720'), url, apikey: APIKEY });
    const res = await fetch(`${HOST}/api/v2/download?${query}`, {
        headers: apiHeaders(token),
        cache: 'no-store',
        signal: AbortSignal.timeout(30000)
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success || !data.progress_url) {
        throw httpError(data?.message || `Server menolak unduhan (HTTP ${res.status})`, res.status);
    }
    return data;
}

async function waitForFile(token, progressUrl, timeoutMs = PROGRESS_TIMEOUT) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        await sleep(2000);
        let res;
        try {
            res = await fetch(progressUrl, {
                headers: apiHeaders(token),
                cache: 'no-store',
                signal: AbortSignal.timeout(REQUEST_TIMEOUT)
            });
        } catch {
            continue;
        }
        if (res.status === 429) continue;
        const data = await res.json().catch(() => null);
        if (!data) continue;
        if (data.download_url) return data;
        if (data.error) throw new Error(data.message || String(data.error));
    }
    throw new Error('Konversi timeout, coba lagi.');
}

async function fetchFile(downloadUrl, maxBytes = 200 * 1024 * 1024) {
    const res = await fetch(downloadUrl, {
        headers: { 'User-Agent': UA, Referer: `${SITE}/` },
        signal: AbortSignal.timeout(180000)
    });
    if (!res.ok) throw httpError(`Gagal mengunduh berkas (HTTP ${res.status})`, res.status);
    const length = Number(res.headers.get('content-length') || 0);
    if (length > maxBytes) throw new Error('Berkas terlalu besar.');
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) throw new Error('Berkas kosong.');
    if (buffer.length > maxBytes) throw new Error('Berkas terlalu besar.');
    return { buffer, contentType: res.headers.get('content-type') || '' };
}

async function download(url, options = {}) {
    const quality = String(options.quality || '720');
    const maxBytes = options.maxBytes || 200 * 1024 * 1024;

    const attempt = async () => {
        const token = await getToken();
        const started = await startDownload(token, url, quality);
        const ready = await waitForFile(token, started.progress_url, options.progressTimeoutMs);
        const file = options.destination
            ? await downloadFile(ready.download_url, options.destination, maxBytes, { 'User-Agent': UA, Referer: `${SITE}/` })
            : await fetchFile(ready.download_url, maxBytes);
        return {
            ...file,
            title: ready.info?.title || started.title || 'YouTube Video',
            thumbnail: ready.thumbnail_url || started.thumbnail_url || started.info?.image || '',
            quality: ready.full_format || started.full_format || quality,
            filesize: file.filesize || Number(ready.filesize) || file.buffer.length,
            source: 'y2down.cc'
        };
    };

    try {
        return await attempt();
    } catch (err) {
        if (err.status !== 401 && err.status !== 403) throw err;
        session = { token: '', expiresAt: 0 };
        return attempt();
    }
}

module.exports = { download, solvePow, getToken, HOST, SITE };
