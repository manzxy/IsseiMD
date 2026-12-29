/**
 * Plugin: TikTok Toolkit
 *
 * Satu plugin untuk semua kebutuhan TikTok:
 *   - Unduh video (HD, tanpa watermark) / carousel foto + audio
 *   - Unduh audio MP3 saja              (.ttmp3)
 *   - Lihat profil publik              (.ttstalk / .ttinfo / .ttprofile)
 *
 * Sumber:
 *   - Unduhan : TikWM (https://www.tikwm.com/api/)
 *   - Profil  : halaman embed publik https://www.tiktok.com/embed/@user
 *               (state JSON di script id="__FRONTITY_CONNECT_STATE__")
 *
 * Hanya data publik yang diambil; tidak menembus login/WAF.
 */
const axios = require('axios');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createStore } = require('../../lib/services/replySelection');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIKWM_API = 'https://www.tikwm.com/api/';
const TIKWM_ORIGIN = 'https://www.tikwm.com';
const EMBED = 'https://www.tiktok.com/embed/@';
const MAX_PROFILE_VIDEOS = 10;
const CAPTION_MAX = 900;

// ──────────────────────────── format helpers ────────────────────────────

const fmtNum = (n) => {
    const v = Number(n) || 0;
    if (v >= 1e9) return `${(v / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
    return String(v);
};
const fmtExact = (n) => (Number(n) || 0).toLocaleString('id-ID');

/** Tampilkan angka ringkas + tepat bila besar. */
function fmtBoth(n) {
    const v = Number(n) || 0;
    return v >= 1000 ? `${fmtNum(v)} (${fmtExact(v)})` : String(v);
}

function fmtDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function fmtDate(unix) {
    const n = Number(unix) || 0;
    if (!n) return '';
    const ms = n > 1e12 ? n : n * 1000;
    try {
        return new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch { return ''; }
}

const truncate = (s, n) => {
    const t = String(s || '');
    return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const clip = (s, n) => truncate(String(s || '').replace(/\s+/g, ' ').trim(), n);

// ──────────────────────────── input parsing ────────────────────────────

/** Ambil username dari link tiktok.com, @handle, atau handle polos. */
function parseUsername(input) {
    const s = String(input || '').trim();
    if (!s) return '';
    const fromUrl = s.match(/tiktok\.com\/@([A-Za-z0-9._-]+)/i);
    if (fromUrl) return fromUrl[1];
    const handle = s.match(/^@?([A-Za-z0-9._-]{2,24})$/);
    return handle ? handle[1] : '';
}

const isVideoLink = (s) => /\/video\/|\/photo\//i.test(s) || /https?:\/\/(vm|vt)\.tiktok\.com\//i.test(s);

const parseUrl = (u) => (!u ? '' : (u.startsWith('/') ? `${TIKWM_ORIGIN}${u}` : u));

// ──────────────────────────── TikWM (cari & unduh) ────────────────────────────

const SEARCH_ENDPOINT = 'https://tikwm.com/api/feed/search/';
const searchStore = createStore({ ttlMs: 10 * 60 * 1000, maxChat: 40, maxMessage: 120 });
const searchQueryCache = new Map();
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
let lastSearchAt = 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function throttleSearch() {
    const wait = 1150 - (Date.now() - lastSearchAt);
    if (wait > 0) await sleep(wait);
    lastSearchAt = Date.now();
}

function normalizeSearchVideo(video) {
    const author = video?.author || {};
    const uniqueId = author.unique_id || author.uniqueId || '';
    const videoId = String(video?.video_id || video?.id || '');
    const stats = {
        play: Number(video?.play_count) || 0,
        like: Number(video?.digg_count) || 0,
        comment: Number(video?.comment_count) || 0,
        share: Number(video?.share_count) || 0,
        download: Number(video?.download_count) || 0,
        collect: Number(video?.collect_count) || 0
    };
    return {
        id: videoId,
        videoId,
        title: String(video?.title || video?.content_desc || '').replace(/\s+/g, ' ').trim(),
        duration: Number(video?.duration) || 0,
        region: video?.region || '',
        cover: parseUrl(video?.cover || video?.origin_cover || video?.ai_dynamic_cover || ''),
        play: parseUrl(video?.play || ''),
        wmplay: parseUrl(video?.wmplay || ''),
        images: Array.isArray(video?.images) ? video.images.map(parseUrl).filter(Boolean) : [],
        music: parseUrl(video?.music || video?.music_info?.play || ''),
        musicTitle: video?.music_info?.title || '',
        musicAuthor: video?.music_info?.author || '',
        author: {
            id: author.id || '',
            uniqueId,
            nickname: author.nickname || uniqueId || '-',
            avatar: parseUrl(author.avatar || '')
        },
        stats,
        createTime: Number(video?.create_time) || 0,
        url: uniqueId && videoId
            ? `https://www.tiktok.com/@${uniqueId}/video/${videoId}`
            : (videoId ? `https://www.tiktok.com/video/${videoId}` : '')
    };
}

