const catalog = require('../../lib/roleplay/catalog');
const state = require('../../lib/roleplay/state');
const view = require('../../lib/roleplay/view');
const { fmt } = require('../../lib/data/economy');

module.exports = {
    name: 'Katalog Waifu/Husbu',
    command: ['waifulist', 'husbulist', 'cariwaifu', 'carihusbu'],
    category: 'roleplay',
    description: 'Jelajahi dan cari karakter MyAnimeList untuk waifu atau husbu',
    usage: '.waifulist [halaman|terkenal] • .husbulist [halaman|terkenal] • .cariwaifu <nama> • .carihusbu <nama>',
    limit: 0,
    async execute(sock, m, { args, text, command, prefix, config, db, senderNumber, user, reply }) {
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');

        const cmd = String(command || 'waifulist').toLowerCase();
        const isHusbu = cmd.includes('husbu');
        const gender = isHusbu ? 'male' : 'female';
        const slot = isHusbu ? 'husbu' : 'waifu';
        const genderAccess = state.slotAccessError(user, slot, prefix);
        if (genderAccess) return await reply(genderAccess);
        const isSearchCommand = cmd.startsWith('cari');
        const label = isHusbu ? 'HUSBU' : 'WAIFU';
        const emoji = isHusbu ? '💙' : '💘';
        const listCmd = isHusbu ? 'husbulist' : 'waifulist';
        const claimCommand = `${prefix}${isHusbu ? 'lamarhusbu' : 'lamarwaifu'}`;
        let raw = String(text ?? args.join(' ')).trim();
        let searchPage = 1;
        const paged = raw.match(/^(.*?)\s*\|\s*(\d{1,4})$/);
        if (paged) {
            raw = paged[1].trim();
            searchPage = Math.max(1, parseInt(paged[2], 10) || 1);
        }

        if (isSearchCommand && !raw) {
            return await reply(`🔎 *CARI ${label}*\n\nCari karakter berdasarkan nama atau judul anime.\nContoh:\n${prefix}${cmd} marin kitagawa\n${prefix}${cmd} one piece\n\nLihat katalog: ${prefix}${listCmd}`);
        }

        let mode = 'popular';
        let pageNumber = 1;
        let query = '';
        let famousOnly = false;
        if (isSearchCommand) {
            mode = 'search';
            query = raw;
        } else if (!raw) {
            mode = 'popular';
        } else {
            const famousMatch = raw.match(/^(?:terkenal|famous)(?:\s+(\d{1,4}))?$/i);
            const allMatch = raw.match(/^(?:all|semua)(?:\s+(\d{1,4}))?$/i);
            if (famousMatch) {
                famousOnly = true;
                pageNumber = Math.max(1, parseInt(famousMatch[1] || '1', 10) || 1);
            } else if (allMatch) {
                famousOnly = false;
                pageNumber = Math.max(1, parseInt(allMatch[1] || '1', 10) || 1);
            } else if (/^\d{1,4}$/.test(raw)) {
                pageNumber = parseInt(raw, 10);
            } else {
                mode = 'search';
                query = raw;
            }
        }

        let items;
        let header;
        let title;
        let result;

        if (mode === 'search') {
            result = catalog.search(query, 8, gender, searchPage);
            if (!result.items.length) {
                if (result.wrongGender) {
                    const who = result.targetCharacter ? `*${view.clip(result.targetCharacter.name, 30)}*` : `ID ${view.clip(raw, 20)}`;
                    return await reply(`❌ ${who} bukan ${label.toLowerCase()}.\nLihat daftar ${label.toLowerCase()}: ${prefix}${listCmd}`);
                }
                const missing = result.direct
                    ? `ID karakter ${view.clip(raw, 20)} tidak ditemukan atau data gendernya belum tersedia.`
                    : `Karakter dengan kata kunci _"${view.clip(query, 40)}"_ tidak ditemukan di daftar ${label.toLowerCase()}.`;
                return await reply(`❌ ${missing}\nCoba nama atau judul anime lain, atau lihat katalog: ${prefix}${listCmd}`);
            }
            items = result.items;
            const pages = result.totalPages > 1 ? ` • Hal ${result.page}/${result.totalPages}` : '';
            header = `🔎 _${view.clip(query, 40)}_ • ${fmt(result.total)} hasil${pages}`;
            title = `${emoji} KATALOG ${label}${result.totalPages > 1 ? ` • ${result.page}/${result.totalPages}` : ''}`;
        } else {
            result = catalog.page(pageNumber, 8, gender, { famousOnly });
            items = result.items;
            header = result.famousOnly
                ? `📄 Halaman ${result.page}/${fmt(result.totalPages)} • ${fmt(result.total)} karakter terkenal • ${fmt(result.totalAll)} total MAL`
                : `📄 Halaman ${result.page}/${fmt(result.totalPages)} • ${fmt(result.total)} karakter dari ${result.animeCount} anime MAL`;
            title = `${emoji} KATALOG ${label} • ${result.page}/${fmt(result.totalPages)}`;
        }

        const claimed = state.claimedMap(db);
        const baseCommand = mode === 'search'
            ? `${prefix}${cmd} ${query} | `
            : `${prefix}${listCmd} ${famousOnly ? 'terkenal ' : ''}`;
        const prevId = result.page > 1 ? `${baseCommand}${result.page - 1}` : null;
        const nextId = result.page < result.totalPages ? `${baseCommand}${result.page + 1}` : null;
        const navRows = [];
        if (prevId) navRows.push({
            title: '⬅️ Halaman sebelumnya',
            description: `Kembali ke halaman ${result.page - 1}`,
            id: prevId
        });
        if (nextId) navRows.push({
            title: '➡️ Halaman berikutnya',
            description: `Lanjut ke halaman ${result.page + 1} dari ${result.totalPages}`,
            id: nextId
        });
        const pageInfo = result.totalPages > 1 ? ` • ${result.page}/${result.totalPages}` : '';
        const body = `${header}\n\n${view.lines(items, { claimed, senderNumber })}\n\n_💍 ${claimCommand} #ID • 📄 ${prefix}${listCmd} <halaman/kata/terkenal>${pageInfo}_`;
        const carouselBody = `${header}\n\nGeser kartu untuk melihat karakter dan fotonya.\nTombol halaman ada di kartu pertama dan terakhir.\n\n_💍 ${claimCommand} #ID${pageInfo}_`;
        return await view.sendCatalogChoice(sock, m, reply, {
            title,
            body,
            carouselBody,
            footer: config.footerText,
            claimCommand,
            items,
            claimed,
            senderNumber,
            extraRows: navRows,
            prevId,
            nextId,
            page: result.page,
            totalPages: result.totalPages
        });
    }
};
