const catalog = require('../../lib/roleplay/catalog');
const state = require('../../lib/roleplay/state');
const view = require('../../lib/roleplay/view');
const { fmt } = require('../../lib/data/economy');

const ACCEPTANCE = [
    'Terima kasih, kamu membuatku merasa istimewa. Aku menerima lamaranmu.',
    'Ini momen yang kutunggu-tunggu. Aku menerimamu dengan sepenuh hati.',
    'Kamu adalah impian yang menjadi nyata. Aku bersedia menjadi milikmu selamanya.',
    'Sejak awal aku berharap kamu yang mengucapkannya. Ya, aku mau.',
    'Bersama-sama kita akan menjalani petualangan indah. Aku menerima lamaranmu dengan sukacita.'
];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

module.exports = {
    name: 'Lamar Waifu/Husbu',
    command: ['lamarwaifu', 'lamarhusbu'],
    category: 'roleplay',
    description: 'Melamar karakter sebagai waifu/husbu — eksklusif per pengguna, Premium bisa harem',
    usage: '.lamarwaifu <nama|#id> • .lamarhusbu <nama|#id>',
    limit: 0,
    async execute(sock, m, { text, args, command, prefix, user, isOwner, pushname, config, db, senderNumber, reply }) {
        const cmd = String(command || '').toLowerCase();
        const isHusbu = cmd === 'lamarhusbu';
        const gender = isHusbu ? 'male' : 'female';
        const slot = isHusbu ? 'husbu' : 'waifu';
        const otherSlot = isHusbu ? 'waifu' : 'husbu';
        const label = isHusbu ? 'HUSBU' : 'WAIFU';
        const emoji = isHusbu ? '💙' : '💘';
        const claimCommand = `${prefix}${isHusbu ? 'lamarhusbu' : 'lamarwaifu'}`;
        const infoCommand = isHusbu ? 'husbuku' : 'waifuku';
        const dateCommand = isHusbu ? 'kencani' : 'kencan';
        const listCommand = isHusbu ? 'husbulist' : 'waifulist';
        const exampleName = isHusbu ? 'luffy' : 'mikasa';
        const exampleId = isHusbu ? '#40' : '#40881';
        const raw = String(text ?? args.join(' ')).trim();

        const access = state.accessError(user, { isOwner, config, prefix });
        if (access) return await reply(access);
        const genderAccess = state.slotAccessError(user, slot, prefix);
        if (genderAccess) return await reply(genderAccess);
        const cfg = state.settings(config);
        const rp = state.ensure(user);
        const partners = state.partnersOf(user, slot);
        const maxPartners = state.maxPartners(user, config, isOwner);
        const canHarem = state.canHarem(user, isOwner);

        if (partners.length >= maxPartners) {
            if (!canHarem) {
                return await reply(
                    `💍 Kamu sudah memiliki ${label.toLowerCase()}: *${partners[0].name}*.\n` +
                    `Putus dulu dengan *${prefix}putus${slot}* jika ingin melamar karakter lain.\n\n` +
                    `⭐ *Premium* bisa memiliki hingga *${cfg.haremMax}* ${label.toLowerCase()} sekaligus!\n` +
                    `Upgrade: *${prefix}buyprem*`
                );
            }
            return await reply(`💍 Harem ${label.toLowerCase()}mu sudah penuh (${partners.length}/${maxPartners}).\nPutus salah satu dengan *${prefix}putus${slot}* sebelum melamar yang baru.`);
        }

        if (!raw) {
            return await reply(
                `${emoji} *LAMAR ${label}*\n\n` +
                `Cari karakter dari katalog MyAnimeList, lalu lamar memakai nama atau #ID.\n\n` +
                `Contoh:\n` +
                `${claimCommand} ${exampleName}\n` +
                `${claimCommand} ${exampleId}\n\n` +
                `Lihat katalog: *${prefix}${listCommand}*`
            );
        }

        let result = catalog.search(raw, 8, gender);
        if (!result.items.length) {
            const fallback = catalog.search(raw, 8);
            const candidate = fallback.exact || (fallback.direct ? fallback.targetCharacter : null);
            if (candidate?.gender && candidate.gender !== gender) {
                return await reply(`❌ *${view.clip(candidate.name, 30)}* bukan ${label.toLowerCase()} (${candidate.gender === 'male' ? 'male' : 'female'}).\nLihat daftar ${label.toLowerCase()}: *${prefix}${listCommand}*`);
            }
            if (candidate && !candidate.gender) {
                return await reply(`❌ Data gender *${view.clip(candidate.name, 30)}* belum tersedia, jadi belum bisa dilamar sebagai ${label.toLowerCase()}.\nCoba karakter lain dari *${prefix}${listCommand}*`);
            }
        }
        if (!result.items.length) {
            if (result.direct) return await reply(`❌ ID karakter ${view.clip(raw, 24)} tidak ditemukan.\nLihat katalog: *${prefix}${listCommand}*`);
            return await reply(`❌ Karakter dengan kata kunci _"${view.clip(raw, 44)}"_ tidak ditemukan.\nCoba nama atau judul anime lain, atau lihat *${prefix}${listCommand}*.`);
        }

        const chosen = result.exact || (result.items.length === 1 ? result.items[0] : null);
        if (!chosen) {
            const claimed = state.claimedMap(db);
            const header = `🔎 _${view.clip(raw, 44)}_ • ${fmt(result.total)} hasil`;
            const body = `${header}\n\n${view.lines(result.items, { claimed, senderNumber })}\n\n_Pilih dari tombol atau ketik: ${claimCommand} #ID_`;
            return await view.sendChoiceList(sock, m, reply, {
                title: `${emoji} PILIH ${label}`,
                body,
                footer: config.footerText,
                claimCommand,
                items: result.items,
                claimed,
                senderNumber
            });
        }

        if (partners.some((item) => String(item.id) === String(chosen.id))) {
            return await reply(`💞 *${chosen.name}* sudah ada di daftar ${label.toLowerCase()}mu.`);
        }
        const otherPartners = state.partnersOf(user, otherSlot);
        if (otherPartners.some((item) => String(item.id) === String(chosen.id))) {
            const otherLabel = isHusbu ? 'waifu' : 'husbu';
            return await reply(`💞 *${chosen.name}* sudah menjadi ${otherLabel}-mu. Satu karakter tidak bisa mengisi dua peran sekaligus.`);
        }

        const owner = state.claimOwner(db, chosen.id, user.number);
        if (owner) {
            return await reply(`💔 *${chosen.name}* sudah menjadi pasangan pengguna lain.\nPilih karakter lain dari katalog: *${prefix}${listCommand}*`);
        }

        const partner = state.makePartner(chosen, config);
        rp[slot].push(partner);
        if (!rp.main?.[slot]) state.setPrimaryPartner(user, slot, partner.id);
        db.markDirty();

        const playerName = user.regName || pushname || user.name || 'Kamu';
        const total = rp[slot].length;
        const caption =
            `${emoji} *LAMARAN DITERIMA!*\n\n` +
            `*${chosen.name}* menerima lamaranmu, ${playerName}. 💞\n\n` +
            `_"${pick(ACCEPTANCE)}"_\n\n` +
            `🎌 Anime      : ${chosen.animeTitle}\n` +
            `🏷️ Peran      : ${chosen.role || '-'}\n` +
            `⭐ Favorit    : ${fmt(chosen.favorites)}\n` +
            `💘 Status     : ${label} resmi${total > 1 ? ` (#${total}/${maxPartners})` : ''}\n` +
            `💞 Trust      : ${partner.trust}/${cfg.maxTrust}\n\n` +
            `Lihat kartu: *${prefix}${infoCommand}*\n` +
            `Ajak kencan: *${prefix}${dateCommand}*`;

        return await view.sendCard(sock, m, reply, { image: chosen.image, caption });
    }
};