async function searchTikTok(query, { count = 5, cursor = 0 } = {}) {
    const q = String(query || '').trim();
    if (!q) return [];
    const limit = Math.max(1, Math.min(10, Number(count) || 5));
    const startCursor = Math.max(0, Number(cursor) || 0);
    const cacheKey = `${q.toLowerCase()}|${limit}|${startCursor}`;
    const cached = searchQueryCache.get(cacheKey);
    if (cached && Date.now() - cached.at < SEARCH_CACHE_TTL_MS) return cached.results;
    const url = `${SEARCH_ENDPOINT}?keywords=${encodeURIComponent(q)}&count=${limit}&cursor=${startCursor}`;
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            await throttleSearch();
            const res = await axios.get(url, {
                headers: {
                    'User-Agent': UA,
                    Accept: 'application/json, text/plain, */*'
                },
                timeout: 25000,
                validateStatus: () => true
            });
            const body = res.data;
            if (res.status !== 200 || !body || typeof body !== 'object') {
                throw new Error(body && typeof body === 'string' && /just a moment/i.test(body)
                    ? 'TikWM sedang terlindungi Cloudflare.'
                    : `TikWM membalas HTTP ${res.status}`);
            }
            if (body.code === 0 && body.data) {
                const videos = Array.isArray(body.data.videos) ? body.data.videos : [];
                const results = videos.map(normalizeSearchVideo).filter((v) => v.url);
                if (searchQueryCache.size >= 60) searchQueryCache.delete(searchQueryCache.keys().next().value);
                searchQueryCache.set(cacheKey, { results, at: Date.now() });
                return results;
            }
            const msg = String(body.msg || 'TikWM gagal mencari video.');
            if (/limit|terlalu cepat|too many/i.test(msg) && attempt < 2) {
                await sleep(1300);
                continue;
            }
            throw new Error(msg);
        } catch (err) {
            lastError = err;
            if (attempt < 2) {
                await sleep(900 * (attempt + 1));
                continue;
            }
        }
    }
    throw new Error(lastError?.message || 'Gagal mencari video TikTok.');
}

function getSearchByMessage(messageId) {
    return searchStore.getByMessage(messageId);
}

function rememberSearch(chatId, query, results, messageId = '') {
    return searchStore.remember(chatId, query, results, messageId);
}

// ──────────────────────────── TikWM (unduh) ────────────────────────────

