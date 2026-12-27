const config = require('../../config');
const gh = require('../../lib/services/githubUpdate');

function fmtTime(ms) {
    if (!ms) return '-';
    try {
        return new Date(ms).toLocaleString('id-ID', { timeZone: config.timezone, dateStyle: 'medium', timeStyle: 'short' });
    } catch {
        return new Date(ms).toISOString();
    }
}

function statusText(prefix) {
    const s = gh.status();
    return (
        `🐙 *GITHUB CHANNEL NOTIFY*\n` +
        `━━━━━━━━━━━━━━\n` +
        `Status   : *${s.enabled ? 'AKTIF' : 'MATI'}*\n` +
        `Repo     : ${s.repo ? `*${s.repo}*` : '_belum diatur_'}\n` +
        `Branch   : *${s.branch}*\n` +
        `Interval : *${s.intervalSec} detik*\n` +
        `Channel  : ${s.channel ? `\`${s.channel}\`` : '_belum diatur_ (pakai .setch)'}\n` +
        `Token    : ${s.tokenConfigured ? 'terbaca dari env' : 'tidak ada (public API)'}\n` +
        `Baseline : ${s.empty ? 'repo kosong' : s.seeded ? `sudah (${String(s.lastSha || '').slice(0, 7)})` : 'belum'}\n` +
        `Terakhir : ${fmtTime(s.lastCheck)}\n` +
        `Update   : ${fmtTime(s.lastUpdate)}\n\n` +
        `*Perintah:*\n` +
        `• \`${prefix}github <owner/repo> [branch]\`\n` +
        `• \`${prefix}github on\` / \`${prefix}github off\`\n` +
        `• \`${prefix}github interval <detik>\` (5–3600)\n` +
        `• \`${prefix}github realtime\` — cek tiap 15 detik\n` +
        `• \`${prefix}github now\` — cek sekarang\n` +
        `• \`${prefix}github test\` — kirim contoh ke channel\n` +
        `• \`${prefix}github reset\` — hapus baseline\n` +
        `• \`${prefix}setch <link saluran>\` — atur channel`
    );
}

module.exports = {
    name: 'Notifikasi GitHub',
    command: ['github', 'githubnotify', 'ghnotify', 'githubupdate'],
    category: 'owner',
    rootOwner: true,
    limit: 0,
    description: 'Kirim notifikasi ke channel WhatsApp ketika repo GitHub ada commit baru',
    usage: '.github [owner/repo [branch]|on|off|interval <detik>|realtime|now|test|reset]',
    async execute(sock, m, { args, text, prefix, reply }) {
        const sub = String(args[0] || '').toLowerCase();

        if (sub === 'on' || sub === 'off') {
            const s = gh.setEnabled(sub === 'on');
            if (s.enabled && !s.repo) return await reply(`✅ Notifikasi GitHub *AKTIF*, tapi repo belum diatur.\nSet dulu: \`${prefix}github <owner/repo> [branch]\``);
            if (s.enabled && !s.channel) return await reply(`✅ Notifikasi GitHub *AKTIF*, tapi channel belum diatur.\nAtur dulu: \`${prefix}setch <link saluran>\``);
            return await reply(`✅ Notifikasi GitHub *${s.enabled ? 'AKTIF' : 'MATI'}*.\nRepo: *${s.repo || '-'}* • Branch: *${s.branch}*`);
        }

        if (sub === 'interval') {
            try {
                const s = gh.setIntervalSec(args[1]);
                return await reply(`⏱️ Interval pengecekan GitHub diatur ke *${s.intervalSec} detik*.`);
            } catch (err) {
                return await reply(`❌ ${err.message}`);
            }
        }

        if (sub === 'realtime' || sub === 'fast') {
            try {
                const s = gh.setIntervalSec(15);
                return await reply(`⚡ Mode realtime aktif: cek GitHub setiap *${s.intervalSec} detik*.`);
            } catch (err) {
                return await reply(`❌ ${err.message}`);
            }
        }

        if (sub === 'now' || sub === 'check') {
            try {
                const r = await gh.check({ force: true });
                if (r.empty) return await reply(`📭 Repo *${gh.status().repo}* masih kosong (belum ada commit).\nCommit pertama nanti akan dikirim ke channel.`);
                if (r.seeded) return await reply(`📌 Baseline GitHub dibuat pada commit *${String(r.sha).slice(0, 7)}*.\nCommit berikutnya akan dikirim ke channel.`);
                if (r.unchanged) return await reply(`✅ Tidak ada commit baru.\nCommit terakhir: *${String(r.sha).slice(0, 7)}*`);
                return await reply(`🚀 *${r.found || 1} commit baru* terkirim ke channel.\nCommit: *${String(r.sha).slice(0, 7)}*\n${r.url || ''}\n\nCek juga: \`${prefix}github test\` untuk mengirim contoh.`);
            } catch (err) {
                return await reply(`❌ Gagal mengecek GitHub: ${err.message}`);
            }
        }

        if (sub === 'test') {
            try {
                const r = await gh.sendTest();
                return await reply(`✅ Contoh notifikasi dikirim ke channel untuk commit *${String(r.sha).slice(0, 7)}*.`);
            } catch (err) {
                return await reply(`❌ Gagal mengirim test: ${err.message}`);
            }
        }

        if (sub === 'reset') {
            const s = gh.reset();
            return await reply(`🧹 Baseline GitHub dihapus. Cek berikutnya akan membuat baseline baru.\nRepo: *${s.repo || '-'}*`);
        }

        if (!sub) return await reply(statusText(prefix));

        const rawRepo = args[0] || text;
        const branch = args[1] || '';
        try {
            const s = gh.setRepo(rawRepo, branch);
            return await reply(
                `✅ Repo GitHub disimpan:\n` +
                `📦 *${s.repo}*\n` +
                `🌿 Branch: *${s.branch}*\n\n` +
                `Langkah berikutnya:\n` +
                `• \`${prefix}github on\` untuk mengaktifkan\n` +
                `• \`${prefix}github now\` untuk membuat baseline\n` +
                (s.channel ? '' : `• Atur channel dulu: \`${prefix}setch <link saluran>\`\n`)
            );
        } catch (err) {
            return await reply(`❌ ${err.message}`);
        }
    }
};
