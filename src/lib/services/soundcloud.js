/**
 * SoundCloud downloader.
 *
 * Sumber utama : https://www.soundcloud-downloader.net
 *   - POST /api/resolve  { url, format, quality } -> metadata + job_id/downloadUrl
 *   - GET  /api/status/<job>/ (bila pekerjaan masih diproses)
 *   - GET  /api/file/<job>   -> berkas audio
 * Sumber fallback: yt-dlp (bila terpasang) dan SoundCloud public API untuk pencarian.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { createStore } = require('./replySelection');

const SITE = 'https://www.soundcloud-downloader.net';
const RESOLVE_URL = `${SITE}/api/resolve`;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MAX_BYTES = 150 * 1024 * 1024;
const DEFAULT_QUALITY = '320kbps';
const SITE_TIMEOUT = 25000;
const FILE_TIMEOUT = 180000;
const searchStore = createStore({ ttlMs: 10 * 60 * 1000, maxChat: 40, maxMessage: 120 });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizeQuality(value) {
    const raw = String(value || '').toLowerCase();
    if (raw.includes('128')) return '128kbps';
    if (raw.includes('320')) return '320kbps';
    return DEFAULT_QUALITY;
}

function extractSoundCloudUrl(input) {
    const raw = String(input || '').trim();
    if (!raw) return null;
    const match = raw.match(/https?:\/\/[^\s<>"']+/i);
    let candidate = (match ? match[0] : raw).replace(/[),.;!?]+$/, '');
    if (/^(?:www\.|m\.|on\.)?soundcloud\.com\//i.test(candidate)) candidate = `https://${candidate}`;
    try {
        const u = new URL(candidate);
        const host = u.hostname.toLowerCase();
        if (!['soundcloud.com', 'm.soundcloud.com', 'on.soundcloud.com'].includes(host)) return null;
        u.protocol = 'https:';
        if (host === 'soundcloud.com' || host === 'm.soundcloud.com') {
            u.hostname = 'soundcloud.com';
            u.search = '';
            u.hash = '';
        }
        return u.toString();
    } catch {
        return null;
    }
}

async function fetchWithRetry(url, init = {}, attempts = 3, timeoutMs = SITE_TIMEOUT) {
    let last;
    for (let i = 0; i < attempts; i++) {
        try {
            const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
            if ((res.status === 429 || res.status >= 500) && i < attempts - 1) {
                last = new Error(`HTTP ${res.status}`);
                last.status = res.status;
                await sleep(700 * (i + 1));
                continue;
            }
            return res;
        } catch (err) {
            last = err;
            if (i < attempts - 1) await sleep(700 * (i + 1));
        }
    }
    throw last;
}

const siteHeaders = (extra = {}) => ({
    'User-Agent': UA,
    Accept: 'application/json, text/plain, */*',
    Origin: SITE,
    Referer: `${SITE}/`,
    ...extra
});

async function waitSiteJob(jobId) {
    for (let i = 0; i < 40; i++) {
        await sleep(1500);
        try {
            const res = await fetchWithRetry(`${SITE}/api/status/${encodeURIComponent(jobId)}/`, {
                headers: siteHeaders()
            }, 2, 15000);
            if (!res.ok) continue;
            const data = await res.json().catch(() => null);
            if (!data) continue;
            if (String(data.status || '').toLowerCase() === 'error') {
                throw new Error(data.error || data.message || 'Konversi SoundCloud gagal.');
            }
            if (data.downloadUrl) return data.downloadUrl;
            if (data.status === 'ready' || data.status === 'done') return `/api/file/${jobId}`;
        } catch (err) {
            if (/gagal/i.test(String(err?.message || ''))) throw err;
        }
    }
    return `/api/file/${jobId}`;
}

