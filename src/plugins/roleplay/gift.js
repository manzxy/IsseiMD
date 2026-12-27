const state = require('../../lib/roleplay/state');
const view = require('../../lib/roleplay/view');
const { fmt } = require('../../lib/data/economy');
const { button } = require('../../lib/wa/rich');
const quest = require('../../lib/roleplay/quest');

const GIFTS = [
    {
        key: 'bunga',
        label: 'Bunga',
        emoji: '💐',
        price: 200,
        trust: 1,
        line: (name) => `*${name}* menerima buket bunga itu dengan mata berbinar. "Wangi sekali... terima kasih, ya."`
    },
    {
        key: 'cokelat',
        label: 'Cokelat',
        emoji: '🍫',
        price: 500,
        trust: 2,
        line: (name) => `*${name}* membuka kotak cokelat dan langsung mengambil satu. "Manis. Tapi bukan seberapa manis ini," katanya sambil tersenyum.`
    },
    {
        key: 'boneka',
        label: 'Boneka',
        emoji: '🧸',
        price: 1000,
        trust: 3,
        line: (name) => `*${name}* memeluk boneka itu erat. "Aku akan menjaganya. Seperti aku menjaga kenangan kita."`
    }
];

function menu(prefix, cmd, partnerId) {
    return GIFTS.map((gift, i) => button.quick(`${i + 1}. ${gift.emoji} ${gift.label}`, `${prefix}${cmd} ${i + 1} ${partnerId}`));
}

function findGift(raw) {
    const value = String(raw || '').trim().toLowerCase();
    if (!value) return null;
    if (/^\d+$/.test(value)) return GIFTS[Number(value) - 1] || null;
    return GIFTS.find((gift) => gift.key === value || gift.label.toLowerCase() === value) || null;
}

