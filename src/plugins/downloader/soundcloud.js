const sc = require('../../lib/services/soundcloud');

function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtSize(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
}

function slugify(value) {
    return String(value || 'soundcloud')
        .normalize('NFKD')
        .replace(/[^\w\s.-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .slice(0, 60) || 'soundcloud';
}

function usage(prefix, command) {
    const dl = command || 'soundcloud';
    return (
        `🎧 *SOUNDCLOUD DOWNLOADER*\n` +
        `━━━━━━━━━━━━━━\n` +
        `*Cari lagu:*\n` +
        `• \`${prefix}scsearch <judul lagu>\`\n` +
        `• \`${prefix}scs <judul lagu> --n 10\`\n` +
        `• Balas pesan hasil \`${prefix}scsearch\` dengan nomor untuk mengunduh\n\n` +
        `*Unduh langsung:*\n` +
        `• \`${prefix}${dl} <link soundcloud>\`\n` +
        `• \`${prefix}${dl} <judul lagu>\`\n\n` +
        `*Opsi:*\n` +
        `• \`--320\` — kualitas 320 kbps (default)\n` +
        `• \`--128\` — kualitas 128 kbps (lebih cepat & hemat data)\n` +
        `• \`--doc\` — kirim sebagai dokumen MP3\n\n` +
        `_Unduh audio dari track SoundCloud publik._`
    );
}

module.exports = {
    name: 'SoundCloud Downloader',
    command: ['soundcloud', 'scdl', 'scmp3'],
    category: 'downloader',
    description: 'Cari dan unduh audio SoundCloud (scrape soundcloud-downloader.net, fallback yt-dlp)',
    usage: '.soundcloud <link / judul lagu> [--320|--128] [--doc]  |  .scsearch <judul> [--n 10]',
    limit: 1,
    order: 7,

    async execute(sock, m, { args, reply, prefix, command, quoted }) {
        const from = m.key.remoteJid;
        let asDoc = false;
        let quality = '320kbps';
        const rest = [];
        for (let i = 0; i < args.length; i++) {
            const flag = String(args[i] || '').toLowerCase();
            if (flag === '--doc' || flag === '-doc' || flag === '-file') {
                asDoc = true;
                continue;
            }
            if (flag === '--128' || flag === '-128' || flag === '--128k' || flag === '128k' || flag === '128') {
                quality = '128kbps';
                continue;
            }
            if (flag === '--320' || flag === '-320' || flag === '--320k' || flag === '320k' || flag === '320') {
                quality = '320kbps';
                continue;
            }
            if (flag === '--bitrate' || flag === '-bitrate' || flag === '-b' || flag === '--quality') {
                const value = String(args[i + 1] || '').toLowerCase();
                if (value.includes('128')) quality = '128kbps';
                else if (value.includes('320')) quality = '320kbps';
                i++;
                continue;
            }
            rest.push(args[i]);
        }
        let target = rest.join(' ').trim();
        if (!target) return reply(usage(prefix, command));
        if (/^\d+$/.test(target)) {
            const cached = quoted?.id ? sc.getSearchByMessage(quoted.id) : null;
            if (!cached) {
                return reply(`❌ Balas pesan hasil \`${prefix}scsearch\` dengan nomor untuk mengunduh.`);
            }
            const idx = Number(target) - 1;
            const chosen = cached.results[idx];
            if (!chosen) return reply(`❌ Nomor tidak ditemukan. Pilih 1–${cached.results.length}.`);
            target = chosen.url;
        }
        if (/^https?:\/\//i.test(target) && !sc.extractSoundCloudUrl(target)) {
            return reply('❌ Link harus dari *soundcloud.com* atau *on.soundcloud.com*.');
        }

        try {
            await reply('⏳ Mengambil audio SoundCloud...');
            const data = await sc.download(target, { quality });
            const title = String(data.title || 'SoundCloud Track').slice(0, 120);
            const artist = String(data.artist || 'SoundCloud').slice(0, 80);
            const caption =
                `🎧 *SOUNDCLOUD DOWNLOAD*\n` +
                `━━━━━━━━━━━━━━\n` +
                `🎵 *Judul:* ${title}\n` +
                `👤 *Artis:* ${artist}\n` +
                `⏱️ *Durasi:* ${formatDuration(data.durationSec)}\n` +
                `💾 *Ukuran:* ${fmtSize(data.filesize || data.buffer.length)}\n` +
                `🎚️ *Kualitas:* ${data.quality === '128kbps' ? '128 kbps MP3' : data.quality === '320kbps' ? '320 kbps MP3' : 'MP3'}`;

            if (asDoc) {
                return await sock.sendMessage(from, {
                    document: data.buffer,
                    mimetype: 'audio/mpeg',
                    fileName: `soundcloud-${slugify(title)}.mp3`,
                    caption
                }, { quoted: m });
            }

            let captionSent = false;
            if (data.thumbnail) {
                try {
                    await sock.sendMessage(from, {
                        image: { url: data.thumbnail },
                        caption
                    }, { quoted: m });
                    captionSent = true;
                } catch {}
            }
            if (!captionSent) await reply(caption);

            return await sock.sendMessage(from, {
                audio: data.buffer,
                mimetype: 'audio/mpeg',
                ptt: false
            }, { quoted: m });
        } catch (err) {
            return await reply(`❌ Gagal mengunduh SoundCloud: ${String(err?.message || err).slice(0, 500)}`);
        }
    }
};
