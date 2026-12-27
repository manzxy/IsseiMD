const BASE = 'https://ytmp4.si';
const HEADERS = {
    'Content-Type': 'application/json',
    Origin: BASE,
    Referer: BASE + '/',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36'
};

function extractVideoId(input) {
    const str = String(input || '').trim();
    if (!str) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const m = str.match(/(?:youtu\.be\/|(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|v\/|live\/))([a-zA-Z0-9_-]{11})/i);
    return m ? m[1] : null;
}

function fmtSize(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryable(err) {
    const status = err?.status;
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return true;
    if (['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EPIPE'].includes(err?.cause?.code || err?.code)) return true;
    return Number.isInteger(status) && status >= 500;
}

async function requestWithRetry(makeRequest, attempts = 3, baseDelay = 700) {
    let last;
    for (let i = 0; i < attempts; i++) {
        try {
            const res = await makeRequest();
            if (res.status >= 500 && i < attempts - 1) {
                last = new Error(`HTTP ${res.status}`);
                last.status = res.status;
                await sleep(baseDelay * (i + 1));
                continue;
            }
            return res;
        } catch (err) {
            last = err;
            if (i === attempts - 1 || !isRetryable(err)) throw err;
            await sleep(baseDelay * (i + 1));
        }
    }
    throw last;
}

async function parse(url) {
    const res = await requestWithRetry(() => fetch(`${BASE}/api/parse`, {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({ url }),
        signal: AbortSignal.timeout(25000)
    }));
    if (!res.ok) {
        if (res.status >= 500) throw new Error('Server ytmp4.si sedang sibuk atau video tidak tersedia. Coba lagi.');
        throw new Error(`Gagal membaca data video (HTTP ${res.status})`);
    }
    const data = await res.json();
    if (!Array.isArray(data.formats) || !data.formats.length) {
        throw new Error(data.message || 'Tidak ada format video yang tersedia.');
    }
    return data;
}

function pickFormat(formats, quality) {
    const label = `${String(quality || '720').replace(/[pP]/g, '')}P`;
    return formats.find((f) => f.format === 'MP4' && f.label === label)
        || formats.find((f) => f.format === 'MP4' && f.label === '720P')
        || formats.find((f) => f.format === 'MP4' && f.label === '360P')
        || formats.find((f) => f.format === 'MP4');
}

function pickAudio(formats, bitrate) {
    const n = parseInt(String(bitrate || '128').replace(/[^0-9]/g, ''), 10) || 128;
    const label = n >= 192 ? '256KBPS' : n >= 96 ? '128KBPS' : '48KBPS';
    return formats.find((f) => f.format === 'MP3' && f.label === label)
        || formats.find((f) => f.format === 'MP3' && f.label === '128KBPS')
        || formats.find((f) => f.format === 'MP3');
}

async function resolveFormat(info, format) {
    const res = await requestWithRetry(() => fetch(`${BASE}/api/download`, {
        method: 'POST',
        headers: HEADERS,
        body: JSON.stringify({ resourceContent: format.resource_content, format: String(format.format || 'mp4').toLowerCase() }),
        signal: AbortSignal.timeout(30000)
    }));
    const text = await res.text();
    if (!res.ok) throw new Error(`Gagal memproses video (HTTP ${res.status}): ${text.slice(0, 160)}`);

    let selesai = null;
    for (const baris of text.split('\n')) {
        if (!baris.trim()) continue;
        let item;
        try { item = JSON.parse(baris); } catch { continue; }
        if (item.error) throw new Error(String(item.error.message || item.error));
        if (item.downloadUrl) selesai = item;
    }
    if (!selesai?.downloadUrl) throw new Error('Server tidak mengembalikan link download.');

    return {
        url: new URL(selesai.downloadUrl, BASE).href,
        title: info.title || 'YouTube Video',
        author: info.author || '-',
        thumbnail: info.thumbnail || '',
        durationText: info.durationText || '',
        quality: format.label,
        filesize: selesai.filesize || format.filesize || 0,
        filename: selesai.filename || ''
    };
}

async function resolve(url, quality) {
    const info = await parse(url);
    const format = pickFormat(info.formats, quality);
    if (!format) throw new Error('Format MP4 tidak ditemukan untuk video ini.');
    return resolveFormat(info, format);
}

async function resolveAudio(url, bitrate) {
    const info = await parse(url);
    const format = pickAudio(info.formats, bitrate);
    if (!format) throw new Error('Format MP3 tidak ditemukan untuk video ini.');
    return resolveFormat(info, format);
}

async function fetchVideo(downloadUrl, maxBytes = 200 * 1024 * 1024) {
    const res = await requestWithRetry(() => fetch(downloadUrl, {
        headers: { Referer: BASE + '/', 'User-Agent': HEADERS['User-Agent'] },
        signal: AbortSignal.timeout(180000)
    }));
    if (!res.ok) {
        const err = new Error(`Gagal mengunduh file (HTTP ${res.status})`);
        err.status = res.status;
        throw err;
    }
    const panjang = Number(res.headers.get('content-length') || 0);
    if (panjang > maxBytes) throw new Error(`File terlalu besar (${fmtSize(panjang)}). Maksimal ${fmtSize(maxBytes)}.`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > maxBytes) throw new Error(`File terlalu besar (${fmtSize(buffer.length)}).`);
    return { buffer, contentType: res.headers.get('content-type') || '' };
}

async function downloadWithRetry(resolver) {
    let info = await resolver();
    for (let attempt = 0; ; attempt++) {
        try {
            const file = await fetchVideo(info.url);
            return { ...info, ...file };
        } catch (err) {
            const expired = [403, 404, 410].includes(err.status);
            if (attempt === 0 && expired) {
                info = await resolver();
                continue;
            }
            throw err;
        }
    }
}

async function download(url, quality) {
    return downloadWithRetry(() => resolve(url, quality));
}

/** Unduh audio MP3 (256/128/48 kbps sesuai bitrate yang diminta). */
async function downloadAudio(url, bitrate) {
    return downloadWithRetry(() => resolveAudio(url, bitrate));
}

module.exports = {
    extractVideoId, fmtSize, parse,
    pickFormat, pickAudio, resolve, resolveAudio, resolveFormat,
    fetchVideo, download, downloadAudio, BASE
};
