const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const config = require('../../config');
const A = require('../core/aurora');
const brat = require('./brat');
const yts = require('yt-search');
const savenow = require('./savenow');
const ytmp4si = require('./ytmp4si');
const flvto = require('./flvto');

const LRCLIB_SEARCH = 'https://lrclib.net/api/search';
const DEFAULT_VIDEO_SIZE = 720;
const DEFAULT_FPS = 30;
const MAX_DURATION_SEC = 600;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const MIME_EXT = {
    'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/m4a': 'm4a',
    'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
    'audio/ogg': 'ogg', 'audio/opus': 'ogg', 'audio/webm': 'webm', 'audio/flac': 'flac'
};

function cfg() {
    const c = config.bratVideo || {};
    return {
        maxDurationSec: Math.max(30, Number(c.maxDurationSec) || MAX_DURATION_SEC),
        maxAudioBytes: Math.max(1024 * 1024, Number(c.maxAudioBytes) || MAX_AUDIO_BYTES),
        size: Math.max(256, Math.min(1080, Number(c.size) || DEFAULT_VIDEO_SIZE)),
        fps: Math.max(12, Math.min(30, Number(c.fps) || DEFAULT_FPS))
    };
}

function extractVideoId(input) {
    const str = String(input || '').trim();
    if (!str) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const m = str.match(/(?:youtu\.be\/|(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|v\/|live\/))([a-zA-Z0-9_-]{11})/i);
    return m ? m[1] : null;
}

function extFromMime(mime, fileName = '') {
    const fromName = path.extname(String(fileName || '')).replace(/^\./, '').toLowerCase();
    if (/^(mp3|m4a|aac|wav|ogg|opus|webm|flac)$/.test(fromName)) return fromName === 'opus' ? 'ogg' : fromName;
    const clean = String(mime || '').split(';')[0].trim().toLowerCase();
    return MIME_EXT[clean] || 'mp3';
}

function cleanSongTitle(title) {
    return String(title || '')
        .replace(/[\u200B\u200C\u2060\uFEFF]/g, '')
        .replace(/[\(\[]\s*(?:(?:official|lyric|lyrics|lirik|music|video|audio|mv|visualizer|commentary|live|hd|4k|remaster(?:ed)?|ft\.?|feat\.?|featuring|version|edit|radio|extended)[^\)\]]*)[\)\]]/gi, ' ')
        .replace(/\s+(?:ft\.?|feat\.?|featuring)\s+.+$/gi, ' ')
        .replace(/\s*[-–—]\s*(?:official\s+)?(?:music\s*video|lyric(?:s)?(?:\s*&\s*commentary)?(?:\s*video)?|lirik|audio|mv|visualizer|video).*$/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function songTitleOnly(title, artist = '') {
    let t = cleanSongTitle(title) || String(title || '').trim();
    if (!t) return '';
    if (artist) {
        const esc = String(artist).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        t = t.replace(new RegExp(`^${esc}\\s*[-–—:]\\s*`, 'i'), '').trim();
    }
    if (/\s[-–—]\s/.test(t)) t = t.replace(/^.*?\s[-–—]\s/, '').trim();
    return t;
}

function artistFromTitle(title, fallback = '') {
    const t = cleanSongTitle(title) || String(title || '').trim();
    const idx = t.search(/\s[-–—]\s/);
    return idx > 0 ? t.slice(0, idx).trim() : String(fallback || '').trim();
}

function parseLrc(input) {
    const map = new Map();
    for (const rawLine of String(input || '').split(/\r?\n/)) {
        const tags = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
        if (!tags.length) continue;
        const text = rawLine.replace(/\[[^\]]*\]/g, '').trim();
        if (!text) continue;
        for (const tag of tags) {
            const min = Number(tag[1]);
            const sec = Number(tag[2]);
            let frac = tag[3] || '0';
            if (frac.length === 1) frac += '00';
            else if (frac.length === 2) frac += '0';
            const t = min * 60 + sec + Number(frac.slice(0, 3)) / 1000;
            const prev = map.get(t);
            map.set(t, prev ? `${prev}\n${text}` : text);
        }
    }
    return Array.from(map, ([time, text]) => ({ time, text })).sort((a, b) => a.time - b.time);
}

