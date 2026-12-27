const { downloadContentFromMessage } = require('../../lib/wa/mediaDownload');
const { unwrapMessage } = require('../../handler/parser');
const wink = require('../../lib/services/wink');
const { formatBytes, runtime } = require('../../lib/core/utils');

const active = new Set();
const MODES = ['uhd', 'hd', 'superhd', 'portrait'];

function helpText(prefix = '.') {
    return (
        '🎨 *WINK AI* — AI UHD / HD foto & video\n\n' +
        '*Pemakaian:*\n' +
        `• Kirim / reply **foto** dengan caption \`${prefix}wink\` → AI UHD Photo\n` +
        `• Kirim / reply **video** dengan caption \`${prefix}wink\` → AI UHD Video\n` +
        `• \`${prefix}wink hd\` → HD\n` +
        `• \`${prefix}wink superhd\` → Super HD\n` +
        `• \`${prefix}wink portrait\` → Portrait\n\n` +
        '*Fitur foto:*\n' +
        `• \`${prefix}wink super-res 4k\` → upscale 1080p/2k/4k/8k\n` +
        `• \`${prefix}wink old-photo-restore\` → restore foto lama\n` +
        `• \`${prefix}wink text-erase\` → hapus tulisan\n` +
        `• \`${prefix}wink face-hd\` • \`${prefix}wink color-enhance\` • \`${prefix}wink denoise\`\n\n` +
        '*Fitur video:*\n' +
        `• \`${prefix}wink watermark-erase\` → hapus watermark\n` +
        `• \`${prefix}wink frame-interpolation\` → motion lebih halus\n` +
        `• \`${prefix}wink night-enhance-video\` • \`${prefix}wink cutout\`\n\n` +
        `Lihat semua fitur: *${prefix}wink features*\n` +
        '_Proses memakai layanan Wink/Meitu; hasil bisa beberapa detik sampai beberapa menit._'
    );
}

async function featuresText() {
    const list = await wink.listFeatures();
    if (!list.length) return 'Fitur Wink tidak tersedia.';
    const photo = list.filter((f) => f.media === 'photo');
    const video = list.filter((f) => f.media === 'video');
    const line = (f) => `• \`${f.key}\`${f.gears ? ` [${f.gears.join('/')}]` : ''} — ${f.title}${f.note ? ` (${f.note})` : ''}`;
    return (
        `✨ *FITUR WINK AI* (${list.length})\n\n` +
        `*Foto (${photo.length}):*\n${photo.map(line).join('\n')}\n\n` +
        `*Video (${video.length}):*\n${video.map(line).join('\n')}`
    );
}

function parseOptions(text, features) {
    const args = String(text || '').trim().split(/\s+/).filter(Boolean);
    const out = { mode: 'uhd', feature: '', gear: '', params: '', ops: '' };
    for (let i = 0; i < args.length; i++) {
        const a = args[i].toLowerCase();
        if (a === '--mode' && args[i + 1]) { out.mode = args[++i].toLowerCase(); continue; }
        if (a === '--feature' && args[i + 1]) { out.feature = args[++i].toLowerCase(); continue; }
        if (a === '--gear' && args[i + 1]) { out.gear = args[++i].toLowerCase(); continue; }
        if (a === '--params' && args[i + 1]) { out.params = args[++i]; continue; }
        if (a === '--ops' && args[i + 1]) { out.ops = args[++i]; continue; }
    }
    if (!out.feature && args.length) {
        const first = args[0].toLowerCase();
        if (MODES.includes(first)) out.mode = first;
        else if (['restore', 'remini', 'perbaiki'].includes(first)) out.feature = 'old-photo-restore';
        else {
            const found = features.find((f) =>
                String(f.key).toLowerCase() === first ||
                (f.aliases || []).some((alias) => String(alias).toLowerCase() === first)
            );
            if (found) {
                out.feature = found.key;
                if (found.gears && args[1] && found.gears.map((g) => String(g).toLowerCase()).includes(args[1].toLowerCase())) {
                    out.gear = args[1].toLowerCase();
                }
            } else if (/^(1080p|2k|4k|8k)$/i.test(first)) {
                out.feature = 'super-res';
                out.gear = first;
            }
        }
    }
    if (out.feature && out.gear) {
        const found = features.find((f) => f.key === out.feature);
        if (found?.gears && !found.gears.map((g) => String(g).toLowerCase()).includes(String(out.gear).toLowerCase())) {
            throw new Error(`Gear *${out.gear}* tidak valid untuk *${out.feature}*. Pilihan: ${found.gears.join(' | ')}`);
        }
    }
    if (!out.feature && !MODES.includes(out.mode)) {
        throw new Error(`Mode *${out.mode}* tidak dikenal. Pilihan: ${MODES.join(' | ')}`);
    }
    return out;
}

