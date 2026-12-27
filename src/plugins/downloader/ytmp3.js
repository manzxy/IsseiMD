const ytmp4si = require('../../lib/services/ytmp4si');
const flvto = require('../../lib/services/flvto');
const savenow = require('../../lib/services/savenow');

const VALID_BITRATES = new Set(['64k', '128k', '192k', '256k', '320k']);

function extractVideoId(input) {
    const str = String(input || '').trim();
    if (!str) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const m = str.match(/(?:youtu\.be\/|(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|v\/|live\/))([a-zA-Z0-9_-]{11})/i);
    return m ? m[1] : null;
}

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

function durationToSeconds(text) {
    const parts = String(text || '').trim().split(':').map(Number);
    if (!parts.length || parts.some(Number.isNaN)) return 0;
    return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** Engine utama: y2down.cc (MP3 320 kbps). */
async function viaSavenow(id) {
    const audio = await savenow.download(`https://www.youtube.com/watch?v=${id}`, { quality: 'mp3' });
    if (!audio?.buffer?.length) throw new Error('Berkas audio kosong.');
    return {
        buffer: audio.buffer,
        title: audio.title || 'YouTube Video',
        channel: audio.author || '-',
        duration_sec: durationToSeconds(audio.durationText || ''),
        thumbnail: audio.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        filesize: audio.buffer.length,
        bitrate: '320k',
        source: 'y2down.cc'
    };
}

/** Cadangan: ytmp4.si (MP3 256/128/48 kbps). */
async function viaYtmp4si(id, bitrate) {
    const audio = await ytmp4si.downloadAudio(`https://www.youtube.com/watch?v=${id}`, bitrate);
    const n = parseInt(String(bitrate).replace(/[^0-9]/g, ''), 10) || 128;
    return {
        buffer: audio.buffer,
        title: audio.title || 'YouTube Video',
        channel: audio.author || '-',
        duration_sec: durationToSeconds(audio.durationText),
        thumbnail: audio.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        filesize: audio.buffer.length,
        bitrate: audio.quality || `${n}KBPS`,
        source: 'ytmp4.si'
    };
}

/** Cadangan: flvto.world (sering diblokir Cloudflare, dipakai bila ytmp4.si gagal). */
async function viaFlvto(id, bitrate) {
    const quality = flvto.bitrateToQuality(bitrate);
    const [audio, meta] = await Promise.all([
        flvto.download(id, { quality }),
        flvto.getMeta(id).catch(() => null)
    ]);
    const fallbackTitle = String(audio.filename || '').replace(/\.[^.]+$/, '');
    return {
        buffer: audio.buffer,
        title: meta?.title || fallbackTitle || 'YouTube Video',
        channel: meta?.channel || '-',
        duration_sec: meta?.durationSec || 0,
        thumbnail: meta?.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        filesize: audio.buffer.length,
        bitrate: `${quality}k`,
        source: 'flvto.world'
    };
}

module.exports = {
    name: 'YouTube MP3',
    command: ['ytmp3'],
    category: 'downloader',
    description: 'Unduh audio MP3 dari video YouTube (y2down.cc)',
    usage: '.ytmp3 <link youtube> [-doc] [-bitrate 128k|192k|320k]',
    order: 2,

    async execute(sock, m, ctx) {
        const { args, reply, prefix, command } = ctx;
        const from = m.key.remoteJid;

        let asDoc = false;
        let bitrate = '128k';
        const rest = [];
        for (let i = 0; i < args.length; i++) {
            const flag = String(args[i]).toLowerCase();
            if (flag === '-doc' || flag === '--doc' || flag === '-file') { asDoc = true; continue; }
            if (flag === '-b' || flag === '-bitrate' || flag === '--bitrate') {
                const value = String(args[i + 1] || '').toLowerCase();
                if (VALID_BITRATES.has(value)) bitrate = value;
                i++;
                continue;
            }
            rest.push(args[i]);
        }

        const target = rest.join(' ').trim();
        if (!target) {
            return reply(
                `*🎵 YOUTUBE MP3*\n\n` +
                `• \`${prefix}${command} https://www.youtube.com/watch?v=...\`\n` +
                `• \`${prefix}${command} 6EC4Y7iyVRw\`\n\n` +
                `*Opsi:* \`-doc\` kirim sebagai file • \`-bitrate 320k\` (default 128k)`
            );
        }

        const id = extractVideoId(target) || flvto.extractVideoId(target);
        if (!id) return reply('❌ Link YouTube tidak dikenali. Kirim link youtube/watch, youtu.be, shorts, atau ID 11 karakter.');

        const url = `https://www.youtube.com/watch?v=${id}`;
        await reply(`⏳ Mengambil audio *${id}* (${bitrate})...`);

        let data;
        const errors = [];
        const engines = [
            ['y2down.cc', () => viaSavenow(id)],
            ['ytmp4.si', () => viaYtmp4si(id, bitrate)],
            ['flvto.world', () => viaFlvto(id, bitrate)]
        ];
        for (const [name, run] of engines) {
            try {
                data = await run();
                break;
            } catch (err) {
                errors.push(`${name}: ${err.message || err}`);
            }
        }
        if (!data) return reply(`❌ Gagal mengambil audio: ${errors.join(' | ')}`);

        const title = String(data.title || 'YouTube Video').slice(0, 120);
        const channel = String(data.channel || '-').slice(0, 80);
        const caption =
            `🎵 *YOUTUBE MP3*\n\n` +
            `📌 *Judul:* ${title}\n` +
            `👤 *Channel:* ${channel}\n` +
            `⏱️ *Durasi:* ${formatDuration(data.duration_sec)}\n` +
            `💾 *Ukuran:* ${fmtSize(data.filesize || data.buffer.length)}\n` +
            `🎚️ *Bitrate:* ${data.bitrate || bitrate}\n` +
            `🌐 *Sumber:* ${data.source}\n` +
            `🔗 ${url}`;

        const thumb = data.thumbnail;
        if (!asDoc && thumb) {
            try {
                await sock.sendMessage(from, { image: { url: thumb }, caption }, { quoted: m });
            } catch {}
        }

        if (asDoc) {
            return sock.sendMessage(from, {
                document: data.buffer,
                mimetype: 'audio/mpeg',
                fileName: `ytmp3-${id}.mp3`,
                caption
            }, { quoted: m });
        }

        return sock.sendMessage(from, {
            audio: data.buffer,
            mimetype: 'audio/mpeg',
            ptt: false
        }, { quoted: m });
    }
};