module.exports = {
    name: 'Hadiah Roleplay',
    command: ['kasihhadiah', 'hadiah', 'gift'],
    category: 'roleplay',
    description: 'Beli hadiah untuk menaikkan trust waifu/husbu',
    usage: '.kasihhadiah <1-3|nama> [nomor|nama]',
    limit: 0,
    async execute(sock, m, { args, command, prefix, user, pushname, isOwner, config, db, reply }) {
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');
        if (!user) return await reply('❌ Data user tidak tersedia.');

        const raw = String(args[0] || '').trim();
        let slotArg = '';
        let selector = '';
        if (args[1]) {
            const second = String(args[1]).toLowerCase();
            if (second === 'waifu' || second === 'husbu') slotArg = second;
            else selector = String(args[1]);
        }
        if (args[2] && !selector) selector = String(args[2]);

        const slot = slotArg || state.slotForUser(user);
        const genderAccess = state.slotAccessError(user, slot, prefix);
        if (genderAccess) return await reply(genderAccess);

        const label = slot === 'husbu' ? 'HUSBU' : 'WAIFU';
        const emoji = slot === 'husbu' ? '💙' : '💘';
        const partners = state.partnersOf(user, slot);

        if (!partners.length) {
            return await reply(
                `${emoji} Kamu belum memiliki ${label.toLowerCase()} yang bisa diberi hadiah.\n\n` +
                `Lamar dulu: *${prefix}${slot === 'husbu' ? 'lamarhusbu' : 'lamarwaifu'} <nama|#id>*\n` +
                `Lihat katalog: *${prefix}${slot === 'husbu' ? 'husbulist' : 'waifulist'}*`
            );
        }

        if (partners.length > 1 && !selector) {
            const maxPartners = state.maxPartners(user, config, isOwner);
            const lines = partners.map((item, i) => `${i + 1}. *${item.name}* (♥${state.trustOf(item, config)})`).join('\n');
            return await reply(
                `${emoji} *PILIH ${label}* (${partners.length}/${maxPartners})\n` +
                `━━━━━━━━━━━━━━\n\n${lines}\n\n` +
                `Ketik: *${prefix}${command} ${raw || '<1-3|nama>'} <nomor|nama>*`
            );
        }

        const partner = partners.length === 1
            ? partners[0]
            : state.findPartner(user, slot, selector);
        if (!partner) {
            const lines = partners.map((item, i) => `${i + 1}. *${item.name}* (♥${state.trustOf(item, config)})`).join('\n');
            return await reply(
                `❌ Pasangan _"${selector}"_ tidak ditemukan di daftar ${label.toLowerCase()}mu.\n\n` +
                `${lines}\n\n` +
                `Ketik: *${prefix}${command} <1-3|nama> <nomor|nama>*`
            );
        }

        const partnerIndex = partners.findIndex((item) => String(item.id) === String(partner.id));

        const mismatch = state.partnerGenderMismatch(partner, slot);
        if (mismatch) {
            state.removePartner(user, slot, partner.id);
            db.markDirty();
            return await reply(`💔 *${partner.name}* dilepas karena data gendernya tidak sesuai dengan ${label.toLowerCase()}mu.`);
        }

        const money = Number(user.money) || 0;
        const gift = findGift(raw);
        if (!gift) {
            const lines = GIFTS.map((g, i) => `${i + 1}. ${g.emoji} *${g.label}* — Rp${fmt(g.price)} (+${g.trust} trust)`).join('\n');
            const body =
                `🎁 *TOKO HADIAH*\n` +
                `━━━━━━━━━━━━━━\n` +
                `Pilih hadiah untuk *${partner.name}*:\n\n${lines}\n\n` +
                `💰 Saldo: *Rp${fmt(money)}*\n` +
                `_Ketik: ${prefix}${command} <1-3|nama>${partners.length > 1 ? ' <nomor|nama>' : ''}_`;
            try {
                return await sock.sendUniversalButton(m.key.remoteJid || m.chat, {
                    title: '🎁 PILIH HADIAH',
                    body,
                    footer: config.footerText
                }, menu(prefix, command, partner.id), m);
            } catch {
                return await reply(body);
            }
        }

        if (money < gift.price) {
            return await reply(`❌ Saldo rupiahmu tidak cukup.\nHarga ${gift.emoji} *${gift.label}*: *Rp${fmt(gift.price)}*\nSaldo: *Rp${fmt(money)}*`);
        }

        const moodBefore = state.moodOf(partner);
        const moodBonus = ['kangen', 'bosan', 'ngambek'].includes(moodBefore.key) ? 1 : 0;
        state.touchMood(partner);
        const before = state.trustOf(partner, config);
        const after = Math.min(cfg.maxTrust, before + gift.trust + moodBonus);
        user.money = money - gift.price;
        partner.trust = after;
        partner.lastGift = { at: Date.now(), gift: gift.label, price: gift.price };
        partner.giftCount = (Number(partner.giftCount) || 0) + 1;
        db.markDirty();
        const questResult = quest.record(user, partner, 'gift', config);
        const finalTrust = state.trustOf(partner, config);
        const totalGain = finalTrust - before;

        const playerName = user.regName || pushname || user.name || 'Kamu';
        const caption =
            `🎁 *HADIAH UNTUK ${label}*\n` +
            `━━━━━━━━━━━━━━\n\n` +
            `*${playerName}* memberikan ${gift.emoji} *${gift.label}* kepada *${partner.name}*.\n\n` +
            `${gift.line(partner.name)}\n\n` +
            (partners.length > 1 ? `💍 Harem      : ${partnerIndex + 1}/${partners.length}\n` : '') +
            `💭 Mood       : ${moodBefore.emoji} ${moodBefore.label} → 😊 Senang${moodBonus ? ' (+1 trust)' : ''}\n` +
            `💞 Trust      : ${before} → ${finalTrust}/${cfg.maxTrust}${finalTrust >= cfg.maxTrust ? ' (maksimal)' : ` (+${totalGain})`}\n` +
            `💵 Harga      : Rp${fmt(gift.price)}\n` +
            `💰 Sisa saldo : Rp${fmt(user.money)}\n` +
            `🎁 Total hadiah: ${fmt(partner.giftCount)}` +
            (questResult.reward ? `\n\n${quest.rewardText(questResult.reward)}` : '');

        return await view.sendCard(sock, m, reply, { image: partner.image, caption });
    }
};
