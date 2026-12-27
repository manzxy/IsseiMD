/**
 * Plugin: Auto Update Anime
 *
 * Mengatur layanan yang memantau episode anime baru lalu mengirimnya otomatis
 * ke channel WhatsApp. Channel diatur dengan .setch <link saluran>.
 *
 *   .animeupdate              status + bantuan
 *   .animeupdate on|off       aktif / matikan
 *   .animeupdate interval 30  cek tiap 30 menit (5–1440)
 *   .animeupdate now          cek sekarang
 *   .animeupdate test         kirim 1 contoh ke channel
 *   .animeupdate reset        hapus riwayat pantauan (baseline ulang)
 */
const config = require('../../config');
const upd = require('../../lib/services/animeUpdates');

function fmtTime(ms) {
    if (!ms) return '-';
    try {
        return new Date(ms).toLocaleString('id-ID', { timeZone: config.timezone, dateStyle: 'medium', timeStyle: 'short' });
    } catch { return new Date(ms).toISOString(); }
}

function statusText(prefix) {
    const s = upd.status();
    return (
        `🤖 *AUTO UPDATE ANIME*\n\n` +
        `Status   : *${s.enabled ? 'AKTIF' : 'MATI'}*\n` +
        `Interval : *${s.intervalMin} menit*\n` +
        `Channel  : ${s.channel ? `\`${s.channel}\`` : '_belum diatur_ (pakai .setch)'}\n` +
        `Terpantau: *${s.tracked}* anime\n` +
        `Terakhir : ${fmtTime(s.lastCheck)}\n` +
        `Baseline : ${s.seeded ? 'sudah' : 'belum (cek pertama tidak mengirim)'}\n\n` +
        `*Perintah:*\n` +
        `• \`${prefix}animeupdate on|off\`\n` +
        `• \`${prefix}animeupdate interval <menit>\`\n` +
        `• \`${prefix}animeupdate now\`\n` +
        `• \`${prefix}animeupdate test\`\n` +
        `• \`${prefix}animeupdate reset\``
    );
}

module.exports = {
    name: 'Auto Update Anime',
    command: ['animeupdate', 'autoupdateanime', 'animeauto'],
    category: 'owner',
    rootOwner: true,
    limit: 0,
    description: 'Kirim otomatis update episode anime ke channel WhatsApp',
    usage: '.animeupdate [on|off|interval <menit>|now|test|reset]',

    async execute(sock, m, { args, reply, prefix }) {
        const sub = String(args[0] || '').toLowerCase();
        const p = prefix || '.';

        if (sub === 'on' || sub === 'off') {
            const s = upd.setEnabled(sub === 'on');
            if (s.enabled && !s.channel) {
                return reply(`✅ Auto update *AKTIF*, tapi channel belum diatur.\nAtur dulu: \`${p}setch <link saluran>\``);
            }
            return reply(`✅ Auto update anime *${s.enabled ? 'AKTIF' : 'MATI'}*.\nInterval ${s.intervalMin} menit.`);
        }

        if (sub === 'interval') {
            try {
                const s = upd.setIntervalMin(args[1]);
                return reply(`⏱️ Interval pengecekan diatur ke *${s.intervalMin} menit*.`);
            } catch (err) {
                return reply(`❌ ${err.message}`);
            }
        }

        if (sub === 'now' || sub === 'check') {
            try {
                const r = await upd.check({ force: true });
                if (r.skipped) return reply(`⏳ ${r.skipped}`);
                if (r.seeded) return reply(`📌 Baseline dibuat dari *${r.checked}* anime. Update berikutnya akan dikirim otomatis.`);
                const list = (r.sentTitles || []).map((t) => `• ${t}`).join('\n');
                return reply(
                    `🔍 Dicek *${r.checked}* anime.\n` +
                    `Ditemukan *${r.found}* update, terkirim *${r.sent}*.` +
                    (list ? `\n\n${list}` : '')
                );
            } catch (err) {
                return reply(`❌ Gagal mengecek: ${err.message}`);
            }
        }

        if (sub === 'test') {
            try {
                const item = await upd.sendTest();
                return reply(`✅ Contoh update *${item.title}* (ep ${item.currentEpisode}) dikirim ke channel.`);
            } catch (err) {
                return reply(`❌ ${err.message}`);
            }
        }

        if (sub === 'reset') {
            const s = upd.resetSeen();
            return reply(`🧹 Riwayat pantauan dihapus (${s.tracked} entri). Pengecekan berikutnya membuat baseline baru.`);
        }

        return reply(statusText(p));
    }
};
