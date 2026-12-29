const { renderFakeChat, parseFakeChatInput, usage } = require('../../lib/services/fakeChat');

module.exports = {
    name: 'Fake Chat WhatsApp',
    command: ['fakechat', 'fakewa', 'faketchat'],
    category: 'canvas',
    description: 'Buat gambar canvas fake chat WhatsApp dari teks',
    usage: '.fakechat <Nama> | <kiri>: <pesan> | <kanan>: <pesan>',
    limit: 0,
    async execute(sock, m, { from, text, quoted, prefix, reply }) {
        const raw = String(text || quoted?.text || '').trim();
        if (!raw || /^(help|bantuan|fitur|usage)$/i.test(raw)) return await reply(usage(prefix));
        if (sock.mediaOk && !sock.mediaOk()) {
            return await reply('🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
        }
        try {
            const started = Date.now();
            const res = await renderFakeChat(raw);
            const caption = [
                '📱 *FAKE CHAT WHATSAPP*',
                '━━━━━━━━━━━━━━',
                `👤 Kontak: *${res.title}*`,
                `💬 Bubble: ${res.bubbles}`,
                `🎨 Tema: ${res.theme === 'light' ? 'Terang' : 'Gelap'}`,
                `📐 Ukuran: ${res.width}×${res.height}`,
                `⏱️ Proses: ${Math.max(1, Date.now() - started)} ms`
            ].join('\n');
            await sock.sendMessage(from, { image: res.buffer, caption }, { quoted: m });
        } catch (err) {
            await reply(`❌ *Gagal membuat fake chat*\n\n${err.message}`);
        }
    },
    _parse: parseFakeChatInput,
    _usage: usage
};