function plainLines(input) {
    const base = String(input || '')
        .split(/\r?\n/)
        .flatMap((line) => line.split(/\s+\|\s+|\s+\/\s+/))
        .map((line) => line.replace(/^\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]\s*/, '').trim())
        .filter((line) => line && !/^\[(ar|ti|al|by|offset|re|ve):/i.test(line));
    if (base.length === 1 && base[0].length > 80) {
        const parts = base[0].split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
        if (parts.length > 1) return parts;
    }
    return base;
}

function clipLyric(text, max = 280) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
}

function parseTimeInput(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return null;
    let m = s.match(/^(\d{1,3}):(\d{2}):(\d{2})(?:[.,](\d{1,3}))?$/);
    if (m) {
        const v = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(`0.${m[4] || 0}`);
        return Number.isFinite(v) ? v : null;
    }
    m = s.match(/^(\d{1,3})[:.](\d{2})(?:[.,](\d{1,3}))?$/);
    if (m) {
        const v = Number(m[1]) * 60 + Number(m[2]) + Number(`0.${m[3] || 0}`);
        return Number.isFinite(v) ? v : null;
    }
    m = s.match(/^(\d+(?:[.,]\d+)?)$/);
    if (m) {
        const v = Number(m[1].replace(',', '.'));
        return Number.isFinite(v) ? v : null;
    }
    return null;
}

function formatClock(sec) {
    const t = Math.max(0, Number(sec) || 0);
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const secs = Math.floor(t % 60);
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return `${m}:${String(secs).padStart(2, '0')}`;
}

function clipSegments(segments, startSec, endSec) {
    const out = [];
    for (const seg of segments) {
        const s = Math.max(seg.start, startSec);
        const e = Math.min(seg.end, endSec);
        if (e - s <= 0.05) continue;
        out.push({ ...seg, start: s - startSec, end: e - startSec });
    }
    return out;
}

