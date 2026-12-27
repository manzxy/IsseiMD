/**
 * .sticker / .s / .ss — stiker & stiker audio WhatsApp
 *
 * STIKER BIASA (tanpa suara) — .s / .sticker / .stiker:
 *   .s <pack> | <pembuat>      reply/kirim gambar, video, GIF, audio → stiker WebP
 *   .toimg                     reply stiker diam → gambar PNG
 *
 * STIKER AUDIO (WA native) — .ss / .soundsticker:
 *   .ss                        stiker + audio/voice note (maks. 10 detik)
 *   reply AUDIO/VOICE NOTE lalu kirim GAMBAR/STIKER/VIDEO dengan .ss
 *   reply STIKER/GAMBAR lalu kirim AUDIO dengan .ss
 *   kirim VIDEO bersuara dengan .ss → stiker animasi + audionya
 *   kirim AUDIO saja dengan .ss → stiker waveform + audio
 *
 * Gambar via sharp; video/audio via ffmpeg (jika terpasang).
 */
const crypto = require('crypto');
const { downloadContentFromMessage } = require('../../lib/wa/mediaDownload');
const { unwrapMessage } = require('../../handler/parser');
const config = require('../../config');
const { makeSticker, makeStickerFromMedia, rewriteExif, toImage, withExif, transcodeAudio, MAX_SOUND_SECONDS } = require('../../lib/services/sticker');

async function download(node, type) {
    const chunks = [];
    for await (const c of await downloadContentFromMessage(node, type)) chunks.push(c);
    return Buffer.concat(chunks);
}

const isImageDoc = (d) => d && /^image\/(gif|webp|png|jpe?g)/i.test(d.mimetype || '');
const isVideoDoc = (d) => d && /^video\//i.test(d.mimetype || '');
const isAudioDoc = (d) => d && /^audio\//i.test(d.mimetype || '');
const extFromMime = (mime = '', fallback = 'bin') => {
    const m = String(mime).toLowerCase().split(';')[0].trim();
    const map = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'image/gif': 'gif', 'image/webp': 'webp', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/webm': 'webm', 'audio/aac': 'aac' };
    if (map[m]) return map[m];
    const ext = m.split('/')[1];
    return ext ? ext.replace(/[^a-z0-9]/g, '') || fallback : fallback;
};

function helpText(prefix = '.') {
    const p = prefix || '.';
    return (
        '*🎨 STIKER & 🔊 STIKER AUDIO*\n\n' +
        '*Stiker biasa* — tanpa suara\n' +
        `• ${p}s <pack> | <pembuat>\n` +
        '  reply/kirim gambar, video, GIF, atau audio → stiker WebP\n' +
        `• ${p}toimg\n` +
        '  reply stiker diam → gambar PNG\n\n' +
        `*Stiker audio* — maks. ${MAX_SOUND_SECONDS} detik\n` +
        `• ${p}ss\n` +
        '  reply AUDIO lalu kirim GAMBAR/STIKER\n' +
        '  reply GAMBAR/STIKER lalu kirim AUDIO\n' +
        '  kirim VIDEO bersuara → stiker + audionya\n' +
        '  kirim AUDIO saja → stiker waveform + audio'
    );
}