async function resolveSiteTrack(url, { quality = DEFAULT_QUALITY } = {}) {
    const q = normalizeQuality(quality);
    const res = await fetchWithRetry(RESOLVE_URL, {
        method: 'POST',
        headers: siteHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ url, format: 'MP3', quality: q })
    }, 3, SITE_TIMEOUT);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || String(data.status || '').toLowerCase().startsWith('error')) {
        throw new Error(String(data?.message || `Situs downloader membalas HTTP ${res.status}`).slice(0, 180));
    }
    if (data.is_playlist) {
        throw new Error('Link playlist/album belum didukung. Kirim link satu track SoundCloud ya.');
    }
    const track = data.track || {};
    const jobId = data.job_id || '';
    let downloadUrl = data.downloadUrl || '';
    if (!downloadUrl && jobId) downloadUrl = await waitSiteJob(jobId);
    if (!downloadUrl) throw new Error('Situs downloader tidak mengembalikan tautan berkas.');
    return {
        title: track.title || 'SoundCloud Track',
        artist: track.artist || 'SoundCloud',
        durationSec: Number(track.durationSec) || 0,
        thumbnail: track.artworkUrl || '',
        formats: Array.isArray(track.formats) ? track.formats : [],
        jobId,
        downloadUrl: new URL(downloadUrl, SITE).toString(),
        source: 'soundcloud-downloader.net',
        quality: q,
        url
    };
}

async function downloadParallel(url, headers, total, { maxBytes = MAX_BYTES, chunkSize = 1024 * 1024, concurrency = 4, timeoutMs = 45000 } = {}) {
    if (total > maxBytes) throw new Error(`Berkas terlalu besar (${(total / 1048576).toFixed(1)} MB).`);
    const ranges = [];
    for (let start = 0; start < total; start += chunkSize) {
        ranges.push({ start, end: Math.min(total - 1, start + chunkSize - 1) });
    }
    const buffers = new Array(ranges.length);
    let cursor = 0;
    let failed = null;
    const worker = async () => {
        while (!failed) {
            const index = cursor++;
            if (index >= ranges.length) return;
            const { start, end } = ranges[index];
            let lastErr = null;
            for (let attempt = 0; attempt < 3; attempt++) {
                try {
                    const res = await fetch(url, {
                        headers: { ...headers, Range: `bytes=${start}-${end}` },
                        signal: AbortSignal.timeout(timeoutMs)
                    });
                    if (res.status !== 206) throw new Error(`HTTP ${res.status}`);
                    const buf = Buffer.from(await res.arrayBuffer());
                    if (buf.length !== end - start + 1) throw new Error('Chunk tidak lengkap');
                    buffers[index] = buf;
                    lastErr = null;
                    break;
                } catch (err) {
                    lastErr = err;
                    await sleep(300 * (attempt + 1));
                }
            }
            if (lastErr) {
                failed = lastErr;
                return;
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, ranges.length) }, () => worker()));
    if (failed) throw failed;
    return Buffer.concat(buffers);
}

async function fetchBuffer(url, { headers = {}, maxBytes = MAX_BYTES } = {}) {
    let head = null;
    try {
        head = await fetch(url, { method: 'HEAD', headers, signal: AbortSignal.timeout(15000) });
    } catch {}
    const length = Number(head?.headers?.get('content-length') || 0);
    const acceptRanges = String(head?.headers?.get('accept-ranges') || '').toLowerCase();
    if (head?.ok && length > 512 * 1024 && length <= maxBytes && acceptRanges.includes('bytes')) {
        try {
            const buffer = await downloadParallel(url, headers, length, { maxBytes });
            if (buffer.length === length) {
                return { buffer, contentType: head.headers.get('content-type') || '' };
            }
        } catch {
            /* fallback ke unduhan biasa */
        }
    }
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(FILE_TIMEOUT) });
    if (!res.ok) throw new Error(`Gagal mengunduh berkas (HTTP ${res.status})`);
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new Error(`Berkas terlalu besar (${(declared / 1048576).toFixed(1)} MB).`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) throw new Error('Berkas audio kosong.');
    if (buffer.length > maxBytes) throw new Error(`Berkas terlalu besar (${(buffer.length / 1048576).toFixed(1)} MB).`);
    return { buffer, contentType: res.headers.get('content-type') || '' };
}

