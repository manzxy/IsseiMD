const { extractVideoId, fmtSize, download, BASE, SITE } = require('../../lib/services/instagram');

const SEND_GAP_MS = 350;
const MAX_INLINE = 64 * 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = {
    name: 'Instagram Downloader',
    command: ['ig', 'igdl'],
    category: 'downloader',
    description: 'Unduh semua media Instagram (reel/post/carousel) tanpa login',
    usage: '.ig <link instagram> [-doc]',
    order: 4,

    async execute(sock, m, { args, reply, prefix, command }) {
        const from = m.key.remoteJid;
        let asDoc = false;
        const rest = [];

        for (const arg of args) {
            const flag = String(arg).toLowerCase();
            if (flag === '-doc' || flag === '--doc' || flag === '-file') { asDoc = true; continue; }
            rest.push(arg);
        }

        const target = rest.join(' ').trim();
        if (!target) {
            return reply(
                `*📷 INSTAGRAM DOWNLOAD*\n\n` +
                `• \`${prefix}${command} https://www.instagram.com/reel/.../\`\n` +
                `• \`${prefix}${command} Df8VdhjRR61\`\n\n` +
                `*Format:* /reel/ • /reels/ • /tv/ • /p/ • shortcode • link + query\n` +
                `*Opsi:* \`-doc\` kirim sebagai file\n` +
                `_Semua media dikirim (carousel/video/foto) • ${SITE}_`
            );
        }

        const id = extractVideoId(target);
        if (!id) return reply('❌ Link Instagram tidak dikenali. Kirim link reel/reels/tv/post, shortcode, atau URL + query.');

        await reply(`⏳ Mengambil semua media Instagram *${id}*... Mohon tunggu.`);

        try {
            const data = await download(target);
            const caption =
                `📷 *INSTAGRAM DOWNLOAD*\n\n` +
                `📌 *ID:* ${data.id || id}\n` +
                `🖼️ *Media:* ${data.count} item (${data.files.filter((f) => f.type === 'video').length} video, ${data.files.filter((f) => f.type === 'image').length} foto)\n` +
                `💾 *Total:* ${fmtSize(data.totalBytes)}\n` +
                `🌐 *Sumber:* ${BASE}\n` +
                `🔗 ${data.url}`;

            for (let i = 0; i < data.files.length; i++) {
                const f = data.files[i];
                const cap = i === 0 ? caption : undefined;
                const quoted = i === 0 ? m : undefined;

                if (asDoc || f.filesize > MAX_INLINE) {
                    await sock.sendMessage(from, {
                        document: f.buffer,
                        mimetype: f.mime,
                        fileName: f.filename,
                        caption: cap
                    }, { quoted });
                } else if (f.type === 'video') {
                    await sock.sendMessage(from, {
                        video: f.buffer,
                        mimetype: 'video/mp4',
                        caption: cap
                    }, { quoted });
                } else {
                    await sock.sendMessage(from, { image: f.buffer, caption: cap }, { quoted });
                }
                if (i < data.files.length - 1) await sleep(SEND_GAP_MS);
            }
        } catch (err) {
            return await reply(`❌ *GAGAL MENGUNDUH INSTAGRAM*\n\nAlasan: ${err.message}`);
        }
    }
};
