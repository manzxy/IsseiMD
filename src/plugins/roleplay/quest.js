const state = require('../../lib/roleplay/state');
const quest = require('../../lib/roleplay/quest');
const { fmt } = require('../../lib/data/economy');
const { button } = require('../../lib/wa/rich');

function progressList(partners, config, user, slot) {
    const mainId = String(user?.roleplay?.main?.[slot] || '');
    return partners.map((partner, i) => {
        const st = quest.status(partner);
        return `${i + 1}. *${partner.name}* (♥${state.trustOf(partner, config)}) • Misi ${st.done}/${st.total}${String(partner.id) === mainId ? ' ⭐ utama' : ''}`;
    }).join('\n');
}

module.exports = {
    name: 'Misi Harian Roleplay',
    command: ['quest', 'misi', 'dailyquest'],
    category: 'roleplay',
    description: 'Misi harian pasangan: ngobrol, beri hadiah, kencan/tantangan → bonus trust, EXP, Rupiah',
    usage: '.quest [nomor|nama]',
    limit: 0,
    async execute(sock, m, ctx) {
        const { from, args, prefix, user, isOwner, config, db, reply } = ctx;
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');
        if (!user) return await reply('❌ Data user tidak tersedia.');

        const genderAccess = state.genderAccessError(user, prefix);
        if (genderAccess) return await reply(genderAccess);

        const slot = state.slotForUser(user);
        const label = slot === 'husbu' ? 'HUSBU' : 'WAIFU';
        const emoji = slot === 'husbu' ? '💙' : '💘';
        const partners = state.partnersOf(user, slot);

        if (!partners.length) {
            return await reply(
                `${emoji} Kamu belum memiliki ${label.toLowerCase()} untuk menjalankan misi harian.\n\n` +
                `Lamar dulu: *${prefix}${slot === 'husbu' ? 'lamarhusbu' : 'lamarwaifu'} <nama|#id>*\n` +
                `Lihat katalog: *${prefix}${slot === 'husbu' ? 'husbulist' : 'waifulist'}*`
            );
        }

        let partner = null;
        if (partners.length === 1) {
            partner = partners[0];
        } else {
            const selector = String(args[0] || '').trim();
            if (!selector) {
                return await reply(
                    `🎯 *PILIH ${label} UNTUK MISI HARIAN* (${partners.length}/${state.maxPartners(user, config, isOwner)})\n` +
                    `━━━━━━━━━━━━━━\n\n` +
                    `${progressList(partners, config, user, slot)}\n\n` +
                    `Ketik: *${prefix}quest <nomor|nama>*`
                );
            }
            partner = state.findPartner(user, slot, selector);
            if (!partner) {
                return await reply(
                    `❌ Pasangan _"${selector}"_ tidak ditemukan.\n\n` +
                    `${progressList(partners, config, user, slot)}`
                );
            }
        }

        let st = quest.status(partner);
        let reward = null;
        if (st.completed && !st.claimed) {
            reward = quest.claim(user, partner, config);
            db.markDirty();
            st = quest.status(partner);
        }

        const trustNow = state.trustOf(partner, config);
        const body =
            `🎯 *MISI HARIAN ${label}*\n` +
            `━━━━━━━━━━━━━━\n` +
            `👤 Pasangan : *${partner.name}*\n` +
            `📅 Tanggal  : ${st.date}\n` +
            `💞 Trust    : ${trustNow}/${cfg.maxTrust}\n\n` +
            `${st.progress.chat ? '✅' : '⬜'} *Ajak ngobrol*\n` +
            `   _${prefix}obrol ${partner.id} atau ${prefix}sayang ${partner.id}_\n` +
            `${st.progress.gift ? '✅' : '⬜'} *Beri hadiah*\n` +
            `   _${prefix}kasihhadiah <1-3|nama> ${partner.id}_\n` +
            `${st.progress.date ? '✅' : '⬜'} *Kencan / tantangan*\n` +
            `   _${prefix}kencan ${partner.id} atau ${prefix}tantangan ${partner.id}_\n\n` +
            `📊 Progress : *${st.done}/${st.total}*\n` +
            `🎁 Bonus    : +${quest.BONUS.trust} trust • +${quest.BONUS.exp} EXP • +Rp${fmt(quest.BONUS.money)}\n` +
            (reward
                ? `🎉 *Bonus misi harian diklaim!*\n+${reward.trust} trust • +${reward.exp} EXP • +Rp${fmt(reward.money)}`
                : st.claimed
                    ? `✅ Bonus hari ini sudah diklaim.`
                    : st.completed
                        ? `🎉 Semua misi selesai! Bonus siap diklaim.`
                        : `_Selesaikan 3 misi untuk mendapatkan bonus._`);

        const buttons = [
            button.quick('🔄 Refresh', `${prefix}quest ${partner.id}`),
            button.quick('💬 Ngobrol', `${prefix}obrol ${partner.id}`),
            button.quick('🎁 Hadiah', `${prefix}kasihhadiah`)
        ];
        try {
            return void await sock.sendUniversalButton(from, {
                title: `🎯 MISI HARIAN ${label}`,
                body,
                footer: config.footerText
            }, buttons, m);
        } catch {
            return await reply(body);
        }
    }
};
