/**
 * Plugin: AI Model & Konteks
 * Lihat daftar model, pilih model aktif per chat, dan reset konteks percakapan AI.
 */
const { listModels, findModel, getSession, setSessionModel, resetSession } = require('../../lib/services/rusher');

module.exports = {
    name: 'AI Model & Konteks',
    command: ['listmodel', 'models', 'setmodel', 'resetai'],
    category: 'ai',
    description: 'Daftar model AI, pilih model, reset konteks chat',
    usage: '.listmodel | .setmodel <id> | .resetai',
    limit: 0,

    async execute(sock, m, { command, text, reply, prefix, from }) {
        if (command === 'resetai') {
            resetSession(from);
            return reply('🧹 Konteks percakapan AI di chat ini sudah di-reset.');
        }

        if (command === 'setmodel') {
            const target = findModel(text);
            if (!target) {
                return reply(
                    `❌ Model *${String(text || '').trim() || '(kosong)'}* tidak ditemukan.\n\n` +
                    `Contoh: \`${prefix}setmodel claude-opus-5.5\`\n` +
                    `Daftar lengkap: \`${prefix}listmodel\``
                );
            }
            setSessionModel(from, target.id);
            return reply(`✅ Model aktif di chat ini: *${target.name}* (\`${target.id}\`)`);
        }

        const active = getSession(from).model;
        const lines = listModels().map((mm, i) => {
            const mark = mm.id === active ? ' ✅' : '';
            return `${i + 1}. *${mm.name}*${mark}\n   ${mm.provider} • \`${mm.id}\``;
        });
        return reply(
            `🤖 *DAFTAR MODEL AI*\n\n${lines.join('\n')}\n\n` +
            `✅ = model aktif di chat ini\n` +
            `Pilih: \`${prefix}setmodel <id>\`\n` +
            `Sekali pakai: \`${prefix}ai @<id> <pertanyaan>\``
        );
    }
};
