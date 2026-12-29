const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { downloadContentFromMessage } = require('../../lib/wa/mediaDownload');
const { unwrapMessage } = require('../../handler/parser');
const { formatBytes, runtime } = require('../../lib/core/utils');
const { logWarn } = require('../../lib/core/logger');

const LIB_PATH = path.join(__dirname, '..', '..', 'lib', 'services', 'typography', 'render.mjs');
let libPromise = null;
const loadLib = () => (libPromise ||= import(pathToFileURL(LIB_PATH).href));

const waiting = new Map();
const rendering = new Set();
const WAIT = 5 * 60 * 1000;
const HD = { size: 1080, fps: 60, label: 'HD 1080p • 60fps' };
const LIGHT = { size: 720, fps: 30, label: 'Ringan 720p • 30fps' };
const isCommand = (body) => /^[.!\/#~]/.test(String(body || '').trim());
const keyOf = (ctx) => `${ctx.botNumber || ctx.sock?.user?.id || ''}:${ctx.from || ''}:${ctx.senderNumber || ''}`;

function closeWaiting(key) {
    const entry = waiting.get(key);
    if (entry?.timer) clearTimeout(entry.timer);
    waiting.delete(key);
}

function resetTimer(sock, m, ctx, key, session) {
    if (session.timer) clearTimeout(session.timer);
    session.timer = setTimeout(() => {
        if (waiting.get(key) !== session) return;
        waiting.delete(key);
        send(ctx, m, '⌛ Sesi typography habis karena tidak ada aktivitas selama 5 menit.').catch(() => {});
    }, WAIT);
    if (session.timer.unref) session.timer.unref();
}

async function send(ctx, m, text) {
    try {
        if (ctx.client?.reply) return await ctx.client.reply(text);
        return await ctx.sock.sendMessage(ctx.from, { text }, { quoted: m });
    } catch {
        return null;
    }
}

function imageNodeOf(m, quoted) {
    const own = unwrapMessage(m?.message) || {};
    const q = quoted?.message || {};
    return own.imageMessage || q.imageMessage || null;
}

async function streamToBuffer(stream) {
    const chunks = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
}

async function addPhoto(sock, m, ctx, node, session, maxPhotos, maxBytes) {
    if (sock.mediaOk && !sock.mediaOk()) {
        await send(ctx, m, '🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
        return false;
    }
    if (session.photos.length >= maxPhotos) {
        await send(ctx, m, `📸 Batas foto sudah penuh (${maxPhotos}).\nKetik *${ctx.prefix}${ctx.command}* untuk mulai render.`);
        return true;
    }
    try {
        const buffer = await streamToBuffer(await downloadContentFromMessage(node, 'image'));
        if (!buffer.length) throw new Error('foto kosong');
        if (buffer.length > maxBytes) throw new Error(`foto terlalu besar (maksimal ${formatBytes(maxBytes)})`);
        session.photos.push(buffer);
        resetTimer(sock, m, ctx, keyOf(ctx), session);
        const n = session.photos.length;
        await send(
            ctx, m,
            `📸 *Foto ke-${n}/${maxPhotos}* diterima.\n` +
            (n < maxPhotos
                ? `Kirim foto lain, atau ketik *${ctx.prefix}${ctx.command}* untuk mulai render.\n_Batal: ${ctx.prefix}${ctx.command} batal_`
                : `Foto sudah maksimal. Ketik *${ctx.prefix}${ctx.command}* untuk mulai render.`)
        );
        return true;
    } catch (err) {
        await send(ctx, m, `❌ Gagal mengambil foto: _${err?.message || err}_`);
        return false;
    }
}

async function produce(sock, m, ctx, photos, quality) {
    const key = keyOf(ctx);
    if (rendering.has(key)) return await send(ctx, m, '⏳ Video typography milikmu masih dirender. Tunggu sampai selesai, ya.');
    rendering.add(key);
    const started = Date.now();
    try {
        if (sock.mediaOk && !sock.mediaOk()) {
            return await send(ctx, m, '🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
        }
        const lib = await loadLib();
        const ahead = typeof lib.queueLength === 'function' ? lib.queueLength() : 0;
        await send(
            ctx, m,
            `⏳ *Typography* sedang dirender...\n` +
            `• Foto: *${photos.length}* foto\n` +
            `• Mode: *${quality.label}*\n` +
            (ahead ? `• Antrean di depanmu: *${ahead}*\n` : '') +
            `_Proses bisa beberapa puluh detik sampai beberapa menit._`
        );

        const video = await lib.renderTypography(photos, { size: quality.size, fps: quality.fps });
        if (!Buffer.isBuffer(video) || !video.length) throw new Error('hasil video kosong');

        const caption =
            `✨ *TYPOGRAPHY SELESAI*\n` +
            `━━━━━━━━━━━━━━\n` +
            `🖼️ Foto : *${photos.length}* foto\n` +
            `🎬 Mode : *${quality.label}*\n` +
            `📦 File : ${formatBytes(video.length)}\n` +
            `⏱️ Waktu: ${runtime(Math.max(1, Math.round((Date.now() - started) / 1000)))}`;

        try {
            await sock.sendMessage(ctx.from, { video, mimetype: 'video/mp4', caption }, { quoted: m });
        } catch {
            await sock.sendMessage(ctx.from, {
                document: video,
                mimetype: 'video/mp4',
                fileName: `typography-${Date.now()}.mp4`,
                caption: `${caption}\n\n_Dikirim sebagai dokumen karena gagal dikirim sebagai video._`
            }, { quoted: m });
        }
    } catch (err) {
        const errMsg = err && err.message ? err.message : (err === undefined ? 'Render gagal tanpa pesan error' : String(err));
        logWarn('TYPOGRAPHY', `Gagal merender: ${errMsg}`);
        await send(ctx, m, `❌ *Gagal membuat typography*\n\n_${errMsg}_`);
    } finally {
        rendering.delete(key);
    }
}

module.exports = {
    name: 'Typography Video',
    command: ['typography', 'typo'],
    category: 'canvas',
    limit: 1,
    description: 'Buat video typography aesthetic dari beberapa foto (1080p60 / ringan 720p30)',
    usage: 'Kirim foto satu per satu lalu ketik .typography — atau reply foto dengan caption .typography [ringan]',
    async execute(sock, m, ctx) {
        const { text, prefix, quoted, command, config, reply } = ctx;
        const key = keyOf(ctx);
        const arg = String(text || '').trim().toLowerCase();
        const maxPhotos = Math.max(1, Number(config?.typography?.maxPhotos) || 10);
        const maxBytes = Math.max(1024 * 1024, Number(config?.typography?.maxPhotoBytes) || 20 * 1024 * 1024);

        if (/^(batal|cancel|stop)$/.test(arg)) {
            if (!waiting.has(key)) return await reply('Tidak ada sesi typography yang aktif.');
            closeWaiting(key);
            return await reply('Sesi typography dibatalkan.');
        }
        if (/^(features?|fitur|list|daftar)$/.test(arg)) {
            return await reply(
                `✨ *FITUR TYPOGRAPHY VIDEO*\n` +
                `━━━━━━━━━━━━━━\n\n` +
                `• *${prefix}${command}* → HD 1080p • 60fps\n` +
                `• *${prefix}${command} ringan* → Ringan 720p • 30fps\n` +
                `• *${prefix}${command} batal* → batalkan sesi\n\n` +
                `Cara pakai:\n` +
                `1. Mulai sesi dengan command di atas.\n` +
                `2. Kirim foto satu per satu (1–10 foto).\n` +
                `3. Ketik *${prefix}${command}* lagi untuk mulai render.\n\n` +
                `_Bisa juga reply foto dengan caption command._`
            );
        }
        if (/^(help|bantuan|status)$/.test(arg)) {
            return await reply(
                `🎬 *TYPOGRAPHY VIDEO*\n\n` +
                `Command: *${prefix}${command}*\n` +
                `Usage: ${ctx.prefix}${command} [ringan]\n\n` +
                `Kirim foto satu per satu, lalu ketik command ini lagi untuk render.\n` +
                `Maksimal ${maxPhotos} foto, ${Math.round(maxBytes / 1024 / 1024)} MB per foto.\n\n` +
                `Contoh:\n` +
                `• ${prefix}${command} ringan\n` +
                `• reply foto + caption ${prefix}${command}\n` +
                `• ${prefix}${command} batal`
            );
        }
        if (rendering.has(key)) return await reply('⏳ Video typography milikmu masih dirender. Tunggu sampai selesai, ya.');

        const wantLight = /\b(ringan|light|720p?|cepat)\b/i.test(arg);
        const wantHd = /\b(hd|1080p?|full)\b/i.test(arg);
        let session = waiting.get(key);
        if (!session) session = { quality: HD, photos: [], timer: null };
        if (wantLight) session.quality = LIGHT;
        else if (wantHd) session.quality = HD;

        const mediaNode = imageNodeOf(m, quoted);
        if (session.photos.length > 0 && !mediaNode) {
            const quality = session.quality;
            const photos = session.photos;
            closeWaiting(key);
            return await produce(sock, m, ctx, photos, quality);
        }

        if (mediaNode) {
            waiting.set(key, session);
            resetTimer(sock, m, ctx, key, session);
            return void await addPhoto(sock, m, ctx, mediaNode, session, maxPhotos, maxBytes);
        }

        session.photos = [];
        waiting.set(key, session);
        resetTimer(sock, m, ctx, key, session);
        return await reply(
            `🎬 *TYPOGRAPHY VIDEO — MULTI FOTO*\n` +
            `━━━━━━━━━━━━━━\n\n` +
            `Kirim foto satu per satu. Semua foto akan dipakai bergantian dalam video.\n\n` +
            `• Maksimal: *${maxPhotos}* foto\n` +
            `• Mode: *${session.quality.label}*\n` +
            `• Ganti mode: *${prefix}${command} ringan* / *${prefix}${command} hd*\n` +
            `• Setelah semua foto terkirim, ketik *${prefix}${command}* untuk mulai render.\n` +
            `• Batal: *${prefix}${command} batal*\n\n` +
            `_Bisa juga reply foto dengan caption command ini._`
        );
    },
    async before(m, ctx) {
        if (!ctx?.user || !ctx?.from) return false;
        const node = imageNodeOf(m, null);
        if (!node) return false;
        const body = String(ctx.body || '').trim();
        const key = keyOf(ctx);
        let session = waiting.get(key);

        if (!session && isCommand(body)) {
            if (rendering.has(key)) return false;
            const match = body.match(/^[.!\/#~]([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/);
            const cmd = match?.[1]?.toLowerCase();
            if (!cmd || !['typography', 'typo'].includes(cmd)) return false;
            const rest = String(match[2] || '').trim().toLowerCase();
            if (/^(features?|fitur|list|daftar|help|bantuan|batal|cancel|stop)\b/.test(rest)) return false;
            const quality = /\b(ringan|light|720p?|cepat)\b/i.test(rest) ? LIGHT : HD;
            session = { quality, photos: [], timer: null };
            waiting.set(key, session);
            resetTimer(ctx.sock, m, ctx, key, session);
            return false;
        }

        if (!session || isCommand(body)) return false;
        const config = ctx.config || {};
        const maxPhotos = Math.max(1, Number(config?.typography?.maxPhotos) || 10);
        const maxBytes = Math.max(1024 * 1024, Number(config?.typography?.maxPhotoBytes) || 20 * 1024 * 1024);
        const hookCtx = {
            ...ctx,
            prefix: ctx.prefix || config?.prefix || '.',
            command: ctx.command || 'typo'
        };
        await addPhoto(ctx.sock, m, hookCtx, node, session, maxPhotos, maxBytes);
        return true;
    }
};