function runProcess(cmd, args, { timeoutMs = 180000 } = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => {
            try { child.kill('SIGKILL'); } catch {}
            reject(new Error(`${cmd} timeout`));
        }, timeoutMs);
        child.stdout.on('data', (d) => { stdout += d; if (stdout.length > 20000) stdout = stdout.slice(-10000); });
        child.stderr.on('data', (d) => { stderr += d; if (stderr.length > 12000) stderr = stderr.slice(-6000); });
        child.on('error', (err) => { clearTimeout(timer); reject(err); });
        child.on('close', (code) => {
            clearTimeout(timer);
            if (code === 0) resolve({ stdout, stderr });
            else reject(new Error(stderr.trim().split('\n').slice(-3).join(' | ') || `${cmd} exit ${code}`));
        });
    });
}

async function downloadWithYtDlp(url, { maxBytes = MAX_BYTES } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-ytdlp-'));
    try {
        const bin = process.env.YTDLP_PATH || 'yt-dlp';
        const outTpl = path.join(dir, 'audio.%(ext)s');
        await runProcess(bin, [
            '--no-playlist', '--no-warnings', '--no-progress', '--restrict-filenames',
            '-f', 'bestaudio/best',
            '--extract-audio', '--audio-format', 'mp3', '--audio-quality', '0',
            '--write-info-json', '-o', outTpl, url
        ], { timeoutMs: 180000 });
        const files = fs.readdirSync(dir);
        const audioName = files.find((name) => /^audio\.(mp3|m4a|aac|opus|ogg|wav|flac|webm)$/i.test(name));
        if (!audioName) throw new Error('Berkas audio tidak ditemukan setelah yt-dlp.');
        const filePath = path.join(dir, audioName);
        const size = fs.statSync(filePath).size;
        if (!size) throw new Error('Berkas audio kosong.');
        if (size > maxBytes) throw new Error(`Berkas terlalu besar (${(size / 1048576).toFixed(1)} MB).`);
        let info = {};
        const infoName = files.find((name) => /^audio\.info\.json$/i.test(name));
        if (infoName) {
            try { info = JSON.parse(fs.readFileSync(path.join(dir, infoName), 'utf8')); } catch {}
        }
        const buffer = fs.readFileSync(filePath);
        return {
            buffer,
            title: info.title || 'SoundCloud Track',
            artist: info.artist || info.creator || info.uploader || 'SoundCloud',
            durationSec: Number(info.duration) || 0,
            thumbnail: info.thumbnail || '',
            filesize: buffer.length,
            source: 'yt-dlp',
            url
        };
    } finally {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
}

let clientIdCache = { value: '', expiresAt: 0 };
let clientIdPromise = null;

async function getClientId() {
    if (clientIdCache.value && clientIdCache.expiresAt > Date.now()) return clientIdCache.value;
    if (clientIdPromise) return clientIdPromise;
    clientIdPromise = (async () => {
        const res = await fetchWithRetry('https://soundcloud.com', { headers: { 'User-Agent': UA } }, 3, 20000);
        if (!res.ok) throw new Error(`SoundCloud membalas HTTP ${res.status}`);
        const html = await res.text();
        const assets = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)]
            .map((m) => m[1])
            .filter((src) => src.includes('sndcdn'));
        for (const src of assets) {
            try {
                const jsRes = await fetchWithRetry(src, { headers: { 'User-Agent': UA } }, 1, 15000);
                if (!jsRes.ok) continue;
                const js = await jsRes.text();
                const match = js.match(/client_id:"([a-zA-Z0-9]{20,})"/) || js.match(/client_id=([a-zA-Z0-9]{20,})/);
                if (match) {
                    clientIdCache = { value: match[1], expiresAt: Date.now() + 30 * 60 * 1000 };
                    return match[1];
                }
            } catch {}
        }
        throw new Error('Client ID publik SoundCloud tidak ditemukan.');
    })();
    try {
        return await clientIdPromise;
    } finally {
        clientIdPromise = null;
    }
}

