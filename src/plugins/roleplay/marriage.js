const state = require('../../lib/roleplay/state');
const catalog = require('../../lib/roleplay/catalog');
const { renderPartnerCard } = require('../../lib/roleplay/card');
const { button } = require('../../lib/wa/rich');
const { formatDateTime } = require('../../lib/core/utils');
const { logWarn } = require('../../lib/core/logger');
const A = require('../../lib/core/aurora');

const WEDDING_LINES = [
    (name) => `*${name}* menggenggam tanganmu erat. "Mulai sekarang, aku pulang ke kamu."`,
    (name) => `*${name}* tersenyum dengan mata berkaca-kaca. "Terima kasih sudah memilihku."`,
    (name) => `*${name}* menempelkan dahi ke dahimu sebentar. "Aku tidak akan pergi, ya."`,
    (name) => `*${name}* tertawa pelan. "Jadi ini rasanya punya tempat pulang yang pasti."`
];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function listLines(partners, config, user, slot) {
    const mainId = String(user?.roleplay?.main?.[slot] || '');
    return partners.map((partner, i) =>
        `${i + 1}. *${partner.name}* (♥${state.trustOf(partner, config)})${String(partner.id) === mainId ? ' ⭐ utama' : ''}${partner.married ? ' 💍 menikah' : ''}`
    ).join('\n');
}

module.exports = {
    name: 'Nikah Roleplay',
    command: ['nikah', 'menikah', 'marry'],
    category: 'roleplay',
    description: 'Menikah dengan waifu/husbu saat trust sudah minimal 100',
    usage: '.nikah [nomor|nama]',
    limit: 0,
    async execute(sock, m, ctx) {
        const { from, args, prefix, user, pushname, config, db, reply } = ctx;
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');
        if (!user) return await reply('❌ Data user tidak tersedia.');

        const genderAccess = state.genderAccessError(user, prefix);
        if (genderAccess) return await reply(genderAccess);

        const slot = state.slotForUser(user);
        const isHusbu = slot === 'husbu';
        const label = isHusbu ? 'HUSBU' : 'WAIFU';
        const emoji = isHusbu ? '💙' : '💘';
        const partners = state.partnersOf(user, slot);

        if (!partners.length) {
            return await reply(
                `${emoji} Kamu belum memiliki ${label.toLowerCase()} untuk diajak menikah.\n\n` +
                `Cari karakter: *${prefix}${isHusbu ? 'husbulist' : 'waifulist'}*\n` +
                `Lamar dulu: *${prefix}${isHusbu ? 'lamarhusbu' : 'lamarwaifu'} <nama|#id>*`
            );
        }

        let partner = null;
        if (partners.length === 1) {
            partner = partners[0];
        } else {
            const selector = String(args[0] || '').trim();
            if (!selector) {
                return await reply(
                    `💍 *PILIH ${label} YANG INGIN DINIKAHI*\n` +
                    `━━━━━━━━━━━━━━\n\n` +
                    `${listLines(partners, config, user, slot)}\n\n` +
                    `Ketik: *${prefix}nikah <nomor|nama>*`
                );
            }
            partner = state.findPartner(user, slot, selector);
            if (!partner) {
                return await reply(
                    `❌ Pasangan _"${selector}"_ tidak ditemukan.\n\n` +
                    `${listLines(partners, config, user, slot)}`
                );
            }
        }

        const mismatch = state.partnerGenderMismatch(partner, slot);
        if (mismatch) {
            state.removePartner(user, slot, partner.id);
            db.markDirty();
            return await reply(`💔 *${partner.name}* dilepas karena data gendernya tidak sesuai dengan ${label.toLowerCase()}mu.`);
        }

        const need = Number(cfg.marriageTrust) || 100;
        const trust = state.trustOf(partner, config);
        if (partner.married) {
            return await reply(
                `💍 Kamu dan *${partner.name}* sudah menikah sejak *${formatDateTime(new Date(partner.marriedAt || partner.since || Date.now()))}*.\n` +
                `Lihat kartu: *${prefix}${isHusbu ? 'husbuku' : 'waifuku'} ${partner.id}*`
            );
        }
        if (trust < need) {
            const pct = Math.min(100, Math.floor((trust / need) * 100));
            return await reply(
                `💞 Rasa sayang untuk *${partner.name}* belum cukup untuk menikah.\n` +
                `━━━━━━━━━━━━━━\n\n` +
                `💗 Trust   : *${trust}/${need}* (${pct}%)\n` +
                `${state.trustBar(trust, need)}\n\n` +
                `Kurang *${need - trust}* rasa sayang lagi.\n` +
                `Tingkatkan dengan *${prefix}kencan*, *${prefix}sayang*, atau *${prefix}kasihhadiah*.`
            );
        }

        const now = Date.now();
        partner.married = true;
        partner.marriedAt = now;
        partner.marriedTo = user.number;
        db.markDirty();

        const playerName = user.regName || pushname || user.name || 'Kamu';
        const roleName = isHusbu ? 'Suami' : 'Istri';
        const index = partners.findIndex((item) => String(item.id) === String(partner.id));
        const caption =
            `💍 *PERNIKAHAN ${label}*\n` +
            `━━━━━━━━━━━━━━\n\n` +
            `*${playerName}* dan *${partner.name}* resmi menikah! 🎉\n\n` +
            `${pick(WEDDING_LINES)(partner.name)}\n\n` +
            `💗 Rasa sayang : ${trust}/${cfg.maxTrust}\n` +
            `💍 Status      : Menikah (${roleName})\n` +
            `📅 Menikah     : ${formatDateTime(new Date(now))}\n` +
            (partners.length > 1 ? `💞 Harem      : ${index + 1}/${partners.length}\n` : '') +
            `\n_Kartu: *${prefix}${isHusbu ? 'husbuku' : 'waifuku'} ${partner.id}*_`;

        const chatJid = m?.key?.remoteJid || m?.chat || from;
        const mediaOk = sock.mediaOk ? sock.mediaOk() : true;
        if (mediaOk && A.loadCanvas()) {
            try {
                const character = catalog.get(partner.id);
                const png = await renderPartnerCard({
                    partner,
                    character,
                    slot,
                    trust,
                    maxTrust: cfg.maxTrust,
                    playerName,
                    config,
                    sinceText: formatDateTime(new Date(partner.since || now)),
                    lastDateText: partner.lastDate ? formatDateTime(new Date(partner.lastDate)) : 'belum pernah'
                });
                const buttons = [
                    button.quick(`👤 Lihat ${label}`, `${prefix}${isHusbu ? 'husbuku' : 'waifuku'} ${partner.id}`),
                    button.quick('📸 Album Kenangan', `${prefix}kenangan ${partner.id}`)
                ];
                try {
                    return void await sock.sendUniversalButton(chatJid, {
                        title: `💍 PERNIKAHAN ${label}`,
                        body: caption,
                        footer: config.footerText,
                        image: png,
                        requireMedia: true,
                        fallback: false
                    }, buttons, m);
                } catch (err) {
                    logWarn('ROLEPLAY', `Tombol+gambar pernikahan gagal (${err.message}), kirim gambar biasa`);
                }
                try {
                    return void await sock.sendMessage(chatJid, { image: png, caption }, { quoted: m });
                } catch (err) {
                    logWarn('ROLEPLAY', `Kirim gambar pernikahan gagal (${err.message}), kirim teks`);
                }
            } catch (err) {
                logWarn('ROLEPLAY', `Canvas pernikahan gagal (${err.message}), kirim teks`);
            }
        }

        return await reply(caption);
    }
};
