const state = require('../../lib/roleplay/state');
const catalog = require('../../lib/roleplay/catalog');
const view = require('../../lib/roleplay/view');
const { fmt } = require('../../lib/data/economy');
const { formatDateTime } = require('../../lib/core/utils');
const { button } = require('../../lib/wa/rich');
const { logWarn } = require('../../lib/core/logger');
const A = require('../../lib/core/aurora');
const { renderPartnerCard } = require('../../lib/roleplay/card');

function formatDate(timestamp) {
    if (!timestamp) return 'belum pernah';
    const date = new Date(Number(timestamp));
    if (Number.isNaN(date.getTime())) return '-';
    try {
        return formatDateTime(date);
    } catch {
        return date.toISOString().slice(0, 16).replace('T', ' ');
    }
}

function partnerLines(partners, config, user, slot) {
    const mainId = String(user?.roleplay?.main?.[slot] || '');
    return partners.map((partner, i) => `${i + 1}. *${partner.name}* (♥${state.trustOf(partner, config)})${String(partner.id) === mainId ? ' ⭐ utama' : ''}`).join('\n');
}

module.exports = {
    name: 'Info Waifu/Husbu',
    command: ['waifuku', 'infowaifu', 'husbuku', 'infohusbu', 'putuswaifu', 'putushusbu'],
    category: 'roleplay',
    description: 'Lihat kartu waifu/husbu atau akhiri hubungan roleplay (mendukung harem Premium)',
    usage: '.waifuku [nomor|nama] • .husbuku [nomor|nama] • .putuswaifu [nomor|nama|all] • .putushusbu [nomor|nama|all]',
    limit: 0,
    async execute(sock, m, { from, command, prefix, user, isOwner, pushname, config, db, reply, args }) {
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');
        if (!user) return await reply('❌ Data user tidak tersedia.');

        const cmd = String(command || '').toLowerCase();
        const isHusbu = cmd.includes('husbu');
        const isBreak = cmd.startsWith('putus');
        const slot = isHusbu ? 'husbu' : 'waifu';
        const label = isHusbu ? 'HUSBU' : 'WAIFU';
        const emoji = isHusbu ? '💙' : '💘';
        const listCommand = isHusbu ? 'husbulist' : 'waifulist';
        const dateCommand = isHusbu ? 'kencani' : 'kencan';
        const targetArg = String(args[0] || '').trim();

        if (!isBreak) {
            const genderAccess = state.slotAccessError(user, slot, prefix);
            if (genderAccess) return await reply(genderAccess);
        }

        const partners = state.partnersOf(user, slot);

        if (!partners.length) {
            if (isBreak) return await reply(`💔 Kamu tidak memiliki ${label.toLowerCase()} untuk diputus.`);
            return await reply(
                `${emoji} Kamu belum memiliki ${label.toLowerCase()}.\n\n` +
                `Cari karakter: *${prefix}${listCommand}*\n` +
                `Lamar: *${prefix}${isHusbu ? 'lamarhusbu' : 'lamarwaifu'} <nama|#id>*`
            );
        }

        if (isBreak) {
            if (/^(all|semua)$/i.test(targetArg)) {
                const names = partners.map((partner) => partner.name).join(', ');
                user.roleplay[slot] = [];
                db.markDirty();
                return await reply(
                    `💔 *PUTUS SEMUA ${label}*\n\n` +
                    `Kamu resmi memutuskan hubungan dengan ${partners.length} pasangan: *${names}*.\n` +
                    `Karakter-karakter itu sekarang tersedia untuk dilamar pengguna lain.\n\n` +
                    `Cari karakter baru: *${prefix}${listCommand}*`
                );
            }

            let target = null;
            if (targetArg) {
                target = state.findPartner(user, slot, targetArg);
                if (!target) {
                    return await reply(
                        `❌ Pasangan _"${view.clip(targetArg, 30)}"_ tidak ditemukan di daftar ${label.toLowerCase()}mu.\n\n` +
                        `${partnerLines(partners, config, user, slot)}\n\n` +
                        `Ketik: *${prefix}${command} <nomor|nama|all>*`
                    );
                }
            } else if (partners.length === 1) {
                target = partners[0];
            } else {
                return await reply(
                    `💔 *PUTUS ${label}*\n\n` +
                    `${partnerLines(partners, config, user, slot)}\n\n` +
                    `Pilih yang ingin diputus:\n` +
                    `• *${prefix}${command} <nomor|nama>*\n` +
                    `• *${prefix}${command} all* — putus semua`
                );
            }

            state.removePartner(user, slot, target.id);
            db.markDirty();
            const left = state.partnersOf(user, slot).length;
            return await reply(
                `💔 *PUTUS ${label}*\n\n` +
                `Kamu resmi memutuskan hubungan dengan *${target.name}*.\n` +
                `Karakter ini sekarang tersedia untuk dilamar pengguna lain.\n\n` +
                (left > 0 ? `Sisa ${label.toLowerCase()}: *${left}*` : `Cari karakter baru: *${prefix}${listCommand}*`)
            );
        }

        let partner = null;
        let partnerIndex = 0;
        const maxPartners = state.maxPartners(user, config, isOwner);

        if (/^(all|semua|list|daftar)$/i.test(targetArg)) {
            return await reply(
                `${emoji} *DAFTAR ${label}* (${partners.length}/${maxPartners})\n` +
                `━━━━━━━━━━━━━━\n\n` +
                `${partnerLines(partners, config, user, slot)}\n\n` +
                `Lihat kartu : *${prefix}${command} <nomor|nama>*\n` +
                `Ajak kencan : *${prefix}${dateCommand} <nomor|nama>*\n` +
                `Putus       : *${prefix}putus${slot} <nomor|nama|all>*`
            );
        }

        if (targetArg) {
            partner = state.findPartner(user, slot, targetArg);
            if (!partner) {
                return await reply(
                    `❌ Pasangan _"${view.clip(targetArg, 30)}"_ tidak ditemukan di daftar ${label.toLowerCase()}mu.\n\n` +
                    `${partnerLines(partners, config, user, slot)}\n\n` +
                    `Lihat kartu: *${prefix}${command} <nomor|nama>*`
                );
            }
            partnerIndex = partners.findIndex((item) => String(item.id) === String(partner.id));
        } else {
            partner = state.primaryPartner(user, slot) || partners[0];
            partnerIndex = partners.findIndex((item) => String(item.id) === String(partner.id));
        }

        const mismatch = state.partnerGenderMismatch(partner, slot);
        if (mismatch) {
            state.removePartner(user, slot, partner.id);
            db.markDirty();
            return await reply(`💔 *${partner.name}* dilepas karena data gendernya sudah diperbaiki dan tidak sesuai dengan ${label.toLowerCase()}mu.\nCari karakter baru: *${prefix}${listCommand}*`);
        }

        let trust = state.trustOf(partner, config);
        const minimum = Math.min(10, cfg.maxTrust);
        if (trust < minimum) {
            state.removePartner(user, slot, partner.id);
            db.markDirty();
            return await reply(`💔 *${partner.name}* memutuskan hubungan karena kepercayaanmu di bawah ${minimum}.\nCari karakter baru: *${prefix}${listCommand}*`);
        }
        if (!Number.isFinite(Number(partner.trust))) {
            partner.trust = trust;
            db.markDirty();
        } else {
            trust = state.trustOf(partner, config);
        }

        const playerName = user.regName || pushname || user.name || 'Kamu';
        const cooldownText = cfg.dateCooldownMs > 0
            ? `cooldown ${state.formatCooldown(cfg.dateCooldownMs)}`
            : 'tanpa cooldown';
        const character = catalog.get(partner.id);
        const genderText = `${view.genderTag(character)} ${view.genderLabel(character)}`;
        const levelInfo = state.relationLevel(partner, config);
        const moodInfo = state.moodOf(partner);
        const caption =
            `${emoji} *${isHusbu ? 'HUSBUKU' : 'WAIFUKU'}*\n` +
            `━━━━━━━━━━━━━━\n` +
            `👤 Nama     : ${partner.name}\n` +
            `⚧ Gender   : ${genderText}\n` +
            `🎌 Anime    : ${partner.animeTitle || '-'}\n` +
            `🏷️ Peran    : ${partner.role || '-'}\n` +
            `⭐ Favorit  : ${fmt(partner.favorites)}\n` +
            `💞 Trust    : ${state.trustBar(trust, cfg.maxTrust)} ${trust}/${cfg.maxTrust}\n` +
            `💘 Level    : ${levelInfo.name}${levelInfo.next ? ` → ${levelInfo.next} (${levelInfo.progress}%)` : ''}\n` +
            `💭 Mood     : ${moodInfo.emoji} ${moodInfo.label}\n` +
            (partners.length > 1 ? `💍 Harem    : ${partnerIndex + 1}/${partners.length} (maks ${maxPartners})${String(partner.id) === String(user.roleplay?.main?.[slot] || '') ? ' • ⭐ utama' : ''}\n` : '') +
            (partner.married ? `💍 Menikah  : ${formatDate(partner.marriedAt)}\n` : '') +
            `📅 Sejak    : ${formatDate(partner.since)}\n` +
            `🕒 Kencan   : ${formatDate(partner.lastDate)}\n` +
            `📸 Kenangan : ${Array.isArray(partner.memories) ? partner.memories.length : 0} momen\n` +
            `🎁 Hadiah   : ${Number(partner.giftCount) || 0} kali\n\n` +
            `_${playerName} dan ${partner.name} sedang menjalin hubungan roleplay yang manis. Ajak kencan lewat *${prefix}${dateCommand}* (${cooldownText}), beri hadiah lewat *${prefix}kasihhadiah*, atau buka kenangan lewat *${prefix}kenangan*._`;

        const chatJid = m?.key?.remoteJid || m?.chat || from;
        const mediaOk = sock.mediaOk ? sock.mediaOk() : true;
        if (mediaOk && A.loadCanvas()) {
            try {
                const png = await renderPartnerCard({
                    partner,
                    character,
                    slot,
                    trust,
                    maxTrust: cfg.maxTrust,
                    playerName,
                    config,
                    sinceText: formatDate(partner.since),
                    lastDateText: formatDate(partner.lastDate)
                });
                const buttons = [
                    button.quick('🌙 Ajak Kencan', `${prefix}${dateCommand} ${partner.id}`),
                    button.quick('🎁 Kasih Hadiah', `${prefix}kasihhadiah`)
                ];
                try {
                    return void await sock.sendUniversalButton(chatJid, {
                        title: `${emoji} ${isHusbu ? 'HUSBUKU' : 'WAIFUKU'}`,
                        body: caption,
                        footer: config.footerText,
                        image: png,
                        requireMedia: true,
                        fallback: false
                    }, buttons, m);
                } catch (err) {
                    logWarn('ROLEPLAY', `Tombol+gambar gagal (${err.message}), kirim gambar biasa`);
                }
                try {
                    return void await sock.sendMessage(chatJid, { image: png, caption }, { quoted: m });
                } catch (err) {
                    logWarn('ROLEPLAY', `Kirim gambar gagal (${err.message}), kirim kartu biasa`);
                }
            } catch (err) {
                logWarn('ROLEPLAY', `Canvas kartu gagal (${err.message}), kirim kartu biasa`);
            }
        }

        return await view.sendCard(sock, m, reply, { image: partner.image, caption });
    }
};