function buildSegments({ syncedLyrics = '', plainLyrics = '', lyricsText = '', durationSec, title = '', offsetSec = 0 }) {
    const duration = Math.max(1, Number(durationSec) || 1);
    const shift = Number(offsetSec) || 0;
    const titleLine = clipLyric(songTitleOnly(title), 120).toLowerCase();
    const lrcSource = syncedLyrics || (/\[\d{1,2}:\d{2}/.test(lyricsText) ? lyricsText : '');
    if (lrcSource) {
        const entries = parseLrc(lrcSource)
            .map((e) => ({ ...e, time: e.time + shift }))
            .filter((e) => e.time < duration - 0.05 && e.time >= -0.05)
            .map((e) => ({ ...e, time: Math.max(0, e.time) }));
        if (entries.length) {
            const segs = [];
            if (entries[0].time > 0.35) {
                segs.push({ start: 0, end: Math.min(entries[0].time, duration), text: titleLine || '♪', intro: true });
            }
            for (let i = 0; i < entries.length; i++) {
                const start = Math.max(0, entries[i].time);
                const next = i + 1 < entries.length ? entries[i + 1].time : duration;
                const end = Math.min(duration, Math.max(start + 0.3, next));
                const text = clipLyric(entries[i].text);
                if (!text || end <= start) continue;
                segs.push({ start, end, text });
            }
            if (segs.length) return segs;
        }
    }
    const lines = plainLines(plainLyrics || lyricsText || syncedLyrics);
    if (!lines.length) return [];
    const slot = duration / lines.length;
    return lines.map((line, i) => ({
        start: i * slot,
        end: i === lines.length - 1 ? duration : (i + 1) * slot,
        text: clipLyric(line)
    }));
}

function lrclibScore(item, { cleaned, artist, durationSec }) {
    let score = 0;
    const synCount = item.syncedLyrics ? parseLrc(item.syncedLyrics).length : 0;
    const plainCount = item.plainLyrics ? plainLines(item.plainLyrics).length : 0;
    const count = synCount || plainCount;
    if (item.syncedLyrics) score += 50;
    if (item.plainLyrics) score += 5;
    score += Math.min(25, count * 0.4);
    if (synCount && plainCount && synCount < plainCount * 0.7) score -= 20;

    const candTitle = cleanSongTitle(item.trackName || '').toLowerCase();
    const wantedTitle = String(cleaned || '').toLowerCase();
    if (candTitle && wantedTitle) {
        if (candTitle === wantedTitle) score += 30;
        else if (candTitle.includes(wantedTitle) || wantedTitle.includes(candTitle)) score += 15;
        else score -= 12;
    }

    if (artist) {
        const a = String(artist).toLowerCase();
        const ca = String(item.artistName || '').toLowerCase();
        if (ca && ca.includes(a)) score += 20;
        else if (ca) score -= 8;
    }

    if (durationSec && item.duration) {
        const d = Math.abs(Number(item.duration) - Number(durationSec));
        if (d <= 2) score += 70;
        else if (d <= 5) score += 55;
        else if (d <= 10) score += 35;
        else if (d <= 20) score += 10;
        else score -= Math.min(60, (d - 20) * 1.5);
    }
    return score;
}

async function fetchLyrics(title, artist = '', durationSec = 0) {
    const rawTitle = String(title || '').replace(/\s+/g, ' ').trim();
    if (!rawTitle) return null;
    const cleaned = cleanSongTitle(rawTitle) || rawTitle;
    const titles = [...new Set([cleaned, rawTitle].filter(Boolean))];
    const queries = [];
    const add = (params) => {
        const qs = new URLSearchParams(params).toString();
        if (!queries.some((x) => x.toString() === qs)) queries.push(new URLSearchParams(params));
    };
    for (const t of titles) {
        if (artist) add({ q: `${t} ${artist}` });
        add({ q: t });
    }
    const parts = cleaned.split(/\s+-\s+/);
    if (parts.length >= 2) {
        const songOnly = parts.slice(1).join(' - ');
        const artistGuess = parts[0];
        add({ q: `${songOnly} ${artist || artistGuess}` });
        add({ track_name: songOnly, artist_name: artist || artistGuess });
    }
    if (artist) add({ track_name: cleaned, artist_name: artist });
    const ua = `IsseiMD/${config.version || '8.11.2'} (https://github.com/manzxy/IsseiMD)`;
    for (const params of queries.slice(0, 8)) {
        try {
            const res = await fetch(`${LRCLIB_SEARCH}?${params}`, { headers: { 'User-Agent': ua }, signal: AbortSignal.timeout(15000) });
            if (!res.ok) continue;
            const data = await res.json();
            if (!Array.isArray(data) || !data.length) continue;
            const usable = data.filter((x) => x && !x.instrumental && (x.syncedLyrics || x.plainLyrics));
            if (!usable.length) continue;
            usable.sort((a, b) => lrclibScore(b, { cleaned, artist, durationSec }) - lrclibScore(a, { cleaned, artist, durationSec }));
            const pick = usable[0];
            return {
                id: pick.id, trackName: pick.trackName || cleaned, artistName: pick.artistName || artist || '',
                duration: Number(pick.duration) || 0, syncedLyrics: pick.syncedLyrics || '',
                plainLyrics: pick.plainLyrics || '', source: 'LRCLIB'
            };
        } catch { /* coba query berikutnya */ }
    }
    return null;
}

async function downloadAudioYtDlp(url) {
    const bin = process.env.YTDLP_PATH || 'yt-dlp';
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brat-audio-'));
    try {
        const outTpl = path.join(dir, 'audio.%(ext)s');
        await runProcess(bin, [
            '--no-playlist', '--no-warnings', '--no-progress',
            '-f', 'bestaudio/best',
            '-o', outTpl, url
        ], { timeoutMs: 180000 });
        const files = fs.readdirSync(dir).filter((n) => n.startsWith('audio.'));
        if (!files.length) throw new Error('Berkas audio kosong.');
        const file = path.join(dir, files[0]);
        const buffer = fs.readFileSync(file);
        if (!buffer.length) throw new Error('Berkas audio kosong.');
        return { buffer, ext: path.extname(file).slice(1).toLowerCase() || 'm4a' };
    } finally {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* abaikan */ }
    }
}

