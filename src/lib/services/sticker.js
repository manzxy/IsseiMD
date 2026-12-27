/**
 * STIKER — gambar via sharp, video/audio via ffmpeg (jika tersedia) + metadata EXIF sendiri.
 *
 *   makeSticker(buffer, { pack, author })           gambar/gif/webp → stiker webp 512x512
 *   makeStickerFromMedia(buffer, ext, { pack, author })  video/audio/gif → stiker webp via ffmpeg
 *   rewriteExif(webp, { pack, author })             ganti nama pack / pembuat
 *   toImage(webp)                                   stiker diam → png
 */
const crypto = require('crypto');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAX_BYTES = 900 * 1024;                 // batas aman stiker WhatsApp (±1 MB)
const MAX_SOUND_SECONDS = 10;                 // batas audio sound sticker WhatsApp

/* ───────────── EXIF stiker WhatsApp ───────────── */
function buildExif(pack, author, extra = {}) {
    const payload = {
        'sticker-pack-id': crypto.randomBytes(16).toString('hex'),
        'sticker-pack-name': String(pack || '').slice(0, 60),
        'sticker-pack-publisher': String(author || '').slice(0, 60),
        emojis: ['']
    };
    if (extra.soundSha256) payload['sound-sha256'] = String(extra.soundSha256);
    const json = Buffer.from(JSON.stringify(payload), 'utf8');
    const head = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00]);
    head.writeUInt32LE(json.length, 14);
    return Buffer.concat([head, json]);
}

/** Pecah RIFF webp menjadi daftar chunk { id, data }. */
function readChunks(webp) {
    if (webp.length < 20 || webp.toString('ascii', 0, 4) !== 'RIFF' || webp.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Bukan file WebP yang valid');
    const chunks = [];
    for (let off = 12; off + 8 <= webp.length;) {
        const id = webp.toString('ascii', off, off + 4);
        const size = webp.readUInt32LE(off + 4);
        chunks.push({ id, data: webp.subarray(off + 8, off + 8 + size) });
        off += 8 + size + (size & 1);
    }
    return chunks;
}

function writeChunks(chunks) {
    const parts = [Buffer.from('WEBP')];
    for (const { id, data } of chunks) {
        const h = Buffer.alloc(8);
        h.write(id, 0, 'ascii');
        h.writeUInt32LE(data.length, 4);
        parts.push(h, data, ...(data.length & 1 ? [Buffer.alloc(1)] : []));
    }
    const body = Buffer.concat(parts);
    const riff = Buffer.alloc(8);
    riff.write('RIFF', 0, 'ascii');
    riff.writeUInt32LE(body.length, 4);
    return Buffer.concat([riff, body]);
}

/** Ukuran kanvas dari chunk VP8 / VP8L (untuk membuat VP8X bila belum ada). */
function dimensions(chunk) {
    const d = chunk.data;
    if (chunk.id === 'VP8L') { const b = d.readUInt32LE(1); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, alpha: Boolean((b >> 28) & 1) }; }
    if (chunk.id === 'VP8 ') return { w: d.readUInt16LE(6) & 0x3fff, h: d.readUInt16LE(8) & 0x3fff, alpha: false };
    throw new Error('Format WebP tidak dikenali');
}

/** Tulis / ganti EXIF pada webp (mendukung stiker diam & animasi). */
function withExif(webp, exifOrMeta, author, extra) {
    const exif = Buffer.isBuffer(exifOrMeta) ? exifOrMeta : buildExif(exifOrMeta, author, extra);
    let chunks = readChunks(webp).filter((c) => c.id !== 'EXIF');
    if (chunks[0].id !== 'VP8X') {
        const { w, h, alpha } = dimensions(chunks[0]);
        const vp8x = Buffer.alloc(10);
        vp8x[0] = alpha ? 0x10 : 0;
        vp8x.writeUIntLE(w - 1, 4, 3);
        vp8x.writeUIntLE(h - 1, 7, 3);
        chunks = [{ id: 'VP8X', data: vp8x }, ...chunks];
    }
    chunks[0].data = Buffer.from(chunks[0].data);
    chunks[0].data[0] |= 0x08;                               // bendera EXIF
    chunks.push({ id: 'EXIF', data: exif });
    return writeChunks(chunks);
}

/* ───────────── API ───────────── */
function loadSharp() {
    try { return require('sharp'); }
    catch { const e = new Error('Fitur ini butuh `sharp`. Jalankan: npm i sharp'); e.code = 'NO_SHARP'; throw e; }
}

async function makeSticker(buffer, { pack = '', author = '' } = {}) {
    const sharp = loadSharp();
    const bg = { r: 0, g: 0, b: 0, alpha: 0 };
    let out;
    // kualitas diturunkan bertahap sampai ukuran aman
    for (const quality of [80, 60, 40, 25]) {
        out = await sharp(buffer, { animated: true, limitInputPixels: 64e6 })
            .resize(512, 512, { fit: 'contain', background: bg })
            .webp({ quality, effort: 4, loop: 0 })
            .toBuffer();
        if (out.length <= MAX_BYTES) break;
    }
    return withExif(out, buildExif(pack, author));
}

function rewriteExif(webp, { pack = '', author = '', soundSha256 } = {}) {
    return withExif(webp, buildExif(pack, author, soundSha256 ? { soundSha256 } : {}));
}

async function toImage(webp) {
    return await loadSharp()(webp).png().toBuffer();
}