function mediaFrom(quoted, own) {
    const q = quoted?.message || {};
    const img = own.imageMessage || q.imageMessage;
    if (img) return { node: img, type: 'image', kind: 'photo', mime: img.mimetype || 'image/jpeg' };
    const vid = own.videoMessage || q.videoMessage;
    if (vid) return { node: vid, type: 'video', kind: 'video', mime: vid.mimetype || 'video/mp4' };
    const doc = own.documentMessage || q.documentMessage;
    if (doc) {
        const mime = String(doc.mimetype || '');
        if (/^image\//i.test(mime)) return { node: doc, type: 'document', kind: 'photo', mime, fileName: doc.fileName || '' };
        if (/^video\//i.test(mime)) return { node: doc, type: 'document', kind: 'video', mime, fileName: doc.fileName || '' };
    }
    return null;
}

function extFor(media) {
    const mime = String(media.mime || '').toLowerCase();
    if (media.kind === 'video') {
        if (mime.includes('webm')) return 'webm';
        if (mime.includes('quicktime')) return 'mov';
        return 'mp4';
    }
    if (mime.includes('png')) return 'png';
    if (mime.includes('webp')) return 'webp';
    if (mime.includes('gif')) return 'gif';
    if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
    const fromDoc = String(media.fileName || '').split('.').pop();
    return fromDoc && fromDoc.length <= 5 ? fromDoc.toLowerCase() : 'jpg';
}

async function streamToBuffer(stream) {
    const chunks = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
}

module.exports = {
    name: 'Wink AI',
    command: ['wink', 'aiuhd'],
    category: 'tools',
    limit: 1,
    description: 'AI UHD/HD foto & video, Super Resolution, restore foto lama, hapus watermark (Wink/Meitu)',
    usage: 'Kirim/reply foto/video dengan caption .wink [mode/fitur]',
    async execute(sock, m, ctx) {
        const { from, text, prefix, quoted, reply, senderNumber, config } = ctx;
        const chatJid = m?.key?.remoteJid || from;
        if (sock.mediaOk && !sock.mediaOk()) return await reply('🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
        if (sock.isJadibot && config?.wink?.allowJadibot === false) return await reply('🚫 Fitur Wink dinonaktifkan untuk jadibot.');

        const raw = String(text || '').trim();
        const lower = raw.toLowerCase();
        const features = await wink.listFeatures();
        if (/^(features|fitur|list|daftar|help|bantuan)$/i.test(lower)) {
            return await reply(lower === 'features' || lower === 'fitur' || lower === 'list' || lower === 'daftar' ? await featuresText() : helpText(prefix));
        }

        const own = unwrapMessage(m.message) || {};
        const media = mediaFrom(quoted, own);
        if (!media) return await reply(helpText(prefix));

        let opts;
        try {
            opts = parseOptions(raw, features);
        } catch (err) {
            return await reply(`❌ ${err.message}`);
        }
        if (opts.feature) {
            const info = features.find((f) => f.key === opts.feature);
            if (info && info.media !== media.kind) {
                return await reply(`❌ Fitur *${info.key}* hanya untuk *${info.media === 'photo' ? 'foto' : 'video'}*, bukan ${media.kind === 'photo' ? 'foto' : 'video'}.`);
            }
        }

        if (active.has(String(senderNumber))) {
            return await reply('⏳ Masih ada media Wink milikmu yang sedang diproses. Tunggu sampai selesai, ya.');
        }
        active.add(String(senderNumber));
        const started = Date.now();
        try {
            const buffer = await streamToBuffer(await downloadContentFromMessage(media.node, media.type));
            if (!buffer.length) return await reply('❌ Media kosong, coba kirim ulang.');
            if (buffer.length > 150 * 1024 * 1024) return await reply('❌ Media terlalu besar (maksimal 150 MB).');

            const featureInfo = opts.feature ? features.find((f) => f.key === opts.feature) : null;
            const jobLabel = featureInfo ? `${featureInfo.key}${opts.gear ? ` (${opts.gear})` : ''}` : opts.mode.toUpperCase();
            await reply(
                `⏳ *WINK AI* sedang memproses...\n` +
                `• Media: *${media.kind === 'video' ? 'Video' : 'Foto'}* (${formatBytes(buffer.length)})\n` +
                `• Mode : *${jobLabel}*\n\n` +
                '_Mohon tunggu, jangan kirim media lain dulu._'
            );

            const result = await wink.runWink({
                buffer,
                filename: `input.${extFor(media)}`,
                mode: opts.mode,
                feature: opts.feature,
                gear: opts.gear,
                params: opts.params,
                ops: opts.ops,
                pollMs: Number(config?.wink?.pollMs) || 3000,
                timeoutMs: Number(config?.wink?.timeoutMs) || 600000,
                retries: config?.wink?.retries == null ? 8 : Number(config.wink.retries),
                token: process.env.WINK_TOKEN || ''
            });

            const dims = result.profile?.media_data_width && result.profile?.media_data_height
                ? `${result.profile.media_data_width}×${result.profile.media_data_height} px`
                : '-';
            const caption =
                `✨ *WINK AI SELESAI*\n` +
                `━━━━━━━━━━━━━━\n` +
                `🎞️ Media : *${result.isVideo ? 'Video' : 'Foto'}*\n` +
                `🎛️ Mode  : *${featureInfo ? (featureInfo.title || featureInfo.key) : (opts.mode || 'uhd').toUpperCase()}*\n` +
                `📐 Ukuran: ${dims}\n` +
                `📦 File  : ${formatBytes(result.buffer.length)}\n` +
                `⏱️ Waktu : ${runtime(Math.max(1, Math.round((Date.now() - started) / 1000)))}`;

            try {
                if (result.isVideo) {
                    await sock.sendMessage(chatJid, {
                        video: result.buffer,
                        mimetype: result.mimetype,
                        caption
                    }, { quoted: m });
                } else {
                    await sock.sendMessage(chatJid, {
                        image: result.buffer,
                        mimetype: result.mimetype,
                        caption
                    }, { quoted: m });
                }
            } catch (sendErr) {
                await sock.sendMessage(chatJid, {
                    document: result.buffer,
                    mimetype: result.mimetype,
                    fileName: result.filename || (result.isVideo ? 'wink.mp4' : 'wink.jpg'),
                    caption: `${caption}\n\n_Mengirim sebagai dokumen karena gagal dikirim sebagai media._`
                }, { quoted: m });
            }
        } catch (err) {
            await reply(`❌ *WINK AI GAGAL*\n\n_${err?.message || err}_\n\nCoba lagi atau pakai media yang lebih kecil.`);
        } finally {
            active.delete(String(senderNumber));
        }
    }
};