async function resolveSong(input) {
    const raw = String(input || '').trim();
    if (!raw) throw new Error('Judul lagu atau link tidak boleh kosong.');
    const id = extractVideoId(raw);
    let video;
    if (id) {
        const url = `https://www.youtube.com/watch?v=${id}`;
        let meta = null;
        try {
            const r = await yts({ videoId: id });
            if (r?.title) meta = { id, url, title: r.title, channel: r.author?.name || '', seconds: Number(r.seconds) || 0, thumbnail: r.thumbnail || '' };
        } catch { /* fallback getMeta */ }
        if (!meta) {
            try {
                const mm = await flvto.getMeta(url);
                meta = { id, url, title: mm?.title || 'YouTube Video', channel: mm?.channel || '', seconds: Number(mm?.durationSec) || 0, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
            } catch { meta = { id, url, title: 'YouTube Video', channel: '', seconds: 0, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` }; }
        }
        video = meta;
    } else {
        const { videos } = await yts(raw);
        if (!Array.isArray(videos) || !videos.length) throw new Error(`Lagu tidak ditemukan: ${raw}`);
        const v = videos[0];
        video = {
            id: v.videoId,
            url: v.url || `https://www.youtube.com/watch?v=${v.videoId}`,
            title: v.title || raw,
            channel: v.author?.name || '',
            seconds: Number(v.seconds) || 0,
            thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`
        };
    }

    const errors = [];
    let audio = null;
    let audioExt = 'mp3';
    let source = '';
    const engines = [
        ['yt-dlp', async () => {
            const a = await downloadAudioYtDlp(video.url);
            return { buffer: a.buffer, ext: a.ext };
        }],
        ['y2down.cc', async () => {
            const a = await savenow.download(video.url, { quality: 'mp3' });
            if (!a?.buffer?.length) throw new Error('Berkas audio kosong.');
            return { buffer: a.buffer, ext: 'mp3' };
        }],
        ['ytmp4.si', async () => {
            const a = await ytmp4si.downloadAudio(video.url, '128k');
            if (!a?.buffer?.length) throw new Error('Berkas audio kosong.');
            return { buffer: a.buffer, ext: 'mp3' };
        }],
        ['flvto.world', async () => {
            const a = await flvto.download(video.url, { quality: flvto.bitrateToQuality('128k') });
            if (!a?.buffer?.length) throw new Error('Berkas audio kosong.');
            return { buffer: a.buffer, ext: 'mp3' };
        }]
    ];
    for (let round = 0; round < 2 && !audio; round++) {
        for (const [name, fn] of engines) {
            try {
                const a = await fn();
                audio = a.buffer;
                audioExt = a.ext || 'mp3';
                source = name;
                break;
            } catch (e) {
                errors.push(`${name}: ${e.message}`);
            }
        }
        if (!audio && round === 0) await new Promise((r) => setTimeout(r, 800));
    }
    if (!audio) throw new Error(`Gagal mengunduh audio: ${[...new Set(errors)].join(' | ')}`);
    let probedSec = 0;
    try { probedSec = await probeAudioBuffer(audio, audioExt); } catch { /* pakai durasi metadata */ }
    return {
        buffer: audio, audioExt, source,
        title: video.title, channel: video.channel, durationSec: probedSec || video.seconds,
        thumbnail: video.thumbnail || '',
        url: video.url, videoId: video.id
    };
}

function runProcess(cmd, args, { cwd, timeoutMs = 300000 } = {}) {
    return new Promise((resolve, reject) => {
        const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
        let stdout = '';
        let stderr = '';
        const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch {} reject(new Error(`${cmd} timeout`)); }, timeoutMs);
        child.stdout.on('data', (d) => { stdout += d; if (stdout.length > 10000) stdout = stdout.slice(-5000); });
        child.stderr.on('data', (d) => { stderr += d; if (stderr.length > 12000) stderr = stderr.slice(-6000); });
        child.on('error', (e) => { clearTimeout(timer); reject(e); });
        child.on('close', (code) => {
            clearTimeout(timer);
            if (code === 0) resolve({ stdout, stderr });
            else reject(new Error(stderr.trim().split('\n').slice(-4).join(' | ') || `${cmd} exit ${code}`));
        });
    });
}

async function probeDuration(file) {
    const { stdout } = await runProcess('ffprobe', [
        '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file
    ], { timeoutMs: 30000 });
    const d = Number(String(stdout).trim());
    if (!Number.isFinite(d) || d <= 0) throw new Error('Durasi audio tidak terbaca.');
    return d;
}

function wordState(layout, elapsed, revealSpan) {
    const words = layout?.words || [];
    const n = words.length;
    if (!n) return { count: 0, latestAlpha: 1 };
    const totalWeight = words.reduce((a, w) => a + w.weight, 0);
    const span = Math.max(0.12, Number(revealSpan) || 0.12);
    let acc = 0;
    let count = 1;
    let latestAt = 0;
    for (let i = 0; i < n; i++) {
        const at = span * (acc / totalWeight);
        if (elapsed >= at) { count = i + 1; latestAt = at; }
        acc += words[i].weight;
    }
    const latestAlpha = count <= 1 ? 1 : Math.max(0.55, Math.min(1, (elapsed - latestAt) / 0.06));
    return { count, latestAlpha };
}

async function renderSmoothVideo({ backgroundPng, layouts, files, duration, fps, size, audioPath, audioStartSec = 0, outPath }) {
    const L = A.loadCanvas();
    if (!L?.loadImage) throw new Error('Modul canvas belum terpasang.');
    const bgImg = await L.loadImage(backgroundPng);
    const { canvas, ctx } = A.makeCanvas(size, size);
    const totalFrames = Math.max(1, Math.round(duration * fps));
    const ffmpeg = spawn('ffmpeg', [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${size}x${size}`, '-r', String(fps), '-i', '-',
        '-ss', String(Math.max(0, Number(audioStartSec) || 0)),
        '-i', audioPath,
        '-map', '0:v:0', '-map', '1:a:0',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-tune', 'stillimage',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
        '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2', '-af', 'aresample=async=1:first_pts=0',
        '-t', duration.toFixed(3), '-movflags', '+faststart',
        outPath
    ], { stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    ffmpeg.stderr.on('data', (d) => { stderr += d; if (stderr.length > 12000) stderr = stderr.slice(-6000); });
    ffmpeg.stdin.on('error', () => {});
    const done = new Promise((resolve, reject) => {
        const timer = setTimeout(() => { try { ffmpeg.kill('SIGKILL'); } catch {} reject(new Error('ffmpeg timeout')); }, 300000);
        ffmpeg.on('error', (e) => { clearTimeout(timer); reject(e); });
        ffmpeg.on('close', (code) => {
            clearTimeout(timer);
            if (code === 0) resolve();
            else reject(new Error(stderr.trim().split('\n').slice(-4).join(' | ') || `ffmpeg keluar ${code}`));
        });
    });
    done.catch(() => {});
    try {
        const maxReveal = 6;
        let curIdx = 0;
        for (let f = 0; f < totalFrames && ffmpeg.exitCode === null; f++) {
            const t = f / fps;
            while (curIdx + 1 < files.length && files[curIdx + 1].start <= t) curIdx++;
            const cur = files[curIdx];
            const layout = layouts.get(cur.text);
            ctx.globalAlpha = 1;
            ctx.drawImage(bgImg, 0, 0, size, size);
            const available = Math.max(0.12, (cur.end - cur.start) - 0.04);
            const revealSpan = Math.min(available, maxReveal);
            const state = cur.intro
                ? { count: layout.words.length, latestAlpha: 1 }
                : wordState(layout, Math.max(0, t - cur.start), revealSpan);
            const enter = Math.max(0, Math.min(1, (t - cur.start) / 0.10));
            ctx.save();
            if (enter < 1) {
                const sc = 0.985 + 0.015 * enter;
                ctx.translate(size / 2, size / 2 + (1 - enter) * 6);
                ctx.scale(sc, sc);
                ctx.translate(-size / 2, -size / 2);
            }
            brat.paintWordLayout(ctx, layout, state.count, { alpha: 1, latestAlpha: state.latestAlpha });
            ctx.restore();
            if (!ffmpeg.stdin.write(Buffer.from(canvas.data()))) {
                await Promise.race([new Promise((r) => ffmpeg.stdin.once('drain', r)), done]);
            }
            if ((f & 15) === 0) await new Promise((r) => setImmediate(r));
        }
        ffmpeg.stdin.end();
        await done;
    } finally {
        try { ffmpeg.kill(); } catch { /* abaikan */ }
    }
}

async function probeAudioBuffer(buffer, ext = 'mp3') {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brat-probe-'));
    try {
        const file = path.join(tmp, `audio.${String(ext || 'mp3').replace(/[^a-z0-9]/gi, '') || 'mp3'}`);
        fs.writeFileSync(file, buffer);
        return await probeDuration(file);
    } finally {
        try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* abaikan */ }
    }
}

async function makeVideoInline({ audioBuffer, audioExt = 'mp3', lyricsText = '', syncedLyrics = '', plainLyrics = '', title = '', bg = brat.DEFAULT_BG, ink = null, offsetSec = 0, startSec = 0, endSec = null, onProgress = null } = {}) {
    if (!audioBuffer?.length) throw new Error('Audio kosong.');
    const c = cfg();
    if (audioBuffer.length > c.maxAudioBytes) throw new Error(`Ukuran audio terlalu besar (maks ${Math.round(c.maxAudioBytes / 1024 / 1024)} MB).`);
    const background = brat.parseColor(bg);
    if (!background) { const e = new Error(`Warna latar tidak valid: ${bg}`); e.code = 'INVALID_COLOR'; throw e; }
    const foreground = ink ? brat.parseColor(ink) : brat.contrastInk(background);
    if (!foreground) { const e = new Error(`Warna teks tidak valid: ${ink}`); e.code = 'INVALID_COLOR'; throw e; }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bratvideo-'));
    try {
        const ext = String(audioExt || 'mp3').replace(/[^a-z0-9]/gi, '') || 'mp3';
        const audioPath = path.join(tmp, `audio.${ext}`);
        fs.writeFileSync(audioPath, audioBuffer);
        const probed = await probeDuration(audioPath);
        let clipStart = Math.max(0, Number(startSec) || 0);
        if (clipStart > probed - 0.1) throw new Error(`Waktu mulai melebihi durasi lagu (${formatClock(probed)}).`);
        let clipEnd = endSec === null || endSec === undefined || endSec === '' ? probed : Math.max(0, Number(endSec));
        if (!Number.isFinite(clipEnd) || clipEnd <= clipStart) throw new Error('Waktu selesai harus lebih besar dari waktu mulai.');
        clipEnd = Math.min(clipEnd, probed);
        const duration = Math.min(clipEnd - clipStart, c.maxDurationSec);
        if (duration < 0.2) throw new Error('Durasi potongan terlalu pendek (minimal 0,2 detik).');
        const timedLyrics = Boolean(syncedLyrics) || /\[\d{1,2}:\d{2}/.test(lyricsText);
        let segments;
        if (timedLyrics && (clipStart > 0.001 || duration < probed - 0.001)) {
            const full = buildSegments({ syncedLyrics, plainLyrics, lyricsText, durationSec: probed, title, offsetSec });
            segments = clipSegments(full, clipStart, clipStart + duration);
            if (!segments.length) {
                segments = [{ start: 0, end: duration, text: songTitleOnly(title) || '♪', intro: true }];
            }
        } else {
            segments = buildSegments({ syncedLyrics, plainLyrics, lyricsText, durationSec: duration, title, offsetSec });
        }
        if (!segments.length) throw new Error('Lirik kosong atau tidak valid.');

        const backgroundPng = brat.renderBackgroundPng({ size: c.size, bg: background }).png;
        const layouts = new Map();
        const files = [];
        for (let i = 0; i < segments.length; i++) {
            const seg = segments[i];
            if (!layouts.has(seg.text)) layouts.set(seg.text, brat.buildWordLayout(seg.text, { size: c.size, ink: foreground }));
            files.push({ ...seg });
            if (typeof onProgress === 'function') {
                try { await onProgress(i + 1, segments.length); } catch { /* abaikan */ }
            }
        }
        const outPath = path.join(tmp, 'bratvideo.mp4');
        await renderSmoothVideo({ backgroundPng, layouts, files, duration, fps: c.fps, size: c.size, audioPath, audioStartSec: clipStart, outPath });
        const buffer = fs.readFileSync(outPath);
        if (!buffer.length) throw new Error('Hasil video kosong.');
        return {
            buffer, durationSec: duration, probedSec: probed, trimmed: probed > duration + 0.05,
            clipStart, clipEnd: clipStart + duration, clipped: clipStart > 0.001 || duration < probed - 0.05,
            segments: files.map(({ start, end, text }) => ({ start, end, text })),
            title, bg: background, ink: foreground, fps: c.fps, size: c.size
        };
    } finally {
        try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* abaikan */ }
    }
}

async function makeVideo(args = {}) {
    return require('./mediaRenderWorker').runMediaRender('bratVideo', args);
}

module.exports = {
    LRCLIB_SEARCH, DEFAULT_VIDEO_SIZE, DEFAULT_FPS, MAX_DURATION_SEC, MAX_AUDIO_BYTES,
    cfg, extractVideoId, extFromMime, cleanSongTitle, songTitleOnly, artistFromTitle, parseTimeInput, formatClock, clipSegments, parseLrc, plainLines, clipLyric,
    buildSegments, fetchLyrics, resolveSong, probeDuration, probeAudioBuffer, makeVideo, makeVideoInline
};