function readWebpDurationMs(buffer) {
    if (buffer.length < 20 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return 0;
    let total = 0;
    for (let off = 12; off + 8 <= buffer.length;) {
        const id = buffer.toString('ascii', off, off + 4);
        const size = buffer.readUInt32LE(off + 4);
        if (id === 'ANMF' && off + 24 <= buffer.length) {
            const dur = buffer.readUIntLE(off + 20, 3); // 24-bit, ms
            total += dur || 100;
        }
        off += 8 + size + (size & 1);
    }
    return total;
}

function hasFfmpeg() {
    return new Promise((resolve) => {
        const p = spawn('ffmpeg', ['-version'], { stdio: 'ignore' });
        p.on('error', () => resolve(false));
        p.on('close', (code) => resolve(code === 0));
    });
}

function runFfmpeg(args, { timeoutMs = 60000 } = {}) {
    return new Promise((resolve, reject) => {
        const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
        let err = '';
        const timer = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} reject(new Error('ffmpeg timeout')); }, timeoutMs);
        p.stderr.on('data', (d) => { err += d; if (err.length > 8000) err = err.slice(-4000); });
        p.on('error', (e) => { clearTimeout(timer); reject(e); });
        p.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}: ${err.slice(-500)}`)); });
    });
}

/** Ubah audio/video apa pun menjadi audio Opus mono untuk sound sticker (maks 10 detik = batas WhatsApp). */
async function transcodeAudio(buffer, ext = 'bin', { maxSeconds = MAX_SOUND_SECONDS } = {}) {
    if (!buffer || !buffer.length) return null;
    if (!await hasFfmpeg()) return null;
    const id = crypto.randomBytes(8).toString('hex');
    const safeExt = String(ext || 'bin').replace(/[^a-z0-9]/gi, '') || 'bin';
    const inPath = path.join(os.tmpdir(), `sound-in-${id}.${safeExt}`);
    const outPath = path.join(os.tmpdir(), `sound-out-${id}.ogg`);
    try {
        await fs.promises.writeFile(inPath, buffer);
        await runFfmpeg([
            '-y', '-i', inPath, '-t', String(maxSeconds), '-vn',
            '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '80k', '-f', 'ogg', outPath
        ], { timeoutMs: 45000 });
        const out = await fs.promises.readFile(outPath);
        if (!out.length) return null;
        return { buffer: out, mimetype: 'audio/ogg; codecs=opus' };
    } catch {
        return null;
    } finally {
        await fs.promises.unlink(inPath).catch(() => {});
        await fs.promises.unlink(outPath).catch(() => {});
    }
}

async function makeStickerFromMedia(buffer, ext = 'mp4', { pack = '', author = '', isAudio = false, maxSeconds = 15, opaque = false } = {}) {
    if (!await hasFfmpeg()) {
        const e = new Error('Fitur ini butuh ffmpeg terpasang di server.');
        e.code = 'NO_FFMPEG';
        throw e;
    }
    const id = crypto.randomBytes(8).toString('hex');
    const safeExt = String(ext || 'bin').replace(/[^a-z0-9]/gi, '') || 'bin';
    const label = isAudio ? 'sticker-audio' : 'sticker';
    const inPath = path.join(os.tmpdir(), `${label}-in-${id}.${safeExt}`);
    const outPath = path.join(os.tmpdir(), `${label}-out-${id}.webp`);
    const dur = Math.max(1, Math.min(Number(maxSeconds) || 15, isAudio ? MAX_SOUND_SECONDS : 30));
    try {
        await fs.promises.writeFile(inPath, buffer);

        // Visual video: latar blur (opaque, kompresi lebih bagus) atau padding transparan.
        const videoFilter = opaque
            ? 'fps=FPS,split[bg0][fg0];[bg0]scale=512:512:force_original_aspect_ratio=increase,crop=512:512,gblur=sigma=18[bg];[fg0]scale=512:512:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]'
            : 'fps=FPS,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=yuva420p[v]';
        // Waveform audio: latar gelap + gelombang cyan.
        const audioFilter = 'color=c=0x0b1020:s=512x512[bg];[0:a]aformat=channel_layouts=mono,showwaves=s=512x512:mode=cline:colors=0x67e8f9@0.95:rate=FPS[w];[bg][w]overlay=format=auto,format=yuv420p[v]';

        // Kualitas tinggi dulu; turun bertahap hanya bila melewati batas ukuran.
        const attempts = isAudio
            ? [{ quality: 90, fps: 15 }, { quality: 75, fps: 12 }, { quality: 60, fps: 10 }, { quality: 45, fps: 8 }]
            : [{ quality: 90, fps: 15 }, { quality: 75, fps: 15 }, { quality: 65, fps: 12 }, { quality: 50, fps: 10 }, { quality: 35, fps: 8 }];

        let out;
        for (const { quality, fps } of attempts) {
            const filter = (isAudio ? audioFilter : videoFilter).replace(/FPS/g, String(fps));
            const args = [
                '-y', '-i', inPath, '-filter_complex', filter, '-map', '[v]', '-t', String(dur),
                '-c:v', 'libwebp', '-lossless', '0', '-quality', String(quality), '-preset', 'picture',
                '-loop', '0', '-an', '-vsync', '0', outPath
            ];
            await runFfmpeg(args, { timeoutMs: 120000 });
            out = await fs.promises.readFile(outPath);
            if (out.length && out.length <= MAX_BYTES) break;
        }
        if (!out || !out.length) throw new Error('Hasil konversi kosong');
        return withExif(out, buildExif(pack, author));
    } finally {
        await fs.promises.unlink(inPath).catch(() => {});
        await fs.promises.unlink(outPath).catch(() => {});
    }
}

module.exports = { makeSticker, makeStickerFromMedia, rewriteExif, toImage, buildExif, withExif, readChunks, readWebpDurationMs, hasFfmpeg, transcodeAudio, MAX_SOUND_SECONDS, MAX_BYTES };
