const state = require('../../lib/roleplay/state');
const view = require('../../lib/roleplay/view');

const MEMORY_LIMIT = 5;

function dateText(ts) {
    if (!ts) return '-';
    try {
        return new Date(ts).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
        return '-';
    }
}

function lineOf(memory) {
    return [
        memory.place ? `📍 ${memory.place}` : '',
        memory.topic ? `💬 ${memory.topic}` : '',
        memory.activity ? `🎯 ${memory.activity}` : '',
        memory.moment ? `✨ ${memory.moment}` : '',
        memory.closing ? `💞 ${memory.closing}` : ''
    ].filter(Boolean).join('\n   ');
}

function albumText(partner, label, prefix, config, { index = 0, total = 1 } = {}) {
    const memories = Array.isArray(partner.memories) ? partner.memories.slice(0, MEMORY_LIMIT) : [];
    const maxTrust = state.maxTrustOf(config);
    const trust = state.trustOf(partner, config);
    const head =
        `📸 *ALBUM KENANGAN ${label}*\n` +
        `━━━━━━━━━━━━━━\n` +
        `💞 ${partner.name}\n` +
        `🎌 ${partner.animeTitle || '-'}\n` +
        (total > 1 ? `💍 Harem: ${index + 1}/${total}\n` : '') +
        `💗 Trust: ${trust}/${maxTrust} ${state.trustBar(trust, maxTrust)}\n` +
        (partner.married ? `💍 Status: Menikah\n` : '') +
        `\n`;

    if (!memories.length) {
        return head +
            `Belum ada kenangan yang tersimpan.\n\n` +
            `Ajak ${partner.name} berkencan dulu: *${prefix}${label === 'HUSBU' ? 'kencani' : 'kencan'}*`;
    }

    const body = memories.map((memory, i) => {
        const score = Number(memory.score) || 0;
        const hearts = score >= 5 ? '💞💞💞' : score >= 3 ? '💞💞' : '💞';
        return `*${i + 1}. ${dateText(memory.at)}* ${hearts}\n   ${lineOf(memory)}`;
    }).join('\n\n');

    const last = memories[0];
    const lastText = last?.line ? `\n\n_"${last.line}"_\n_— ${partner.name}_` : '';
    return head + body + lastText + `\n\n_Kencan lagi: *${prefix}${label === 'HUSBU' ? 'kencani' : 'kencan'}*_`;
}

module.exports = {
    name: 'Album Kenangan Roleplay',
    command: ['kenangan', 'albumkenangan', 'memori'],
    category: 'roleplay',
    description: 'Lihat kenangan kencan bersama waifu/husbu',
    usage: '.kenangan [nomor|nama]',
    limit: 0,
    async execute(sock, m, { args, prefix, user, isOwner, config, db, reply }) {
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');
        if (!user) return await reply('❌ Data user tidak tersedia.');

        const first = String(args[0] || '').trim();
        const slotArg = first.toLowerCase() === 'husbu' ? 'husbu' : first.toLowerCase() === 'waifu' ? 'waifu' : '';
        const selector = slotArg ? String(args[1] || '').trim() : first;
        const slot = slotArg || state.slotForUser(user);
        const genderAccess = state.slotAccessError(user, slot, prefix);
        if (genderAccess) return await reply(genderAccess);

        const label = slot === 'husbu' ? 'HUSBU' : 'WAIFU';
        const partners = state.partnersOf(user, slot);

        if (!partners.length) {
            return await reply(
                `📸 Kamu belum punya ${label.toLowerCase()} yang punya album kenangan.\n\n` +
                `Lamar dulu: *${prefix}${slot === 'husbu' ? 'lamarhusbu' : 'lamarwaifu'} <nama|#id>*\n` +
                `Lihat katalog: *${prefix}${slot === 'husbu' ? 'husbulist' : 'waifulist'}*`
            );
        }

        let partner = null;
        if (partners.length === 1) {
            partner = partners[0];
        } else {
            if (!selector) {
                const lines = partners.map((item, i) => `${i + 1}. *${item.name}* (♥${state.trustOf(item, config)})`).join('\n');
                return await reply(
                    `📸 *PILIH ${label}* (${partners.length}/${state.maxPartners(user, config, isOwner)})\n` +
                    `━━━━━━━━━━━━━━\n\n${lines}\n\n` +
                    `Lihat album: *${prefix}kenangan <nomor|nama>*`
                );
            }
            partner = state.findPartner(user, slot, selector);
            if (!partner) {
                const lines = partners.map((item, i) => `${i + 1}. *${item.name}* (♥${state.trustOf(item, config)})`).join('\n');
                return await reply(
                    `❌ Pasangan _"${selector}"_ tidak ditemukan di daftar ${label.toLowerCase()}mu.\n\n` +
                    `${lines}\n\n` +
                    `Lihat album: *${prefix}kenangan <nomor|nama>*`
                );
            }
        }

        const index = partners.findIndex((item) => String(item.id) === String(partner.id));
        const mismatch = state.partnerGenderMismatch(partner, slot);
        if (mismatch) {
            state.removePartner(user, slot, partner.id);
            db.markDirty();
            return await reply(`💔 *${partner.name}* dilepas karena data gendernya tidak sesuai dengan ${label.toLowerCase()}mu.`);
        }

        const caption = albumText(partner, label, prefix, config, { index, total: partners.length });
        return await view.sendCard(sock, m, reply, { image: partner.image || '', caption });
    }
};
