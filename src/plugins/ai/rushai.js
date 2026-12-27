/**
 * Plugin: AI Chat (RusherAI)
 * Chat AI multi-model lewat endpoint publik rusherai.com (stateless, tanpa API key).
 * Konteks percakapan disimpan per chat di memori (lib/services/rusher.js).
 */
const { chat, findModel, getSession } = require('../../lib/services/rusher');

// Satu pesan WhatsApp dibatasi ~65k karakter oleh protokolnya, jadi teks
// dipecah per potongan (tanpa ada isi yang dibuang).
const CHUNK = 30000;

/** Kirim teks panjang utuh (dipecah hanya karena batas pesan WhatsApp). */
async function sendLong(reply, raw) {
    const text = String(raw || '').trim();
    if (!text) return reply('(jawaban kosong)');
    for (let i = 0; i < text.length; i += CHUNK) await reply(text.slice(i, i + CHUNK));
}

module.exports = {
    name: 'AI Chat (RusherAI)',
    command: ['ai', 'rush', 'ask'],
    category: 'ai',
    description: 'Chat AI (GPT 6 Astra, Claude, GLM, Kimi, dll)',
    usage: '.ai <pertanyaan>\n.ai --think <pertanyaan> (reasoning)\n.ai --deep <pertanyaan> (deep search)\n.ai @<model> <pertanyaan>',
    limit: 1,

    async execute(sock, m, { text, reply, prefix, command, from }) {
        let prompt = String(text || '').trim();
        let thinking = false;
        let deepSearch = false;
        let model = null;

        // Flag di awal prompt: --think / --deep / @model (boleh digabung & urutan bebas)
        for (;;) {
            const next = prompt.match(/^(--think|--deep|@\S+)\s+/i);
            if (!next) break;
            const token = next[1];
            const rest = prompt.slice(next[0].length);
            if (/^--think$/i.test(token)) thinking = true;
            else if (/^--deep$/i.test(token)) deepSearch = true;
            else {
                const found = findModel(token.slice(1));
                if (!found) {
                    return reply(`❌ Model *${token.slice(1)}* tidak dikenal.\nKetik *${prefix}listmodel* untuk daftar model.`);
                }
                model = found.id;
            }
            prompt = rest;
        }

        if (!prompt) {
            const active = getSession(from).model;
            return reply(
                `🤖 *AI CHAT*\n\n` +
                `• \`${prefix}${command} <pertanyaan>\`\n` +
                `• \`${prefix}${command} --think <pertanyaan>\` (reasoning)\n` +
                `• \`${prefix}${command} --deep <pertanyaan>\` (deep search)\n` +
                `• \`${prefix}${command} @claude <pertanyaan>\` (pilih model sekali pakai)\n\n` +
                `Model aktif di chat ini: *${active}*\n` +
                `Daftar model: \`${prefix}listmodel\`\n` +
                `Reset konteks: \`${prefix}resetai\``
            );
        }

        try {
            const { text: answer } = await chat({ chatId: from, prompt, model, thinking, deepSearch });
            return await sendLong(reply, answer);
        } catch (err) {
            const msg = /timeout|abort/i.test(String(err?.name || err?.message || ''))
                ? 'Server tidak merespons dalam batas waktu. Coba lagi.'
                : (err?.message || 'Gagal menghubungi server AI.');
            return reply(`❌ *AI gagal menjawab*\n\n${msg}`);
        }
    }
};
