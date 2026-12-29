const { renderQuickChat, parseQuickChatInput, usage } = require('../../lib/services/quickChat');

module.exports = {
    name: 'iPhone Quick Chat',
    command: ['iqc', 'quickchat', 'iphonechat'],
    category: 'canvas',
    description: 'Buat gambar canvas chat ala iPhone / iMessage (Quick Chat)',
    usage: '.iqc <Nama> | <kiri>: <pesan> | <kanan>: <pesan>',
    limit: 0,
    async execute(sock, m, { from, text, quoted, prefix, reply }) {
        const raw = String(text || quoted?.text || '').trim();
        if (!raw || /^(help|bantuan|fitur|usage)$/i.test(raw)) return await reply(usage(prefix));
        if (sock.mediaOk && !sock.mediaOk()) {
            return await reply('🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
        }
        try {
            const started = Date.now();
            const res = await renderQuickChat(raw);
            const caption = [
                '📱 *IPHONE QUICK CHAT*',
                '━━━━━━━━━━━━━━',
                `👤 Kontak: *${res.title}*`,
                `💬 Bubble: ${res.bubbles}`,
                `🎨 Tema: ${res.theme === 'dark' ? 'Gelap' : 'Terang'}`,
                `📐 Ukuran: ${res.width}×${res.height}`,
                `⏱️ Proses: ${Math.max(1, Date.now() - started)} ms`
            ].join('\n');
            await sock.sendMessage(from, { image: res.buffer, caption }, { quoted: m });
        } catch (err) {
            await reply(`❌ *Gagal membuat iPhone Quick Chat*\n\n${err.message}`);
        }
    },
    _parse: parseQuickChatInput,
    _usage: usage
};