async function resolveTikwm(url) {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl) throw new Error('URL tidak boleh kosong');

    let res;
    try {
        res = await axios.post(TIKWM_API, `url=${encodeURIComponent(cleanUrl)}&hd=1`, {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'User-Agent': UA,
                Referer: `${TIKWM_ORIGIN}/`
            },
            timeout: 25000,
            validateStatus: () => true
        });
    } catch (err) {
        throw new Error(`Server TikWM tidak merespons (${err.message}).`);
    }

    const body = res.data || {};
    if (body.code !== 0 || !body.data) throw new Error(body.msg || `TikWM gagal (HTTP ${res.status})`);
    const data = body.data;

    const isCarousel = Array.isArray(data.images) && data.images.length > 0;
    const formats = [];
    if (isCarousel) {
        for (const img of data.images) formats.push({ kind: 'image', downloadUrl: parseUrl(img) });
        if (data.music) formats.push({ kind: 'audio', downloadUrl: parseUrl(data.music) });
    } else {
        const videoUrl = data.hdplay || data.play;
        if (videoUrl) formats.push({ kind: 'video', hd: Boolean(data.hdplay), hasWatermark: false, downloadUrl: parseUrl(videoUrl) });
        if (data.wmplay) formats.push({ kind: 'video', hasWatermark: true, downloadUrl: parseUrl(data.wmplay) });
    }
    if (!formats.length) throw new Error('TikWM tidak mengembalikan media yang bisa diunduh.');

    return {
        id: data.id || '',
        title: data.title || data.content_desc || '',
        duration: data.duration || 0,
        createTime: data.create_time || 0,
        cover: parseUrl(data.cover || data.origin_cover || ''),
        music: parseUrl(data.music || data.music_info?.play || ''),
        musicTitle: data.music_info?.title || '',
        musicAuthor: data.music_info?.author || '',
        author: data.author || {},
        stats: {
            play: data.play_count,
            like: data.digg_count,
            comment: data.comment_count,
            share: data.share_count,
            download: data.download_count,
            collect: data.collect_count
        },
        isCarousel,
        formats
    };
}

function dataFromSearch(video) {
    if (!video) return null;
    const isCarousel = Array.isArray(video.images) && video.images.length > 0;
    const formats = [];
    if (isCarousel) {
        for (const img of video.images) formats.push({ kind: 'image', downloadUrl: img });
        if (video.music) formats.push({ kind: 'audio', downloadUrl: video.music });
    } else {
        if (video.play) formats.push({ kind: 'video', hd: false, hasWatermark: false, downloadUrl: video.play });
        if (video.wmplay) formats.push({ kind: 'video', hasWatermark: true, downloadUrl: video.wmplay });
    }
    if (!formats.length) return null;
    const a = video.author || {};
    return {
        id: video.id || '',
        title: video.title || '',
        duration: video.duration || 0,
        createTime: video.createTime || 0,
        cover: video.cover || '',
        music: video.music || '',
        musicTitle: video.musicTitle || '',
        musicAuthor: video.musicAuthor || '',
        author: { id: a.id || '', unique_id: a.uniqueId || '', nickname: a.nickname || '-', avatar: a.avatar || '' },
        stats: video.stats || {},
        isCarousel,
        formats
    };
}

async function fetchBuffer(url) {
    if (!url) return null;
    try {
        const res = await axios.get(url, {
            headers: { 'User-Agent': UA, Referer: `${TIKWM_ORIGIN}/` },
            responseType: 'arraybuffer',
            timeout: 90000,
            maxContentLength: 200 * 1024 * 1024
        });
        return Buffer.from(res.data);
    } catch {
        return null;
    }
}

/* ── ffmpeg: gabung audio ke video / ekstrak MP3 (opsional) ── */
let ffmpegOk = null;
function hasFfmpeg() {
    if (ffmpegOk !== null) return ffmpegOk;
    try { ffmpegOk = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0; } catch { ffmpegOk = false; }
    return ffmpegOk;
}

function run(cmd, args, input) {
    return new Promise((resolve, reject) => {
        const p = spawn(cmd, args);
        const out = [];
        const err = [];
        p.stdout.on('data', (d) => out.push(d));
        p.stderr.on('data', (d) => err.push(d));
        p.on('error', reject);
        p.on('close', (code) => resolve({ code, stdout: Buffer.concat(out).toString(), stderr: Buffer.concat(err).toString() }));
        p.stdin.end(input || undefined);
    });
}

