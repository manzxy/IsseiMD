/**
 * Plugin: Play Music (YouTube)
 * Scraper: yt-search (pencarian) + y2down.cc (unduh MP3, cadangan ytmp4.si)
 * Fungsi: Mencari dan memutar lagu dari YouTube berupa audio (MP3).
 */
const yts = require('yt-search');
const ytmp4si = require('../../lib/services/ytmp4si');
const savenow = require('../../lib/services/savenow');

// ───────────────────────── HELPER FUNCTIONS ─────────────────────────

function extractVideoId(input) {
    const str = String(input || "").trim();
    if (!str) return null;
    const m = str.match(
        /(?:youtu\.be\/|(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|v\/|live\/))([a-zA-Z0-9_-]{11})/i
    );
    return m ? m[1] : null;
}

function toSeconds(dur) {
    if (typeof dur === "number") return dur;
    const parts = String(dur || "").trim().split(/[.:]/).map(Number);
    if (parts.some(Number.isNaN)) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] || 0;
}

function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    return `${m}:${s.toString().padStart(2, '0')}`;
}

function fmtSize(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
}

// ───────────────────────── SCRAPER CORE ─────────────────────────

async function searchYoutube(query) {
    const { videos } = await yts(query);
    if (!Array.isArray(videos) || !videos.length) {
        throw new Error(`Hasil pencarian tidak ditemukan.`);
    }
    return videos.map((v) => ({
        id: v.videoId,
        url: v.url || `https://www.youtube.com/watch?v=${v.videoId}`,
        title: v.title || null,
        channel: v.author?.name || null,
        seconds: toSeconds(v.seconds),
        thumbnail: v.thumbnail || (v.videoId ? `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg` : null)
    }));
}

/** Ambil buffer MP3 + metadata dari y2down.cc (320 kbps), cadangan ytmp4.si. */
async function resolveAudio(videoId) {
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const errors = [];

    try {
        const audio = await savenow.download(url, { quality: 'mp3' });
        if (!audio?.buffer?.length) throw new Error('Berkas audio kosong.');
        return {
            ...audio,
            title: audio.title || null,
            author: null,
            durationText: '',
            thumbnail: null,
            filesize: audio.filesize || audio.buffer.length,
            quality: '320KBPS',
            source: 'y2down.cc'
        };
    } catch (err) {
        errors.push(`y2down.cc: ${err.message}`);
    }

    try {
        const audio = await ytmp4si.downloadAudio(url, '128k');
        if (!audio?.buffer?.length) throw new Error('Berkas audio kosong.');
        return audio;
    } catch (err) {
        errors.push(`ytmp4.si: ${err.message}`);
    }

    throw new Error(errors.join(' | '));
}

// ───────────────────────── PLUGIN EXECUTION ─────────────────────────

module.exports = {
    name: 'Play Music (YouTube)',
    command: ['play', 'lagu', 'musik', 'ytplay'],
    category: 'downloader',
    description: 'Mencari dan memutar lagu (Audio) dari YouTube',
    usage: '.play <judul lagu atau link youtube>',

    async execute(sock, m, { args, reply, prefix, command }) {
        if (!args.length) {
            return reply(`*🎵 PANDUAN PLAY MUSIC*\nKetik \`${prefix}${command} <judul lagu atau link>\`\n\nContoh:\n\`${prefix}${command} Hindia Evaluasi\``);
        }

        const query = args.join(' ');
        const isUrl = extractVideoId(query) !== null;

        await reply(`⏳ Sedang mencari dan memproses audio *"${query}"*...`);

        try {
            // 1. Cari atau identifikasi lagu
            let targetVideo;

            if (isUrl) {
                const id = extractVideoId(query);
                targetVideo = {
                    id,
                    url: `https://www.youtube.com/watch?v=${id}`,
                    title: "YouTube Video",
                    channel: "-",
                    seconds: 0,
                    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
                };
            } else {
                const searchResults = await searchYoutube(query);
                targetVideo = searchResults[0]; // Ambil hasil pertama
            }

            // 2. Resolve + unduh audio MP3
            const audioData = await resolveAudio(targetVideo.id);

            const finalTitle = audioData.title || targetVideo.title;
            const finalChannel = audioData.author || targetVideo.channel;
            const finalDuration = audioData.durationText
                ? toSeconds(audioData.durationText)
                : (targetVideo.seconds || 0);
            const finalThumbnail = audioData.thumbnail || targetVideo.thumbnail;
            const finalSize = fmtSize(audioData.filesize || audioData.buffer.length);

            // 3. Susun Pesan Informasi
            let caption = `🎧 *YOUTUBE MUSIC PLAYER* 🎧\n\n`;
            caption += `🎵 *Judul:* ${finalTitle}\n`;
            caption += `👤 *Channel:* ${finalChannel}\n`;
            caption += `⏱️ *Durasi:* ${formatDuration(finalDuration)}\n`;
            caption += `💾 *Ukuran:* ${finalSize}\n`;
            caption += `🔗 *Link:* ${targetVideo.url}\n\n`;
            caption += `_Sedang mengirim audio, mohon tunggu..._`;

            // 4. Kirim Gambar Sampul (Thumbnail)
            await sock.sendMessage(m.key.remoteJid, {
                image: { url: finalThumbnail },
                caption: caption
            }, { quoted: m });

            // 5. Kirim Audio MP3
            await sock.sendMessage(m.key.remoteJid, {
                audio: audioData.buffer,
                mimetype: 'audio/mpeg',
                ptt: false
            }, { quoted: m });

        } catch (err) {
            await reply(`❌ *Gagal memutar lagu!*\nAlasan: ${err.message}`);
        }
    }
};
