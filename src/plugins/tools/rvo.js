/**
 * RVO (READ VIEW-ONCE) — buka media "sekali lihat" dari pesan yang dibalas.
 *
 * Mendukung varian terbaru WhatsApp: image/video/voice note/PTV/document,
 * termasuk wrapper `viewOnceMessageV2Extension` dan `futureProofMessage`.
 *
 * Privasi: di grup, hasil bukaan dikirim ke DM pengirim. Tambahkan "here"
 * bila memang ingin mengirimnya ke chat grup. Admin grup juga bisa menyalakan
 * mode otomatis dengan `.rvo auto on` (default mati).
 */
const { downloadMedia, sendMedia, mediaInfo, isDownloadableMedia, isViewOnce } = require('../../lib/wa/viewOnce');
const messageStore = require('../../lib/core/messageStore');
const { logWarn } = require('../../lib/core/logger');

const ON = ['on', 'aktif', 'nyala', '1', 'true'];
const OFF = ['off', 'mati', '0', 'false'];

module.exports = {
    name: 'RVO — Buka View Once',
    command: ['rvo', 'rvo2', 'readviewonce', 'readvo', 'ungkap'],
    category: 'tools',
    description: 'Buka media sekali lihat (view-once) terbaru: foto, video, voice note, PTV, dokumen',
    usage: '.rvo (reply media) • .rvo here • .rvo auto on|off • .rvo status',
    limit: 0,

    async execute(sock, m, ctx) {
        const { args, quoted, from, sender, isGroup, group, db, prefix, reply, isAdmin, isOwner, pushname } = ctx;
        const sub = String(args[0] || '').toLowerCase();
        const groupAdmin = isAdmin || isOwner;

        /* ── mode otomatis per grup ── */
        if (sub === 'auto' || sub === 'status') {
            if (!isGroup || !group) return await reply(`Mode otomatis hanya tersedia di grup.\nGunakan *${prefix}rvo* sambil reply media.`);
            if (sub === 'auto') {
                if (!groupAdmin) return await reply('Hanya admin grup yang boleh mengubah mode otomatis.');
                const arg = String(args[1] || '').toLowerCase();
                if (![...ON, ...OFF].includes(arg)) return await reply(`Format: *${prefix}rvo auto on|off*\nStatus sekarang: *${group.settings.antiviewonce ? 'ON' : 'OFF'}*`);
                group.settings.antiviewonce = ON.includes(arg);
                db.markDirty();
                return await reply(`🔓 *RVO otomatis ${group.settings.antiviewonce ? 'AKTIF' : 'MATI'}*\n${group.settings.antiviewonce ? 'Setiap view-once baru akan dibuka ke grup ini.' : 'View-once hanya dibuka lewat perintah manual.'}`);
            }
            return await reply(`🔓 *RVO otomatis:* ${group.settings.antiviewonce ? 'ON' : 'OFF'}\nUbah: *${prefix}rvo auto on|off*`);
        }

        /* ── buka media manual ── */
        // Bisa dari pesan view-once itu sendiri (caption `.rvo`) ATAU reply.
        const current = mediaInfo(m?.message);
        const quotedSource = quoted || m.quoted;
        let source = current.field ? m : quotedSource;

        // WhatsApp sering mengirim quoted view-once tanpa directPath/mediaKey
        // (di-redact). Ambil pesan asli dari cache berdasarkan stanza id.
        if (!isDownloadableMedia(source) && isViewOnce(source?.message || source)) {
            // Cocokkan HANYA berdasarkan stanza id. Jangan pakai "view-once
            // terakhir di chat" karena bisa membuka media milik orang lain.
            const id = quoted?.id || m?.quoted?.key?.id || m?.quoted?.id;
            const saved = id ? messageStore.get(id) : null;
            if (saved && isDownloadableMedia(saved)) source = saved;
        }
        if (!source) {
            return await reply([
                `*🔓 RVO — BUKA VIEW ONCE*`,
                ``,
                `Cara pakai:`,
                `• Kirim media *sekali lihat* dengan caption *${prefix}rvo*`,
                `• Atau reply media view-once dengan *${prefix}rvo*`,
                `• *${prefix}rvo here* — kirim juga ke chat ini (bukan DM)`,
                `• *${prefix}rvo auto on|off* — buka otomatis (admin grup)`
            ].join('\n'));
        }

        if (!isDownloadableMedia(source)) {
            const quotedId = quoted?.id || m?.quoted?.key?.id || m?.quoted?.id;
            const diag = mediaInfo(source?.message || source);
            const key = diag.media?.mediaKey;
            logWarn('RVO', `tidak bisa unduh: quoted=${quotedId || '-'} field=${diag.field || '-'} directPath=${Boolean(diag.media?.directPath)} mediaKey=${key ? (key.constructor?.name || 'ada') : 'none'} viewOnce=${isViewOnce(source?.message || source)} unavailable=${messageStore.isUnavailable(quotedId)} cache=${JSON.stringify(messageStore.stats())}`);
            if (messageStore.isUnavailable(quotedId)) {
                // Placeholder baru tiba — media asli diminta ulang dari perangkat
                // primary secara async. Tunggu sebentar sebelum menyerah.
                await reply('⏳ *Menunggu media view-once dari WhatsApp...*');
                const recovered = await messageStore.waitForViewOnce(quotedId, 15000);
                if (!recovered || !isDownloadableMedia(recovered)) {
                    return await reply([
                        `❌ *Media view-once tidak dikirim ulang oleh WhatsApp.*`,
                        ``,
                        `Bot hanya menerima placeholder tanpa file/kunci media (bukan karena ukuran atau server).`,
                        `Ini terjadi bila HP utama akun bot offline atau WhatsApp menolak mengirim ulang.`,
                        ``,
                        `Minta pengirim mengirim ulang sebagai *foto/video biasa* atau *dokumen*.`
                    ].join('\n'));
                }
                source = recovered;
            } else {
                return await reply([
                    `❌ *Media view-once ini tidak bisa diunduh.*`,
                    ``,
                    `WhatsApp tidak menyertakan kunci media pada pesan yang di-reply (di-redact).`,
                    `Kirim ulang view-once dengan caption *${prefix}rvo* agar bot menerima media aslinya,`,
                    `atau minta pengirim mengirim ulang medianya.`
                ].join('\n'));
            }
        }

        let data;
        try {
            data = await downloadMedia(source);
        } catch (err) {
            const reason = err?.code === 'NO_VIEW_ONCE_MEDIA'
                ? 'Pesan itu tidak berisi media yang bisa dibuka.'
                : `Gagal mengunduh media: ${err?.message || err}`;
            return await reply(`❌ ${reason}`);
        }

        const here = !isGroup || ['here', 'sini', 'chat', 'all', 'grup'].includes(sub) || args.includes('--here');
        let target = from;
        if (!here) {
            try { target = await ctx.toJid(sender); } catch { target = sender; }
        }

        const kindLabel = data.kind === 'voice' ? 'voice note' : data.viewOnce ? 'view once' : data.kind;
        const caption = `🔓 *RVO* • ${kindLabel}\nDari: ${pushname || sender}${isGroup ? `\nGrup: ${ctx.groupName || 'ini'}` : ''}`;

        try {
            await sendMedia(sock, target, data, { caption, quoted: here ? m : null });
        } catch (err) {
            if (!here) {
                try {
                    await sendMedia(sock, from, data, { caption, quoted: m });
                    return await reply(`⚠️ DM gagal (${err?.message || err}); hasil dikirim ke chat ini.`);
                } catch (fallbackErr) {
                    return await reply(`❌ Gagal mengirim media: ${fallbackErr?.message || fallbackErr}`);
                }
            }
            return await reply(`❌ Gagal mengirim media: ${err?.message || err}`);
        }

        if (!here) await reply(`✅ Media ${kindLabel} dikirim ke DM kamu.`);
    }
};