module.exports = {
    name: 'Sticker',
    command: ['sticker', 'stiker', 's', 'ss', 'soundsticker', 'toimg'],
    category: 'tools',
    order: 1,
    description: 'Stiker biasa (.s) & stiker audio WhatsApp (.ss: stiker + audio, video bersuara, atau waveform)',
    usage: helpText('.'),

    async execute(sock, m, { from, command, text, quoted, pushname, prefix, reply }) {
        if (sock.mediaOk && !sock.mediaOk()) return await reply('Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
        const own = unwrapMessage(m.message) || {};
        const q = quoted?.message || {};

        try {
            /* ════════════════════════════════════════════════════════════
             * 1. STIKER → GAMBAR (toimg)
         * ════════════════════════════════════════════════════════════════ */
        if (command === 'toimg') {
            const st = q.stickerMessage || own.stickerMessage;
            if (!st) return await reply(`Reply stiker dengan *${prefix}toimg*.`);
            if (st.isAnimated) return await reply('Stiker animasi belum didukung (hanya stiker diam).');
            return void await sock.sendMessage(from, { image: await toImage(await download(st, 'sticker')) }, { quoted: m });
        }

        /* ═════════════════════════════════════════════════════════════════
         * 2. STIKER AUDIO = STIKER + AUDIO (audioStickerMessage)
         * ═════════════════════════════════════════════════════════════════ */
        // nama pack: ".s Pack | Pembuat" (kosong = bawaan bot)
        const [packIn, authorIn] = (text || '').split('|').map((s) => s.trim());
        const meta = { pack: packIn || config.botName, author: authorIn || pushname || config.ownerName };

        const img = own.imageMessage || q.imageMessage;
        const vid = own.videoMessage || q.videoMessage;
        const aud = own.audioMessage || q.audioMessage;
        const stickerNode = own.stickerMessage || q.stickerMessage;
        const imgDoc = isImageDoc(own.documentMessage) ? own.documentMessage : (isImageDoc(q.documentMessage) ? q.documentMessage : null);
        const vidDoc = isVideoDoc(own.documentMessage) ? own.documentMessage : (isVideoDoc(q.documentMessage) ? q.documentMessage : null);
        const audDoc = isAudioDoc(own.documentMessage) ? own.documentMessage : (isAudioDoc(q.documentMessage) ? q.documentMessage : null);

        const soundMode = command === 'ss' || command === 'soundsticker';

        if (soundMode) {
            const audioMeta = { pack: packIn || `${config.botName} • Audio`, author: meta.author };
            let visual = null;
            if (stickerNode) visual = { type: 'sticker', buf: await download(stickerNode, 'sticker') };
            else if (img) visual = { type: 'image', buf: await download(img, 'image'), mime: img.mimetype || 'image/jpeg' };
            else if (vid) visual = { type: 'video', buf: await download(vid, 'video'), mime: vid.mimetype || 'video/mp4' };
            else if (imgDoc) visual = { type: 'image', buf: await download(imgDoc, 'document'), mime: imgDoc.mimetype || 'image/jpeg' };
            else if (vidDoc) visual = { type: 'video', buf: await download(vidDoc, 'document'), mime: vidDoc.mimetype || 'video/mp4' };

            const audioNode = aud || audDoc;
            if (!audioNode && (!visual || visual.type !== 'video')) {
                return await reply(
                    '🔊 *STIKER AUDIO (.ss)* membutuhkan audio atau video bersuara.\n\n' +
                    '• reply AUDIO lalu kirim GAMBAR/STIKER dengan .ss\n' +
                    '• reply STIKER/GAMBAR lalu kirim AUDIO dengan .ss\n' +
                    '• kirim VIDEO bersuara dengan .ss\n\n' +
                    `_Durasi audio maksimal ${MAX_SOUND_SECONDS} detik._`
                );
            }

            // Siapkan audio final (Opus mono, maks 10 detik) lebih dulu supaya
            // durasi stiker visual bisa disamakan dengan audionya.
            let audioBuf;
            let audioMime = 'audio/ogg; codecs=opus';
            let seconds;
            if (audioNode) {
                const raw = await download(audioNode, aud ? 'audio' : 'document');
                const mime = String(audioNode.mimetype || 'audio/ogg');
                seconds = Number(audioNode.seconds || 0) || undefined;
                const conv = await transcodeAudio(raw, extFromMime(mime, 'ogg'), { maxSeconds: MAX_SOUND_SECONDS });
                audioBuf = conv ? conv.buffer : raw;
                audioMime = conv ? conv.mimetype : mime;
            } else {
                const conv = await transcodeAudio(visual.buf, extFromMime(visual.mime, 'mp4'), { maxSeconds: MAX_SOUND_SECONDS });
                if (!conv) return await reply('Butuh ffmpeg di server untuk mengambil audio dari video.');
                audioBuf = conv.buffer;
                audioMime = conv.mimetype;
            }
            const soundSeconds = Math.min(seconds || MAX_SOUND_SECONDS, MAX_SOUND_SECONDS);

            let stickerBuf;
            if (visual?.type === 'sticker') stickerBuf = visual.buf;
            else if (visual?.type === 'image') stickerBuf = await makeSticker(visual.buf, audioMeta);
            else if (visual?.type === 'video') stickerBuf = await makeStickerFromMedia(visual.buf, extFromMime(visual.mime, 'mp4'), { ...audioMeta, maxSeconds: soundSeconds, opaque: true });
            else stickerBuf = await makeStickerFromMedia(audioBuf, extFromMime(audioMime, 'ogg'), { ...audioMeta, isAudio: true, maxSeconds: soundSeconds });

            // SHA-256 audio → sound-sha256 di EXIF stiker (WA butuh ini untuk deteksi stiker audio)
            const soundSha256 = crypto.createHash('sha256').update(audioBuf).digest('base64');
            const stickerWithSound = withExif(stickerBuf, audioMeta.pack, audioMeta.author, { soundSha256 });
            const isAnimated = visual ? (visual.type === 'sticker' ? !!stickerNode.isAnimated : true) : true;

            const payload = {
                type: 'audio-sticker',
                sticker: stickerWithSound,
                audio: audioBuf,
                mimetype: 'image/webp',
                audioMimetype: audioMime.includes('ogg') ? audioMime : (audioMime.includes('mpeg') || audioMime.includes('mp3') ? 'audio/mpeg' : audioMime),
                seconds: seconds ? Math.min(seconds, MAX_SOUND_SECONDS) : undefined,
                isAnimated,
                ptt: false,
            };
            if (typeof sock.sendAudioSticker === 'function') await sock.sendAudioSticker(from, payload, m);
            else await sock.sendMessage(from, payload, { quoted: m });
            return;
        }

        /* ═════════════════════════════════════════════════════════════════
         * 3. STIKER BIASA (tanpa suara)
         * ═════════════════════════════════════════════════════════════════ */
        // Stiker → ganti pack/pembuat (audio diabaikan di mode stiker biasa)
        if (stickerNode && !img && !vid && !imgDoc && !vidDoc && !audDoc) {
            const webp = rewriteExif(await download(stickerNode, 'sticker'), meta);
            return void await sock.sendMessage(from, { sticker: webp }, { quoted: m });
        }

        const doc = imgDoc || vidDoc || audDoc;
        const mediaNode = img || vid || aud || doc;
        if (!mediaNode) {
            return await reply(helpText(prefix));
        }

        let type = 'image';
        let isAudio = false;
        let mime = mediaNode.mimetype || '';
        if (aud || audDoc) { type = aud ? 'audio' : 'document'; isAudio = true; }
        else if (vid || vidDoc) { type = vid ? 'video' : 'document'; }
        else { type = img ? 'image' : 'document'; }

        const buffer = await download(mediaNode, type);
        let sticker;
        if (isAudio) {
            // Audio-only → stiker waveform animasi (bukan sound sticker native WA)
            sticker = await makeStickerFromMedia(buffer, extFromMime(mime, 'mp3'), { ...meta, isAudio: true });
        } else if (vid || vidDoc) {
            sticker = await makeStickerFromMedia(buffer, extFromMime(mime, 'mp4'), meta);
        } else {
            // gambar/gif/webp tetap lewat sharp (lebih cepat, no ffmpeg dep)
            sticker = await makeSticker(buffer, meta);
        }
        await sock.sendMessage(from, { sticker }, { quoted: m });
        } catch (err) {
            if (err.code === 'NO_SHARP' || err.code === 'MODULE_NOT_FOUND') return await reply('Fitur ini butuh `sharp`. Jalankan: npm i sharp');
            if (err.code === 'NO_FFMPEG') return await reply('Fitur stiker video/audio butuh ffmpeg terpasang di server.');
            sock.reportMediaFailure?.(err);
            await reply(`Gagal memproses: ${err.message}`);
        }
    }
};
