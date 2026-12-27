/**
 * Plugin: Facebook Video Downloader (pure web, tanpa yt-dlp)
 *
 * Alur (cepat):
 *   1. Link share/pendek di-resolve via HEAD (302 → URL berisi ID), tanpa
 *      mengunduh HTML besar.
 *   2. Buka halaman embed resmi facebook.com/video/embed?video_id=<id>.
 *   3. Ambil URL mp4 dari JSON `hd_src` / `sd_src`.
 *   4. Unduh HD. Bila HD ternyata tanpa audio, ambil SD dan mux audionya
 *      (stream copy, cepat) atau pakai SD bila mux gagal.
 *
 * Hanya video publik; video privat/login akan gagal.
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const UA_CRAWLER = 'facebookexternalhit/1.1';
const UA_BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIMEOUT = 20000;

// Cocokkan ID video/reel dari berbagai bentuk URL Facebook.
const ID_RE = /(?:\/reel\/|\/videos\/(?:[^/]+\/)?|video\.php\?v=|[?&]v=|\/v\/)(\d{6,})/i;

const fmtMB = (n) => `${(Number(n) / 1024 / 1024).toFixed(2)} MB`;

/* ── ffmpeg opsional: cek audio & mux ── */
let ffmpegOk = null;
function hasFfmpeg() {
    if (ffmpegOk !== null) return ffmpegOk;
    try {
        ffmpegOk = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0
            && spawnSync('ffprobe', ['-version'], { stdio: 'ignore' }).status === 0;
    } catch { ffmpegOk = false; }
    return ffmpegOk;
}

function run(cmd, args) {
    return new Promise((resolve, reject) => {
        const p = spawn(cmd, args);
        let out = '';
        let err = '';
        p.stdout.on('data', (d) => { out += d; });
        p.stderr.on('data', (d) => { err += d; if (err.length > 4000) err = err.slice(-2000); });
        p.on('error', reject);
        p.on('close', (code) => resolve({ code, stdout: out, stderr: err }));
    });
}

async function withTemp(files, fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-'));
    try {
        for (const [name, buf] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), buf);
        return await fn(dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

/** true bila video punya stream audio (tanpa ffmpeg → dianggap true). */
async function hasAudio(videoBuf) {
    if (!hasFfmpeg()) return true;
    try {
        return await withTemp({ 'v.mp4': videoBuf }, async (dir) => {
            const r = await run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', path.join(dir, 'v.mp4')]);
            return Boolean(r.stdout.trim());
        });
    } catch { return true; }
}

/** Ambil audio dari `audioSource` dan tempel ke video HD (stream copy). */
async function muxAudio(videoBuf, audioSourceBuf) {
    if (!hasFfmpeg()) return null;
    try {
        return await withTemp({ 'v.mp4': videoBuf, 'a.mp4': audioSourceBuf }, async (dir) => {
            const o = path.join(dir, 'o.mp4');
            const r = await run('ffmpeg', ['-y', '-i', path.join(dir, 'v.mp4'), '-i', path.join(dir, 'a.mp4'), '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-shortest', '-movflags', '+faststart', o]);
            return r.code === 0 && fs.existsSync(o) ? fs.readFileSync(o) : null;
        });
    } catch { return null; }
}

/* ── request web ── */
async function fetchText(url, ua) {
    const res = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': ua, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html' },
        signal: AbortSignal.timeout(TIMEOUT)
    });
    if (!res.ok) throw new Error(`Facebook membalas HTTP ${res.status}.`);
    return { url: res.url, html: await res.text() };
}

/** Link apa pun → ID video. Cepat: HEAD dulu, GET hanya bila perlu. */
async function resolveId(input) {
    const direct = String(input).match(ID_RE);
    if (direct) return direct[1];

    try {
        const res = await fetch(input, {
            method: 'HEAD',
            redirect: 'follow',
            headers: { 'User-Agent': UA_CRAWLER },
            signal: AbortSignal.timeout(TIMEOUT)
        });
        const id = (res.url.match(ID_RE) || [])[1];
        if (id) return id;
    } catch { /* lanjut ke GET */ }

    const page = await fetchText(input, UA_CRAWLER);
    const id = (page.url.match(ID_RE) || page.html.match(ID_RE) || [])[1];
    if (!id) throw new Error('ID video Facebook tidak ditemukan dari link itu.');
    return id;
}

async function fetchSources(id) {
    const { html } = await fetchText(`https://www.facebook.com/video/embed?video_id=${encodeURIComponent(id)}`, UA_BROWSER);
    const pick = (key) => {
        const m = html.match(new RegExp(`"${key}":"((?:[^"\\\\]|\\\\.)*)"`));
        if (!m) return '';
        try { return JSON.parse(`"${m[1]}"`); } catch { return ''; }
    };
    return { hd: pick('hd_src'), sd: pick('sd_src') };
}

async function download(url) {
    const res = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': UA_BROWSER, Referer: 'https://www.facebook.com/' },
        signal: AbortSignal.timeout(120000)
    });
    if (!res.ok) throw new Error(`Gagal mengunduh video (HTTP ${res.status}).`);
    return Buffer.from(await res.arrayBuffer());
}

module.exports = {
    name: 'Facebook Downloader',
    command: ['fb', 'fbdl', 'facebook'],
    category: 'downloader',
    description: 'Unduh video Facebook/Reels (HD) lewat request web murni, cepat',
    usage: '.fb <link facebook> [--sd]',
    limit: 1,

    async execute(sock, m, { args, text, reply, prefix, command, from }) {
        const input = args.find((a) => /^https?:\/\//i.test(a)) || String(text || '').trim();
        if (!input) {
            return reply(
                `📥 *FACEBOOK DOWNLOADER*\n\n` +
                `• \`${prefix}${command} <link>\` video HD\n` +
                `• \`${prefix}${command} <link> --sd\` video kualitas SD\n\n` +
                `_Video harus publik._`
            );
        }
        if (!/facebook\.com|fb\.watch/i.test(input)) return reply('❌ Kirim link Facebook yang valid.');

        try {
            await reply('⏳ Mengambil video Facebook...');
            const id = await resolveId(input);
            const src = await fetchSources(id);
            const wantSd = args.includes('--sd');
            const first = wantSd ? (src.sd || src.hd) : (src.hd || src.sd);
            if (!first) throw new Error('URL video tidak ditemukan (mungkin privat atau butuh login).');

            let quality = first === src.hd ? 'HD' : 'SD';
            let buf;
            try {
                buf = await download(first);
            } catch (err) {
                if (first === src.hd && src.sd) { buf = await download(src.sd); quality = 'SD'; }
                else throw err;
            }

            // HD kadang tanpa audio → tambal dari SD (mux stream copy).
            if (!wantSd && src.hd && src.sd && !(await hasAudio(buf))) {
                try {
                    const sd = await download(src.sd);
                    const muxed = await muxAudio(buf, sd);
                    if (muxed) { buf = muxed; quality = 'HD + audio'; }
                    else if (await hasAudio(sd)) { buf = sd; quality = 'SD (audio)'; }
                } catch { /* biarkan HD apa adanya */ }
            }

            const caption = [
                '🎬 *FACEBOOK VIDEO*',
                `📦 Kualitas: ${quality} · ${fmtMB(buf.length)}`,
                `🔗 https://www.facebook.com/reel/${id}`
            ].join('\n');

            return await sock.sendMessage(from, { video: buf, caption }, { quoted: m });
        } catch (err) {
            return reply(`❌ *Gagal:* ${err.message}`);
        }
    }
};