async function withTemp(files, fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-'));
    try {
        for (const [name, buf] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), buf);
        return await fn(dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

/**
 * Buat video aman diputar di HP: re-encode ke H.264 + AAC (bukan HEVC),
 * gabungkan musik bila video belum punya audio. Gagal / tanpa ffmpeg → video asli.
 */
async function makePlayable(videoBuf, musicSource) {
    if (!hasFfmpeg()) return videoBuf;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-'));
    try {
        const v = path.join(dir, 'v.mp4');
        const a = path.join(dir, 'a.mp3');
        const o = path.join(dir, 'o.mp4');
        fs.writeFileSync(v, videoBuf);

        let streams = [];
        try {
            const probe = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name', '-of', 'json', v]);
            streams = JSON.parse(probe.stdout || '{}').streams || [];
        } catch { /* fallback re-encode */ }
        const vStream = streams.find((x) => x.codec_type === 'video');
        const aStream = streams.find((x) => x.codec_type === 'audio');
        const videoCodec = String(vStream?.codec_name || '').toLowerCase();
        const audioCodec = String(aStream?.codec_name || '').toLowerCase();
        const videoIsH264 = videoCodec === 'h264';
        const audioIsAac = audioCodec === 'aac';
        const videoHasAudio = Boolean(aStream);

        // Sudah kompatibel (H.264 + AAC) → tidak perlu re-encode.
        if (videoHasAudio && videoIsH264 && audioIsAac) return videoBuf;

        let musicBuf = Buffer.isBuffer(musicSource) ? musicSource : null;
        if (!videoHasAudio && !musicBuf && typeof musicSource === 'string' && musicSource) {
            musicBuf = await fetchBuffer(musicSource);
        }
        const useMusic = !videoHasAudio && Boolean(musicBuf);
        if (videoIsH264 && !videoHasAudio && !useMusic) return videoBuf;
        if (useMusic) fs.writeFileSync(a, musicBuf);

        const args = ['-y', '-i', v];
        if (useMusic) args.push('-i', a);
        args.push('-map', '0:v:0');
        if (videoHasAudio) args.push('-map', '0:a:0');
        else if (useMusic) args.push('-map', '1:a:0');

        if (videoIsH264) {
            args.push('-c:v', 'copy');
        } else {
            args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p');
        }
        if (videoHasAudio || useMusic) {
            if (videoHasAudio && audioIsAac) {
                args.push('-c:a', 'copy');
            } else {
                args.push('-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2');
            }
        }
        if (useMusic) args.push('-af', 'apad', '-shortest');
        args.push('-movflags', '+faststart', o);

        const r = await run('ffmpeg', args);
        if (r.code !== 0 || !fs.existsSync(o)) return videoBuf;
        return fs.readFileSync(o);
    } catch {
        return videoBuf;
    } finally {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    }
}

/** Ekstrak audio dari video ke MP3. Gagal → null. */
async function extractAudio(videoBuf) {
    if (!hasFfmpeg()) return null;
    try {
        return await withTemp({ 'v.mp4': videoBuf }, async (dir) => {
            const v = path.join(dir, 'v.mp4');
            const o = path.join(dir, 'o.mp3');
            const r = await run('ffmpeg', ['-y', '-i', v, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', o]);
            if (r.code !== 0 || !fs.existsSync(o)) return null;
            return fs.readFileSync(o);
        });
    } catch {
        return null;
    }
}

function downloadCaption(d) {
    const a = d.author || {};
    const st = d.stats || {};
    const lines = [
        '🎵 *TIKTOK*',
        '',
        `👤 ${a.nickname || '-'}${a.unique_id ? ` (@${a.unique_id})` : ''}`,
        d.title ? `📝 ${clip(d.title, 220)}` : '',
        d.duration ? `⏱️ ${fmtDuration(d.duration)}` : '',
        (st.play || st.like || st.comment || st.share)
            ? `📊 👁️ ${fmtNum(st.play)} · ❤️ ${fmtNum(st.like)} · 💬 ${fmtNum(st.comment)} · 🔁 ${fmtNum(st.share)}`
            : '',
        d.createTime ? `📅 ${fmtDate(d.createTime)}` : ''
    ];
    return truncate(lines.filter((x) => x !== '').join('\n'), CAPTION_MAX);
}

// ──────────────────────────── profil (embed) ────────────────────────────

async function fetchProfile(username) {
    const res = await fetch(`${EMBED}${encodeURIComponent(username)}`, {
        headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html' },
        signal: AbortSignal.timeout(20000)
    });
    if (res.status === 400 || res.status === 404) throw new Error(`Akun @${username} tidak ditemukan.`);
    if (!res.ok) throw new Error(`TikTok membalas HTTP ${res.status}.`);

    const html = await res.text();
    const m = html.match(/<script id="__FRONTITY_CONNECT_STATE__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!m) throw new Error('Data profil tidak ditemukan (akun tidak ada atau sedang diblok).');

    let state;
    try { state = JSON.parse(m[1]); } catch { throw new Error('Gagal membaca data profil dari TikTok.'); }

    const data = state?.source?.data || {};
    const key = Object.keys(data).find((k) => k.startsWith('/embed/'));
    const node = key ? data[key] : null;
    const userInfo = node?.userInfo;
    if (!userInfo || (userInfo.code && userInfo.code !== 200)) throw new Error('Akun tidak ditemukan atau tidak tersedia.');
    return { userInfo, videoList: Array.isArray(node.videoList) ? node.videoList : [] };
}

function profileCaption(u) {
    const out = [];
    const add = (...xs) => xs.forEach((x) => { if (x !== undefined && x !== null && x !== false) out.push(x); });

    add('✨ *TIKTOK PROFILE*', '');
    add(`👤 *${u.nickname || u.uniqueId}*${u.verified ? ' ☑️' : ''}${u.privateAccount ? ' 🔒' : ''}`);
    add(`🔖 @${u.uniqueId}${u.id ? `  ·  🆔 ${u.id}` : ''}`);

    const bio = String(u.signature || '').replace(/\r/g, '').trim();
    if (bio) add(`📝 ${bio.split('\n').map((l) => l.trim()).filter(Boolean).join('\n   ')}`);

    add('', '📊 *Statistik*');
    add(`👥 Follower  : *${fmtBoth(u.followerCount)}*`);
    add(`➡️ Following : *${fmtBoth(u.followingCount)}*`);
    add(`❤️ Likes     : *${fmtBoth(u.heartCount)}*`);

    if (u.privateAccount) add('', '🔒 _Akun privat — sebagian konten mungkin tidak tampil._');
    return out.join('\n');
}

function profileVideos(username, videos, max) {
    const list = (videos || []).filter((v) => v && v.id).slice(0, max);
    if (!list.length) return '';
    const rows = list.map((v, i) => {
        const views = Number(v.playCount) > 0 ? ` 👁️ *${fmtNum(v.playCount)} views*` : '';
        return `${i + 1}.${views}\n   ${clip(v.desc || '(tanpa deskripsi)', 90)}`;
    });
    return `\n\n🎬 *Video terbaru*\n\n${rows.join('\n\n')}`;
}

// ──────────────────────────── pencarian ────────────────────────────

const PROFILE_CMDS = ['ttstalk', 'ttinfo', 'ttprofile'];
const MP3_CMDS = ['ttmp3', 'ttaudio'];
const SEARCH_CMDS = ['ttsearch', 'tts', 'tiktoksearch', 'ttcari'];

function fmtSearchNum(n) {
    const v = Number(n) || 0;
    if (v >= 1e9) return `${(v / 1e9).toFixed(1).replace('.', ',')} M`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace('.', ',')} jt`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace('.', ',')} rb`;
    return String(v);
}

function cleanText(text, max = 80) {
    const value = String(text || '').replace(/\*/g, '∗').replace(/\s+/g, ' ').trim();
    return value.length > max ? `${value.slice(0, max - 1).trim()}…` : value;
}

function searchUsage(prefix) {
    return (
        `🔎 *TIKTOK SEARCH*\n` +
        `━━━━━━━━━━━━━━\n` +
        `• \`${prefix}ttsearch <kata kunci>\`\n` +
        `• \`${prefix}tts <kata kunci> --n 10\`\n` +
        `• Balas pesan hasil dengan nomor untuk mengunduh video\n` +
        `• Balas \`1 mp3\` untuk mengambil audio hasil`
    );
}

async function runTikTokSearch(sock, m, { args, reply, prefix }) {
    const from = m.key.remoteJid;
    let limit = 5;
    const words = [];
    for (let i = 0; i < args.length; i++) {
        const flag = String(args[i] || '').toLowerCase();
        if (flag === '--n' || flag === '-n' || flag === '--limit' || flag === '-limit' || flag === '--jumlah') {
            const n = parseInt(args[i + 1], 10);
            if (Number.isFinite(n)) limit = Math.max(1, Math.min(10, n));
            i++;
            continue;
        }
        words.push(args[i]);
    }
    const query = words.join(' ').trim();
    if (!query || /^(help|bantuan|fitur|panduan)$/i.test(query)) return await reply(searchUsage(prefix));

    await reply(`🔎 Mencari video *${cleanText(query, 80)}* di TikTok...`);
    let results;
    try {
        results = await searchTikTok(query, { count: limit });
    } catch (err) {
        return await reply(`❌ Gagal mencari video TikTok: ${String(err?.message || err).slice(0, 300)}`);
    }
    if (!results.length) return await reply(`❌ Tidak ada hasil untuk *${cleanText(query, 80)}*.`);

    const lines = results.map((v, i) => {
        const a = v.author || {};
        const st = v.stats || {};
        const name = `${cleanText(a.nickname || '-', 26)}${a.uniqueId ? ` (@${cleanText(a.uniqueId, 24)})` : ''}`;
        return `${i + 1}. *${cleanText(v.title || '(tanpa deskripsi)', 82)}*\n` +
            `   👤 ${name} • ⏱️ ${fmtDuration(v.duration)}\n` +
            `   👁️ ${fmtSearchNum(st.play)}  ❤️ ${fmtSearchNum(st.like)}  💬 ${fmtSearchNum(st.comment)}  🔁 ${fmtSearchNum(st.share)}`;
    });
    const sent = await reply(
        `🔎 *TIKTOK SEARCH*\n` +
        `━━━━━━━━━━━━━━\n` +
        `🎵 *${cleanText(query, 80)}*\n\n` +
        `${lines.join('\n\n')}\n\n` +
        `_Balas pesan ini dengan nomor untuk mengunduh video._\n` +
        `_Balas \`1 mp3\` untuk mengambil audio._`
    );
    rememberSearch(from, query, results, sent?.key?.id || '');
    return sent;
}

// ──────────────────────────── plugin ────────────────────────────

module.exports = {
    name: 'TikTok Toolkit',
    command: ['tiktok', 'tt', 'ttdl', 'ttmp3', 'ttaudio', 'ttstalk', 'ttinfo', 'ttprofile', 'ttsearch', 'tts', 'tiktoksearch', 'ttcari'],
    category: 'downloader',
    description: 'Cari, unduh TikTok (video/HD/carousel/MP3), dan lihat profil publik',
    usage: '.tiktok <link>  ·  .ttmp3 <link>  ·  .ttsearch <kata kunci>  ·  .ttstalk <link/@user>',
    limit: 1,

    async execute(sock, m, { command, args, text, reply, prefix, from, quoted }) {
        const cmdName = String(command || '').toLowerCase();
        if (SEARCH_CMDS.includes(cmdName)) {
            return await runTikTokSearch(sock, m, { args, reply, prefix });
        }
        let input = String(text || '').trim();

        if (!input) {
            return reply(
                `🎵 *TIKTOK TOOLKIT*\n\n` +
                `📥 *Unduh*\n` +
                `• \`${prefix}tiktok <link>\` video HD tanpa watermark\n` +
                `• \`${prefix}tiktok <link>\` carousel → foto + audio\n` +
                `• \`${prefix}ttmp3 <link>\` audio MP3 saja\n` +
                `• Balas pesan \`${prefix}ttsearch\` dengan nomor untuk mengunduh\n\n` +
                `🔍 *Cari & Profil*\n` +
                `• \`${prefix}ttsearch <kata kunci>\` cari video\n` +
                `• \`${prefix}ttstalk https://www.tiktok.com/@user\`\n` +
                `• \`${prefix}ttstalk @user --videos 5\`\n\n` +
                `_Data profil yang ditampilkan bersifat publik._`
            );
        }

        const isProfileCommand = PROFILE_CMDS.includes(command);
        let selectedVideo = null;
        if (!isProfileCommand && /^\d+$/.test(input)) {
            const cached = quoted?.id ? getSearchByMessage(quoted.id) : null;
            if (!cached) {
                return reply(`❌ Balas pesan hasil \`${prefix}ttsearch\` dengan nomor untuk mengunduh.`);
            }
            const index = Number(input) - 1;
            const chosen = cached.results[index];
            if (!chosen) return reply(`❌ Nomor tidak ditemukan. Pilih 1–${cached.results.length}.`);
            selectedVideo = chosen;
            input = chosen.url;
        }

        const isProfile = isProfileCommand || (!isVideoLink(input) && Boolean(parseUsername(input)));
        const isMp3 = MP3_CMDS.includes(command);

        // ── Profil ──
        if (isProfile) {
            const vm = input.match(/--videos\s+(\d+)/i);
            const username = parseUsername(input.replace(/--videos\s+\d+/i, ''));
            if (!username) return reply(`❌ Username tidak dikenali.\nContoh: \`${prefix}ttstalk https://www.tiktok.com/@user\``);
            const maxVideos = vm ? Math.min(MAX_PROFILE_VIDEOS, Math.max(1, Number(vm[1]))) : 5;
            try {
                await reply('⏳ Mengambil profil TikTok...');
                const { userInfo, videoList } = await fetchProfile(username);
                const caption = profileCaption(userInfo)
                    + profileVideos(userInfo.uniqueId || username, videoList, maxVideos);
                if (userInfo.avatarThumbUrl) {
                    try {
                        await sock.sendMessage(from, { image: { url: userInfo.avatarThumbUrl }, caption }, { quoted: m });
                        return;
                    } catch { /* avatar gagal → teks saja */ }
                }
                return await reply(caption);
            } catch (err) {
                return reply(`❌ *Gagal:* ${err.message}`);
            }
        }

        // ── Unduh ──
        const url = args.find((a) => /^https?:\/\//i.test(a)) || input;
        if (!/tiktok\.com/i.test(url)) return reply(`❌ Kirim link TikTok yang valid.\nContoh: \`${prefix}tiktok https://www.tiktok.com/@user/video/...\``);

        try {
            await reply('⏳ Mengunduh...');
            const data = (selectedVideo && dataFromSearch(selectedVideo)) || await resolveTikwm(url);

            // MP3 saja (musik resmi, atau ekstrak dari videonya)
            if (isMp3) {
                let buf = data.music ? await fetchBuffer(data.music) : null;
                if (!buf && selectedVideo) {
                    try {
                        const fresh = await resolveTikwm(url);
                        buf = fresh.music ? await fetchBuffer(fresh.music) : null;
                        if (!buf) {
                            const fv = fresh.formats.find((f) => f.kind === 'video' && !f.hasWatermark) || fresh.formats.find((f) => f.kind === 'video');
                            const vb = fv ? await fetchBuffer(fv.downloadUrl) : null;
                            if (vb) buf = await extractAudio(vb);
                        }
                    } catch { /* coba fallback video di bawah */ }
                }
                if (!buf) {
                    const v = data.formats.find((f) => f.kind === 'video' && !f.hasWatermark) || data.formats.find((f) => f.kind === 'video');
                    const vb = v ? await fetchBuffer(v.downloadUrl) : null;
                    if (vb) buf = await extractAudio(vb);
                }
                if (!buf) throw new Error('Post ini tidak punya audio yang bisa diambil.');
                const meta = [data.musicTitle, data.musicAuthor && `oleh ${data.musicAuthor}`].filter(Boolean).join(' · ');
                return await sock.sendMessage(from, {
                    audio: buf,
                    mimetype: 'audio/mpeg',
                    fileName: `tiktok-${data.id || Date.now()}.mp3`,
                    ptt: false,
                    caption: `🎧 *TikTok MP3*${meta ? `\n🎵 ${meta}` : ''}`
                }, { quoted: m });
            }

            const caption = downloadCaption(data);

            // Carousel foto + audio
            if (data.isCarousel) {
                const images = data.formats.filter((f) => f.kind === 'image');
                for (let i = 0; i < images.length; i++) {
                    const buf = await fetchBuffer(images[i].downloadUrl);
                    if (buf) await sock.sendMessage(from, { image: buf, caption: i === 0 ? caption : undefined }, { quoted: m });
                }
                const audio = data.formats.find((f) => f.kind === 'audio');
                if (audio) {
                    const buf = await fetchBuffer(audio.downloadUrl);
                    if (buf) await sock.sendMessage(from, { audio: buf, mimetype: 'audio/mp4', ptt: false }, { quoted: m });
                }
                return;
            }

            // Video
            const video = data.formats.find((f) => f.kind === 'video' && !f.hasWatermark)
                || data.formats.find((f) => f.kind === 'video');
            if (!video) throw new Error('Tidak ditemukan video yang bisa diunduh.');
            let buf = await fetchBuffer(video.downloadUrl);
            if (!buf && selectedVideo) {
                const fresh = await resolveTikwm(url);
                const freshVideo = fresh.formats.find((f) => f.kind === 'video' && !f.hasWatermark) || fresh.formats.find((f) => f.kind === 'video');
                if (freshVideo) buf = await fetchBuffer(freshVideo.downloadUrl);
            }
            if (!buf) throw new Error('Gagal mengunduh video dari server.');
            // Sudah H.264/AAC → langsung dipakai; jika belum, mux/transcode secukupnya.
            // Musik hanya diunduh bila video ternyata tidak punya audio.
            buf = await makePlayable(buf, data.music || '');
            return await sock.sendMessage(from, { video: buf, caption }, { quoted: m });
        } catch (err) {
            return reply(`❌ *Gagal:* ${err.message}`);
        }
    },

    async before(m, ctx) {
        const body = String(ctx.body || '').trim();
        const match = body.match(/^(\d{1,2})(?:\s+(mp3|audio))?$/i);
        if (!match) return false;
        const quotedId = ctx.quoted?.id;
        if (!quotedId) return false;
        const entry = getSearchByMessage(quotedId);
        if (!entry) return false;
        if (entry.chatId && entry.chatId !== String(ctx.from || '')) return false;
        const index = Number(match[1]) - 1;
        const chosen = entry.results?.[index];
        if (!chosen) {
            try { await ctx.sock.reply(ctx.from, `❌ Nomor tidak ditemukan. Pilih 1–${entry.results?.length || 0}.`, m); } catch {}
            return true;
        }
        try {
            const prefix = ctx.config?.prefix || '.';
            const reply = async (teks, opts = {}) => await ctx.sock.reply(ctx.from, teks, m, opts);
            await module.exports.execute(ctx.sock, m, {
                ...ctx,
                command: match[2] ? 'ttmp3' : 'tt',
                args: [String(index + 1)],
                text: String(index + 1),
                prefix,
                reply,
                quoted: ctx.quoted
            });
        } catch (err) {
            try { await ctx.sock.reply(ctx.from, `❌ Gagal mengunduh pilihan: ${String(err?.message || err).slice(0, 300)}`, m); } catch {}
        }
        return true;
    }
};
