const { text2image, uploadImage } = require('../../lib/services/dezgo');
const rich = require('../../lib/wa/rich');

const MODEL = {
    flux: { id: 'flux_1_schnell', label: 'FLUX.1 Schnell' },
    sdxl: { id: 'juggernautxl_1024px', label: 'SDXL Juggernaut XL', width: 1024, height: 1024 },
    sdxlart: { id: 'dreamshaperxl_1024px', label: 'SDXL DreamShaper XL', width: 1024, height: 1024 }
};

module.exports = {
    name: 'AI Premium Model',
    command: ['flux', 'sdxl', 'aipremium'],
    category: 'premium',
    description: 'Generate gambar AI dengan model premium (FLUX.1 / SDXL 1024px)',
    usage: '.flux <prompt> | .sdxl <prompt> | .aipremium <prompt> | <flux|sdxl>',
    premium: true,
    limit: 0,

    async execute(sock, m, { text, reply, prefix, command }) {
        if (!text) {
            return reply(
                `⭐ *AI PREMIUM MODEL*\n\n` +
                `Format:\n` +
                `• \`${prefix}flux <prompt>\` — ${MODEL.flux.label}\n` +
                `• \`${prefix}sdxl <prompt>\` — ${MODEL.sdxl.label}\n` +
                `• \`${prefix}aipremium <prompt> | flux|sdxl\`\n\n` +
                `Contoh: \`${prefix}flux kastil di awan, cinematic lighting\`\n\n` +
                `_Model premium menghasilkan detail lebih tajam. Proses 30–120 detik._`
            );
        }

        const [, ...parts] = text.split('|');
        const override = parts.length ? parts.join('|').trim().toLowerCase().replace(/\s+/g, '_') : '';
        const prompt = text.split('|')[0].trim();
        if (!prompt) return reply(`❌ Prompt-nya mana?\nContoh: \`${prefix}${command} kucing ninja di atap\``);

        let kunci = ['flux', 'aipremium'].includes(command) ? 'flux' : 'sdxl';
        if (override) {
            const cocok = Object.keys(MODEL).find((k) => k === override || MODEL[k].id === override);
            if (!cocok) {
                return reply(`❌ Model *${override}* bukan model premium.\nPilih: ${Object.keys(MODEL).join(', ')}`);
            }
            kunci = cocok;
        }

        const model = MODEL[kunci];
        await reply(`⏳ *Membuat gambar premium...*\n🤖 Model: ${model.label}\n📝 Prompt: ${prompt}\n\n_Mohon tunggu 30–120 detik._`);

        try {
            const result = await text2image(prompt, {
                model: model.id,
                ...(model.guidance !== undefined ? { guidance: model.guidance } : {}),
                ...(model.width ? { width: model.width, height: model.height } : {}),
                maxAttempts: 60,
                intervalMs: 3000
            });
            if (!result?.buffer?.length) throw new Error('Hasil gambar kosong dari server.');

            const caption =
                `✨ *AI PREMIUM MODEL* ✨\n\n` +
                `🤖 Model: ${model.label}\n` +
                `📝 Prompt: ${prompt}\n` +
                `📦 Ukuran: ${(result.size / 1024).toFixed(1)} KB`;
            try {
                const url = await uploadImage(result.buffer, 'aipremium.jpg');
                await rich.send(sock, m.key.remoteJid, [
                    rich.text(`✨ *AI PREMIUM MODEL*\n\n📝 Prompt: _${prompt}_`),
                    rich.table([
                        ['Item', 'Detail'],
                        ['Model', model.label],
                        ['Ukuran', `${(result.size / 1024).toFixed(1)} KB`],
                        ['Status', '✅ Selesai']
                    ], { title: 'Info Generate Premium' }),
                    rich.image(url, { alignment: 'center', caption: prompt })
                ], { quoted: m });
            } catch {
                await sock.sendMessage(m.key.remoteJid, { image: result.buffer, caption }, { quoted: m });
            }
        } catch (err) {
            await reply(`❌ *GAGAL MEMBUAT GAMBAR PREMIUM*\n\nAlasan: ${err.message}\n\n_Coba prompt lebih pendek atau ulangi sebentar._`);
        }
    }
};
