const state = require('../../lib/roleplay/state');
const { renderHaremCard } = require('../../lib/roleplay/haremCard');
const { button } = require('../../lib/wa/rich');
const { logWarn } = require('../../lib/core/logger');
const A = require('../../lib/core/aurora');

function listLines(partners, config, primary) {
    return partners.map((partner, i) => {
        const level = state.relationLevel(partner, config);
        const mood = state.moodOf(partner);
        return `${i + 1}. *${partner.name}* (♥${state.trustOf(partner, config)}) • ${level.name} • ${mood.emoji} ${mood.label}${primary && String(partner.id) === String(primary.id) ? ' ⭐ utama' : ''}${partner.married ? ' 💍 menikah' : ''}`;
    }).join('\n');
}

module.exports = {
    name: 'Harem Roleplay',
    command: ['harem', 'haremku'],
    category: 'roleplay',
    description: 'Dashboard semua waifu/husbu dan atur pasangan utama (Premium bisa harem)',
    usage: '.harem • .harem utama <nomor|nama>',
    limit: 0,
    async execute(sock, m, { from, args, prefix, user, isOwner, pushname, config, db, reply }) {
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');
        if (!user) return await reply('❌ Data user tidak tersedia.');

        const genderAccess = state.genderAccessError(user, prefix);
        if (genderAccess) return await reply(genderAccess);

        const slot = state.slotForUser(user);
        const label = slot === 'husbu' ? 'HUSBU' : 'WAIFU';
        const emoji = slot === 'husbu' ? '💙' : '💘';
        const partners = state.partnersOf(user, slot);
        const maxPartners = state.maxPartners(user, config, isOwner);
        const primary = state.primaryPartner(user, slot);

        if (!partners.length) {
            return await reply(
                `${emoji} *HAREM ${label}* masih kosong.\n\n` +
                `Cari karakter: *${prefix}${slot === 'husbu' ? 'husbulist' : 'waifulist'}*\n` +
                `Lamar: *${prefix}${slot === 'husbu' ? 'lamarhusbu' : 'lamarwaifu'} <nama|#id>*\n\n` +
                `_${state.canHarem(user, isOwner) ? `Premium aktif • batas harem ${maxPartners}` : `User biasa: 1 pasangan. Premium bisa sampai ${cfg.haremMax} pasangan.`}_`
            );
        }

        const sub = String(args[0] || '').toLowerCase();
        if (['utama', 'main', 'set', 'pilih'].includes(sub)) {
            const selector = String(args[1] || '').trim();
            if (!selector) {
                return await reply(
                    `⭐ *PILIH PASANGAN UTAMA*\n` +
                    `━━━━━━━━━━━━━━\n\n` +
                    `${listLines(partners, config, primary)}\n\n` +
                    `Ketik: *${prefix}harem utama <nomor|nama>*`
                );
            }
            const target = state.findPartner(user, slot, selector);
            if (!target) {
                return await reply(`❌ Pasangan _"${selector}"_ tidak ditemukan.\n\n${listLines(partners, config, primary)}`);
            }
            state.setPrimaryPartner(user, slot, target.id);
            db.markDirty();
            return await reply(
                `⭐ *${target.name}* sekarang menjadi ${label.toLowerCase()} utama.\n` +
                `Kartu profil kamu akan menampilkan pasangan ini.\n\n` +
                `Lihat halaman: *${prefix}${slot === 'husbu' ? 'husbuku' : 'waifuku'} ${target.id}*`
            );
        }

        const displayMax = Math.max(partners.length, maxPartners);
        const chatJid = m?.key?.remoteJid || m?.chat || from;
        const playerName = user.regName || pushname || user.name || 'Kamu';
        const caption =
            `💞 *HAREM ${label}* (${partners.length}/${displayMax})\n` +
            `━━━━━━━━━━━━━━\n` +
            `${listLines(partners, config, primary)}\n\n` +
            `⭐ Utama: *${primary?.name || '-'}*\n` +
            `_Utama: ${prefix}harem utama <nomor|nama>_\n` +
            `_Kartu: ${prefix}${slot === 'husbu' ? 'husbuku' : 'waifuku'} <nomor|nama>_\n` +
            `_Kencan: ${prefix}${slot === 'husbu' ? 'kencani' : 'kencan'} <nomor|nama>_\n` +
            `_Putus: ${prefix}putus${slot} <nomor|nama|all>_`;

        const mediaOk = sock.mediaOk ? sock.mediaOk() : true;
        if (mediaOk && A.loadCanvas()) {
            try {
                const png = await renderHaremCard({ slot, partners, primaryId: primary?.id, maxPartners: displayMax, config, playerName });
                const buttons = [
                    button.quick('🔄 Refresh', `${prefix}harem`),
                    button.quick('📅 Anniversary', `${prefix}anniversary`)
                ];
                try {
                    return void await sock.sendUniversalButton(chatJid, {
                        title: `${emoji} HAREM ${label}`,
                        body: caption,
                        footer: config.footerText,
                        image: png,
                        requireMedia: true,
                        fallback: false
                    }, buttons, m);
                } catch (err) {
                    logWarn('ROLEPLAY', `Tombol+gambar harem gagal (${err.message}), kirim gambar biasa`);
                }
                try {
                    return void await sock.sendMessage(chatJid, { image: png, caption }, { quoted: m });
                } catch (err) {
                    logWarn('ROLEPLAY', `Kirim gambar harem gagal (${err.message}), kirim teks`);
                }
            } catch (err) {
                logWarn('ROLEPLAY', `Canvas harem gagal (${err.message}), kirim teks`);
            }
        }

        return await reply(caption);
    }
};
