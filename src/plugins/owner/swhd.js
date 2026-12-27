/**
 * Khusus OWNER: kirim ulang dokumen MP4 sebagai video WhatsApp biasa.
 *
 *   .swhd            reply dokumen .mp4
 *   .sendhd          alias
 *   .kirimhd         alias
 *
 * Cara kerja:
 *  1. Ambil dokumen dari pesan yang di-reply (atau dokumen yang dikirim
 *     langsung dengan caption .swhd).
 *  2. Unduh lewat satu pintu masuk media: lib/wa/mediaDownload.
 *  3. Remux/encode dengan ffmpeg agar bisa diputar sebagai video biasa.
 *  4. Kirim balik sebagai video, bukan dokumen.
 *
 * Butuh ffmpeg terpasang di server (FFMPEG_PATH bisa diatur lewat env).
 * Hanya owner yang bisa memakai command ini.
 */
'use strict';

const fsSync = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const { downloadContentFromMessage } = require('../../lib/wa/mediaDownload');
const { unwrapMessage } = require('../../handler/parser');

const MAX_INPUT_BYTES = 100 * 1024 * 1024;
const FFMPEG_TIMEOUT_MS = 180000;
const FFMPEG_BIN =
    (process.env.FFMPEG_PATH && fsSync.existsSync(process.env.FFMPEG_PATH) && process.env.FFMPEG_PATH) ||
    (fsSync.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg');

function getDocument(message) {
    const raw = unwrapMessage(message);
    const doc = raw?.documentMessage;
    if (!doc) return null;

    const mime = String(doc.mimetype || '').toLowerCase();
    const filename = String(doc.fileName || '').toLowerCase();
    const valid = mime === 'video/mp4' || mime === 'application/octet-stream' || filename.endsWith('.mp4');
    if (!valid) return null;

    return { node: doc, mime: mime || 'video/mp4', filename };
}

function getFileSize(node) {
    try {
        return Number(node?.fileLength?.toString?.() ?? node?.fileLength) || 0;
    } catch {
        return 0;
    }
}

async function downloadMedia(media) {
    const stream = await downloadContentFromMessage(media.node, 'document');
    const chunks = [];
    let total = 0;

    for await (const chunk of stream) {
        total += chunk.length;
        if (total > MAX_INPUT_BYTES) throw new Error('File melebihi batas 100 MB');
        chunks.push(chunk);
    }

    const buffer = Buffer.concat(chunks);
    if (!buffer.length) throw new Error('File gagal diunduh atau kosong');
    return buffer;
}

const tempPath = (ext) => path.join(os.tmpdir(), `swhd_${crypto.randomBytes(8).toString('hex')}.${ext}`);

function runFfmpeg(args) {
    return new Promise((resolve, reject) => {
        let stderr = '';
        let finished = false;

        const proc = spawn(FFMPEG_BIN, args, { stdio: ['ignore', 'ignore', 'pipe'] });

        const finish = (fn, value) => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            fn(value);
        };

        const timer = setTimeout(() => {
            try { proc.kill('SIGKILL'); } catch { /* abaikan */ }
            finish(reject, new Error('FFmpeg timeout'));
        }, FFMPEG_TIMEOUT_MS);

        proc.stderr.on('data', (data) => {
            stderr = (stderr + data.toString()).slice(-3000);
        });

        proc.on('error', (error) => {
            finish(reject, error.code === 'ENOENT' ? new Error('FFmpeg belum terpasang') : error);
        });

        proc.on('close', (code) => {
            if (code === 0) finish(resolve);
            else finish(reject, new Error(stderr.trim().split('\n').pop() || 'FFmpeg gagal'));
        });
    });
}

async function convertVideo(input, output) {
    // Utamakan remux tanpa mengubah kualitas video
    try {
        await runFfmpeg([
            '-hide_banner', '-loglevel', 'error', '-y',
            '-i', input,
            '-map', '0:v:0', '-map', '0:a?',
            '-c', 'copy', '-movflags', '+faststart',
            output
        ]);
        return 'copy';
    } catch {
        // Fallback jika codec atau container tidak kompatibel
        try { await fsp.unlink(output); } catch { /* mungkin belum ada */ }

        await runFfmpeg([
            '-hide_banner', '-loglevel', 'error', '-y',
            '-i', input,
            '-map', '0:v:0', '-map', '0:a?',
            '-c:v', 'libx264', '-preset', 'fast', '-crf', '18',
            '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '192k',
            '-movflags', '+faststart',
            output
        ]);
        return 'encode';
    }
}

async function cleanUp(...files) {
    for (const file of files) {
        if (!file) continue;
        try { await fsp.unlink(file); } catch { /* sudah tidak ada */ }
    }
}

module.exports = {
    name: 'Send HD',
    command: ['swhd', 'sendhd', 'kirimhd'],
    category: 'owner',
    owner: true,
    description: 'Kirim ulang dokumen MP4 sebagai video WhatsApp biasa',
    usage: 'Reply dokumen .mp4 dengan .swhd',

    async execute(sock, m, { from, quoted, reply }) {
        let inputPath;
        let outputPath;

        try {
            const media = getDocument(quoted?.message) || getDocument(m.message);

            if (!media) {
                const hasReply = Boolean(quoted?.message);
                return await reply(
                    hasReply
                        ? 'Format salah! Kamu harus reply DOKUMEN berformat .mp4, bukan video biasa.'
                        : 'Balas pesan DOKUMEN video (.mp4) dengan command .swhd.'
                );
            }

            const size = getFileSize(media.node);
            if (size > MAX_INPUT_BYTES) return await reply('File terlalu besar. Maksimal 100 MB.');

            await reply('Sedang memproses video...');

            const buffer = await downloadMedia(media);

            inputPath = tempPath('mp4');
            outputPath = tempPath('mp4');

            await fsp.writeFile(inputPath, buffer);

            const mode = await convertVideo(inputPath, outputPath);
            const result = await fsp.readFile(outputPath);
            if (!result.length) throw new Error('Hasil konversi kosong');

            await sock.sendMessage(from, { video: result, mimetype: 'video/mp4' }, { quoted: m });

            console.log('[swhd]', m.key?.participant || m.key?.remoteJid, 'success', mode,
                `${(result.length / 1024 / 1024).toFixed(2)} MB`);
        } catch (error) {
            console.error('[swhd ERROR]', error);
            try { await reply('Gagal memproses video: ' + error.message); } catch { /* abaikan */ }
        } finally {
            await cleanUp(inputPath, outputPath);
        }
    }
};
