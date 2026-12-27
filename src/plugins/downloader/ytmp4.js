const { extractVideoId, fmtSize, download, BASE } = require('../../lib/services/ytmp4si');
const savenow = require('../../lib/services/savenow');

const QUALITAS = new Set(['144', '240', '360', '480', '720', '1080']);

module.exports = {
    name: 'YouTube MP4',
    command: ['ytmp4', 'ytvideo'],
    category: 'downloader',
    description: 'Unduh video YouTube menjadi MP4 (y2down.cc)',
    usage: '.ytmp4 <link youtube> [-360|480|720|1080] [-doc]',
    order: 3,

    async execute(sock, m, { args, reply, prefix, command }) {
        const from = m.key.remoteJid;
        let quality = '720';
        let asDoc = false;
        const rest = [];

        for (const arg of args) {
            const flag = String(arg).toLowerCase();
            if (flag === '-doc' || flag === '--doc' || flag === '-file') { asDoc = true; continue; }
            const cocok = flag.replace(/^-+/, '').replace(/p$/, '');
            if (QUALITAS.has(cocok)) { quality = cocok; continue; }
            rest.push(arg);
        }

        const target = rest.join(' ').trim();
        if (!target) {
            return reply(
                `*🎬 YOUTUBE MP4*\n\n` +
                `• \`${prefix}${command} https://www.youtube.com/watch?v=...\`\n` +
                `• \`${prefix}${command} dQw4w9WgXcQ -480\`\n\n` +
                `*Opsi:* \`-360\` \`-480\` \`-720\` (default) \`-1080\` • \`-doc\` kirim sebagai file`
            );
        }

        const id = extractVideoId(target);
        if (!id) return reply('❌ Link YouTube tidak dikenali. Kirim link youtube/watch, youtu.be, shorts, atau ID 11 karakter.');

        const url = `https://www.youtube.com/watch?v=${id}`;
        await reply(`⏳ Mengambil video *${id}* (${quality}p)... Mohon tunggu.`);

        try {
            let data;
            try {
                data = await savenow.download(url, { quality });
            } catch (err) {
                try {
                    data = { ...(await download(url, quality)), source: BASE };
                } catch (err2) {
                    throw new Error(`${err.message} | ${err2.message}`);
                }
            }
            const ukuran = fmtSize(data.filesize || data.buffer.length);
            const caption =
                `🎬 *YOUTUBE MP4*\n\n` +
                `📌 *Judul:* ${String(data.title).slice(0, 120)}\n` +
                `👤 *Channel:* ${String(data.author || '-').slice(0, 80)}\n` +
                `⏱️ *Durasi:* ${data.durationText || '-'}\n` +
                `🎞️ *Kualitas:* ${data.quality}\n` +
                `💾 *Ukuran:* ${ukuran}\n` +
                `🌐 *Sumber:* ${data.source || BASE}\n` +
                `🔗 ${url}`;

            const kirimDoc = asDoc || data.buffer.length > 64 * 1024 * 1024;
            if (kirimDoc) {
                return await sock.sendMessage(from, {
                    document: data.buffer,
                    mimetype: 'video/mp4',
                    fileName: `ytmp4-${id}-${data.quality}.mp4`,
                    caption
                }, { quoted: m });
            }
            return await sock.sendMessage(from, {
                video: data.buffer,
                mimetype: 'video/mp4',
                caption
            }, { quoted: m });
        } catch (err) {
            return await reply(`❌ *GAGAL MENGUNDUH VIDEO*\n\nAlasan: ${err.message}\n\n_Coba kualitas lebih rendah atau ulangi sebentar._`);
        }
    }
};
