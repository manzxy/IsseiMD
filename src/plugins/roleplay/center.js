const state = require('../../lib/roleplay/state');
const { button } = require('../../lib/wa/rich');

function lines(partners, config, primary) {
    return partners.map((partner, i) => {
        const level = state.relationLevel(partner, config);
        const mood = state.moodOf(partner);
        return `${i + 1}. *${partner.name}* (♥${state.trustOf(partner, config)}) • ${level.name} • ${mood.emoji} ${mood.label}${primary && String(partner.id) === String(primary.id) ? ' ⭐ utama' : ''}`;
    }).join('\n');
}

module.exports = {
    name: 'Roleplay Center',
    command: ['roleplay', 'rp', 'rpmenu'],
    category: 'roleplay',
    description: 'Menu panduan roleplay sesuai gender',
    usage: '.rp',
    limit: 0,
    async execute(sock, m, { from, prefix, user, isOwner, pushname, config, reply }) {
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');
        if (!user) return await reply('❌ Data user tidak tersedia.');

        const genderAccess = state.genderAccessError(user, prefix);
        if (genderAccess) return await reply(
            `${genderAccess}\n\n` +
            `_Contoh: ${prefix}daftar Budi.17.L atau ${prefix}daftar Siti.17.P_`
        );

        const slot = state.slotForUser(user);
        const isHusbu = slot === 'husbu';
        const label = isHusbu ? 'HUSBU' : 'WAIFU';
        const emoji = isHusbu ? '💙' : '💘';
        const partners = state.partnersOf(user, slot);
        const primary = state.primaryPartner(user, slot);
        const maxPartners = state.maxPartners(user, config, isOwner);
        const level = primary ? state.relationLevel(primary, config) : null;
        const mood = primary ? state.moodOf(primary) : null;
        const playerName = user.regName || pushname || user.name || 'Kamu';

        const listCommand = isHusbu ? 'husbulist' : 'waifulist';
        const claimCommand = isHusbu ? 'lamarhusbu' : 'lamarwaifu';
        const infoCommand = isHusbu ? 'husbuku' : 'waifuku';
        const breakCommand = isHusbu ? 'putushusbu' : 'putuswaifu';
        const dateCommand = isHusbu ? 'kencani' : 'kencan';

        const body =
            `💞 *ROLEPLAY CENTER*\n` +
            `━━━━━━━━━━━━━━\n` +
            `👤 Nama  : *${playerName}*\n` +
            `⚧ Gender : *${state.genderLabel(user.gender)}* → ${emoji} *${label}*\n` +
            `💍 Pasangan: *${partners.length}/${Math.max(maxPartners, partners.length)}*${state.canHarem(user, isOwner) ? ' (Premium)' : ''}\n` +
            (primary
                ? `⭐ Utama  : *${primary.name}* • ${level.name} • ${mood.emoji} ${mood.label}\n`
                : `_Belum punya ${label.toLowerCase()}._\n`) +
            (partners.length > 1 ? `\n${lines(partners, config, primary)}\n` : '') +
            `\n*KATALOG & LAMAR*\n` +
            `• \`${prefix}${listCommand}\` — daftar ${label.toLowerCase()}\n` +
            `• \`${prefix}cari${isHusbu ? 'husbu' : 'waifu'} <nama>\` — cari karakter\n` +
            `• \`${prefix}${claimCommand} <nama|#id>\` — lamar\n\n` +
            `*PASANGAN & HAREM*\n` +
            `• \`${prefix}${infoCommand} [nomor|nama]\` — kartu ${label.toLowerCase()}\n` +
            `• \`${prefix}harem\` — dashboard semua pasangan\n` +
            `• \`${prefix}harem utama <nomor|nama>\` — pilih pasangan utama\n` +
            `• \`${prefix}${breakCommand} <nomor|nama|all>\` — putus\n\n` +
            `*INTERAKSI*\n` +
            `• \`${prefix}${dateCommand} [nomor|nama]\` — kencan 5 tahap\n` +
            `• \`${prefix}sayang [nomor|nama]\` — interaksi harian + streak\n` +
            `• \`${prefix}obrol\` — mode ngobrol bebas (AI/fallback)\n` +
            `• \`${prefix}tantangan [nomor|nama]\` — skenario pilihan\n` +
            `• \`${prefix}anniversary [nomor|nama]\` — cek/klaim anniversary\n` +
            `• \`${prefix}kasihhadiah <1-3|nama> [nomor|nama]\` — beri hadiah\n` +
            `• \`${prefix}kenangan [nomor|nama]\` — album kenangan\n` +
            `• \`${prefix}nikah [nomor|nama]\` — menikah (trust ≥100)\n` +
            `• \`${prefix}quest [nomor|nama]\` — misi harian\n\n` +
            `_Semua menu menyesuaikan gender akunmu. Ketik *${prefix}ceksn* untuk melihat SN._`;

        const buttons = [
            button.quick(`💘 Katalog`, `${prefix}${listCommand}`),
            button.quick('💞 Harem', `${prefix}harem`),
            button.quick('🎯 Quest', `${prefix}quest`)
        ];
        try {
            return void await sock.sendUniversalButton(from, {
                title: '💞 ROLEPLAY CENTER',
                body,
                footer: config.footerText
            }, buttons, m);
        } catch {
            return await reply(body);
        }
    }
};