function scoreSearchResult(item, tokens) {
    const title = String(item?.title || '').toLowerCase();
    const user = String(item?.user?.username || '').toLowerCase();
    const all = `${title} ${user}`;
    let score = 0;
    if (title === tokens.join(' ')) score += 45;
    if (tokens.length && tokens.every((tok) => title.includes(tok))) score += 25;
    if (tokens.length && tokens.every((tok) => all.includes(tok))) score += 18;
    if (tokens.some((tok) => user.includes(tok))) score += 34;
    if (item?.user?.verified) score += 10;
    if (item?.streamable === false) score -= 40;
    return score;
}

async function searchTracks(query, limit = 5) {
    const q = String(query || '').trim();
    if (!q) return [];
    const clientId = await getClientId();
    const count = Math.max(1, Math.min(10, Number(limit) || 5));
    const fetchLimit = Math.min(25, Math.max(10, count * 3));
    const url = `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(q)}&limit=${fetchLimit}&client_id=${encodeURIComponent(clientId)}`;
    const res = await fetchWithRetry(url, { headers: { 'User-Agent': UA } }, 3, 20000);
    if (!res.ok) throw new Error(`Pencarian SoundCloud gagal (HTTP ${res.status})`);
    const data = await res.json().catch(() => null);
    const list = Array.isArray(data?.collection) ? data.collection : [];
    const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
    return list
        .filter((item) => item?.permalink_url)
        .map((item, index) => ({
            index,
            title: item.title || 'SoundCloud Track',
            artist: item.user?.username || 'SoundCloud',
            url: item.permalink_url,
            durationSec: (Number(item.duration) || 0) / 1000,
            thumbnail: item.artwork_url || item.user?.avatar_url || '',
            plays: Number(item.playback_count) || 0,
            likes: Number(item.likes_count) || 0,
            score: scoreSearchResult(item, tokens)
        }))
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, count);
}

function getCachedSearch(chatId, messageId = '') {
    return searchStore.resolve(chatId, messageId);
}

function getSearchByMessage(messageId) {
    return searchStore.getByMessage(messageId);
}

function rememberSearch(chatId, query, results, messageId = '') {
    return searchStore.remember(chatId, query, results, messageId);
}

async function resolveInput(input) {
    const url = extractSoundCloudUrl(input);
    if (url) return { url, searched: false };
    const candidates = await searchTracks(input, 1);
    if (!candidates.length) throw new Error(`Track SoundCloud tidak ditemukan untuk: ${String(input || '').trim()}`);
    return { url: candidates[0].url, searched: true, match: candidates[0] };
}

async function download(input, options = {}) {
    const quality = normalizeQuality(options.quality);
    const maxBytes = Number(options.maxBytes) || MAX_BYTES;
    const resolved = await resolveInput(input);
    const url = resolved.url;
    const errors = [];
    const base = {
        url,
        searched: resolved.searched,
        searchQuery: resolved.searched ? String(input || '').trim() : ''
    };

    try {
        const info = await resolveSiteTrack(url, { quality });
        const file = await fetchBuffer(info.downloadUrl, {
            headers: {
                'User-Agent': UA,
                Referer: `${SITE}/`,
                Accept: 'audio/*,*/*;q=0.8'
            },
            maxBytes
        });
        if (!/^audio\//i.test(String(file.contentType || '')) && !file.buffer.length) {
            throw new Error('Situs tidak mengembalikan berkas audio yang valid.');
        }
        return { ...base, ...info, ...file, filesize: file.buffer.length, url };
    } catch (err) {
        errors.push(`soundcloud-downloader.net: ${err.message || err}`);
    }

    try {
        const file = await downloadWithYtDlp(url, { maxBytes });
        return { ...base, ...file, quality };
    } catch (err) {
        errors.push(`yt-dlp: ${err.message || err}`);
    }

    throw new Error(errors.join(' | ').slice(0, 420));
}

module.exports = {
    SITE,
    RESOLVE_URL,
    MAX_BYTES,
    DEFAULT_QUALITY,
    extractSoundCloudUrl,
    resolveSiteTrack,
    searchTracks,
    getCachedSearch,
    getSearchByMessage,
    rememberSearch,
    resolveInput,
    download,
    downloadWithYtDlp
};
