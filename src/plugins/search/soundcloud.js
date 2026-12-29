const sc = require('../../lib/services/soundcloud');

function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
}

function clipText(text, max = 60) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    return value.length > max ? `${value.slice(0, max - 1).trim()}…` : value;
}

function fmtCompact(n) {
    const v = Number(n) || 0;
    if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace('.', ',')} jt`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace('.', ',')} rb`;
    return String(v);
}

function usage(prefix) {
    return (
        `🔎 *SOUNDCLOUD SEARCH*\n` +
        `━━━━━━━━━━━━━━\n` +
        `• \`${prefix}scsearch <judul lagu>\`\n` +
        `• \`${prefix}scs <judul lagu> --n 10\`\n` +
        `• Balas pesan hasil dengan nomor untuk mengunduh\n` +
        `• \`${prefix}canvas <judul lagu>\` — buat lyric canvas`
    );
}

module.exports = {
    name: 'Cari SoundCloud',
    command: ['scsearch', 'scs'],
    category: 'search',
    description: 'Cari lagu di SoundCloud lalu tampilkan daftar hasil bernomor',
    usage: '.scsearch <judul lagu> [--n 10]',
    limit: 0,
    order: 2,

    async execute(sock, m, { args, reply, prefix }) {
        const from = m.key.remoteJid;
        let limit = 5;
        const words = [];
        for (let i = 0; i < args.length; i++) {
            const flag = String(args[i] || '').toLowerCase();
            if (flag === '--n' || flag === '-n' || flag === '--limit' || flag === '-limit' || flag === '--jumlah') {
                const n = parseInt(args[i + 1], 10);
                if (Number.isFinite(n)) limit = Math.max(1, Math.min(10, n));
                i++;
                continue;
            }
            words.push(args[i]);
        }
        const query = words.join(' ').trim();
        if (!query || /^(help|bantuan|fitur|panduan)$/i.test(query)) return await reply(usage(prefix));

        await reply(`🔎 Mencari *${clipText(query, 80)}* di SoundCloud...`);
        let results;
        try {
            results = await sc.searchTracks(query, limit);
        } catch (err) {
            return await reply(`❌ Gagal mencari lagu di SoundCloud: ${String(err?.message || err).slice(0, 300)}`);
        }
        if (!results.length) return await reply(`❌ Tidak ada hasil untuk *${clipText(query, 80)}*.`);

        const lines = results.map((item, i) => {
            const plays = item.plays > 0 ? ` • ▶️ ${fmtCompact(item.plays)}` : '';
            return `${i + 1}. *${clipText(item.title, 58)}*\n` +
                `   👤 ${clipText(item.artist, 32)} • ⏱️ ${formatDuration(item.durationSec)}${plays}`;
        });
        const sent = await reply(
            `🔎 *SOUNDCLOUD SEARCH*\n` +
            `━━━━━━━━━━━━━━\n` +
            `🎵 *${clipText(query, 80)}*\n\n` +
            `${lines.join('\n\n')}\n\n` +
            `_Balas pesan ini dengan nomor (contoh: 1) untuk mengunduh._\n` +
            `_Balas \`1 canvas\` untuk membuat lyric canvas._`
        );
        sc.rememberSearch(from, query, results, sent?.key?.id || '');
        return sent;
    },

    async before(m, ctx) {
        const body = String(ctx.body || '').trim();
        const match = body.match(/^(\d{1,2})(?:\s+(canvas|lirik|lyric|card))?$/i);
        if (!match) return false;
        const quotedId = ctx.quoted?.id;
        if (!quotedId) return false;
        const entry = sc.getSearchByMessage(quotedId);
        if (!entry) return false;
        if (entry.chatId && entry.chatId !== String(ctx.from || '')) return false;
        const index = Number(match[1]) - 1;
        const chosen = entry.results?.[index];
        if (!chosen) {
            try { await ctx.sock.reply(ctx.from, `❌ Nomor tidak ditemukan. Pilih 1–${entry.results?.length || 0}.`, m); } catch {}
            return true;
        }
        try {
            const isCanvas = Boolean(match[2]);
            const plugin = require(isCanvas ? '../canvas/lyriccanvas' : '../downloader/soundcloud');
            const prefix = ctx.config?.prefix || '.';
            const reply = async (teks, opts = {}) => await ctx.sock.reply(ctx.from, teks, m, opts);
            await plugin.execute(ctx.sock, m, {
                ...ctx,
                command: isCanvas ? 'canvas' : 'soundcloud',
                args: [String(index + 1)],
                text: String(index + 1),
                prefix,
                reply,
                quoted: ctx.quoted,
                ...(isCanvas ? { selection: { title: chosen.title, artist: chosen.artist, artworkUrl: chosen.thumbnail } } : {})
            });
        } catch (err) {
            try { await ctx.sock.reply(ctx.from, `❌ Gagal mengunduh pilihan: ${String(err?.message || err).slice(0, 300)}`, m); } catch {}
        }
        return true;
    }
};
