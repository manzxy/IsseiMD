const lc = require('../../lib/services/lyricCanvas');

function usage(prefix = '.') {
    return (
        `🎨 *LYRIC CANVAS*\n` +
        `━━━━━━━━━━━━━━\n` +
        `• \`${prefix}canvas <judul lagu>\` — cari lagu + lirik otomatis\n` +
        `• \`${prefix}canvas <judul> | <lirik 1> | <lirik 2>\` — lirik manual\n` +
        `• Balas \`1 canvas\` pada hasil \`${prefix}scsearch\` untuk lyric canvas\n\n` +
        `*Mode multi-baris:*\n` +
        `\`${prefix}canvas Judul Lagu\`\n` +
        `\`baris lirik pertama\`\n` +
        `\`baris lirik kedua\`\n\n` +
        `_Output gambar 1080×1080, maksimal 6 baris lirik ditampilkan._`
    );
}

module.exports = {
    name: 'Lyric Canvas',
    command: ['canvas', 'lyriccanvas', 'lirikcanvas', 'canvaslirik'],
    category: 'canvas',
    description: 'Buat gambar lyric canvas 1080×1080 dari judul lagu atau lirik manual',
    usage: '.canvas <judul lagu>  |  .canvas <judul> | <lirik 1> | <lirik 2>',
    limit: 0,
    order: 2,

    async execute(sock, m, { from, text, quoted, prefix, reply, selection }) {
        const raw = String(text || quoted?.text || '').trim();
        if (!raw || /^(help|bantuan|fitur|panduan|usage)$/i.test(raw)) return await reply(usage(prefix));
        if (sock.mediaOk && !sock.mediaOk()) {
            return await reply('🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
        }

        let input = raw;
        let title = '';
        let artist = '';
        let artworkUrl = '';
        if (selection && typeof selection === 'object') {
            title = String(selection.title || '');
            artist = String(selection.artist || '');
            artworkUrl = String(selection.artworkUrl || selection.thumbnail || '');
            input = title || raw;
        }

        try {
            const started = Date.now();
            await reply('⏳ Menyiapkan lyric canvas...');
            const res = await lc.makeLyricCanvas({ input, title, artist, artworkUrl });
            const caption = [
                '🎨 *LYRIC CANVAS*',
                '━━━━━━━━━━━━━━',
                `🎵 *Judul:* ${res.title}`,
                res.artist ? `👤 *Artis:* ${res.artist}` : '',
                `📝 *Lirik:* ${res.totalLines} baris (${(res.lines || []).length} ditampilkan)`,
                `📐 *Ukuran:* ${res.width}×${res.height}`,
                `⏱️ *Proses:* ${Math.max(1, Date.now() - started)} ms`
            ].filter(Boolean).join('\n');
            return await sock.sendMessage(from, { image: res.buffer, caption }, { quoted: m });
        } catch (err) {
            return await reply(`❌ Gagal membuat lyric canvas: ${String(err?.message || err).slice(0, 400)}`);
        }
    }
};
