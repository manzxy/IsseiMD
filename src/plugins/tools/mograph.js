const path = require('path');
const config = require('../../config');
const { downloadContentFromMessage } = require('../../lib/wa/mediaDownload');
const { unwrapMessage } = require('../../handler/parser');
const { formatBytes, runtime } = require('../../lib/core/utils');
const { logWarn, logInfo } = require('../../lib/core/logger');
const { parseColor } = require('../../lib/services/brat');
const bratVideo = require('../../lib/services/bratVideo');
const mograph = require('../../lib/services/mograph');

const ACCENT_RE = /(?:^|\s)(?:--(?:color|accent|warna)|-c)(?:=|\s+)([^\s]+)/i;
const OFFSET_RE = /(?:^|\s)--(?:offset|shift|geser)(?:=|\s+)(-?\d+(?:\.\d+)?)/i;
const START_RE = /(?:^|\s)(?:--(?:start|from|mulai|awal)|-s)(?:=|\s+)([^\s]+)/i;
const END_RE = /(?:^|\s)(?:--(?:end|to|sampai|akhir)|-e)(?:=|\s+)([^\s]+)/i;
const DOC_RE = /(?:^|\s)--(?:doc|document|file)(?=\s|$)/i;
const TIME_TOKEN = '\\d{1,3}(?::\\d{2}(?:[:.]\\d{1,3})?|[.]\\d{2}(?:[.,]\\d{1,3})?)';
const RANGE_TAIL_RE = new RegExp(`\\s+(${TIME_TOKEN})\\s+(${TIME_TOKEN})\\s*$`);
const RANGE_HEAD_RE = new RegExp(`^(${TIME_TOKEN})\\s+(${TIME_TOKEN})\\s+`);
const active = new Set();

const SCENE_LABEL = {
    intro: 'Intro sinematik',
    stack: 'Kinetic stack 3D',
    tiktok: 'TikTok FYP',
    ig: 'Kartu Instagram',
    x: 'Post X',
    spotify: 'Spotify player',
    wa: 'Chat WhatsApp',
    yt: 'YouTube player',
    telegram: 'Chat Telegram',
    discord: 'Discord embed',
    apple: 'Apple Music lyrics',
    soundcloud: 'SoundCloud player',
    comments: 'Panel komentar',
    chat: 'iMessage chat',
    threads: 'Post Threads',
    outro: 'Glitch + follow card'
};

function usage(prefix = '.') {
    return (
        `🎥 *MOGRAPH VIDEO* (TikTok-edit style)\n` +
        `━━━━━━━━━━━━━━\n` +
        `*Mode otomatis (judul lagu / link YouTube):*\n` +
        `• \`${prefix}mograph Hindia Evaluasi\`\n` +
        `• \`${prefix}mograph https://youtube.com/watch?v=...\`\n` +
        `• \`${prefix}mograph The Vamps Somebody To You --start 00:00 --end 00:35\`\n\n` +
        `*Mode manual (audio sendiri + lirik):*\n` +
        `• Reply audio lagu, lalu ketik:\n` +
        `  \`${prefix}mograph <lirik>\`\n` +
        `• atau kirim dokumen audio dengan caption:\n` +
        `  \`${prefix}mograph <lirik>\`\n` +
        `• Lirik multi-baris dan timestamp LRC didukung:\n` +
        `  \`[00:12.50] baris lirik\`\n\n` +
        `*Potong durasi (opsional):*\n` +
        `• \`--start 00:00 --end 00:35\`\n` +
        `• \`--start 00:00\` (sampai habis) • \`--end 00:35\` (dari awal)\n` +
        `• Bisa juga di akhir: \`${prefix}mograph Hindia Evaluasi 00:09 00:31\`\n` +
        `• Format: 00:09, 00.09, 1:02, 01:02:03, atau detik langsung (9 / 9.5)\n\n` +
        `*Opsi lain:*\n` +
        `• \`--color <warna>\` — warna aksen (default merah #E5383B)\n` +
        `• \`--offset <detik>\` — geser waktu lirik (mis. 0.5 / -0.5)\n` +
        `• \`--doc\` — kirim sebagai dokumen MP4 (lebih mudah diunduh)\n` +
        `• Contoh: \`${prefix}mograph Hindia Evaluasi --color pink --start 00:09 --end 00:31\`\n\n` +
        `*Gaya video:*\n` +
        `• Intro glow italic → kinetic stack 3D → rotasi platform: TikTok, Instagram, X, Spotify, WhatsApp, YouTube, Telegram, Discord, Apple Music, SoundCloud, Threads, panel komentar, iMessage → outro glitch + follow card\n` +
        `• Visual memakai artwork bot (\`assets/issei-art.jpg\`): backdrop blur, avatar, kartu lagu, thumbnail & like\n` +
        `• Ikon aplikasi sesuai brand di tiap scene, orbit ikon di intro, dan dock semua platform di outro\n` +
        `• Lirik dirapikan otomatis (kapitalisasi, tanda baca, pemenggalan seimbang), reveal/karaoke tepat waktu, bubble chat adaptif, partikel, glow, reaksi energi audio ringan\n` +
        `• Transisi khas tiap platform: zoom, glitch, flash, slash, orbit, slide-up, cinema, plane, pixel, focus, wave, panel, pop, strip; ringan, tidak monoton, dan durasinya adaptif\n` +
        `• Transisi antarbaris lembut, light leak + sparkle + aura per scene, dan sinkronisasi LRCLIB lebih ketat\n` +
        `• Lirik otomatis dari LRCLIB (sinkron LRC bila tersedia); audio dari yt-dlp / y2down.cc / ytmp4.si / flvto.world\n` +
        `• Output: MP4 ${mograph.WIDTH}×${mograph.HEIGHT} • 30fps • H.264 + AAC\n` +
        `• Maksimal ${Math.round(bratVideo.cfg().maxDurationSec / 60)} menit, audio ${Math.round(bratVideo.cfg().maxAudioBytes / 1024 / 1024)} MB.`
    );
}

function takeOption(input, re) {
    const m = input.match(re);
    if (!m) return { value: '', rest: input };
    return { value: m[1], rest: input.replace(m[0], ' ').replace(/[ \t]+/g, ' ').trim() };
}

function parseOptions(raw) {
    let working = String(raw || '').trim();
    const accentOpt = takeOption(working, ACCENT_RE);
    working = accentOpt.rest;
    const offsetOpt = takeOption(working, OFFSET_RE);
    working = offsetOpt.rest;
    const doc = DOC_RE.test(working);
    if (doc) working = working.replace(DOC_RE, ' ').replace(/[ \t]+/g, ' ').trim();
    const startOpt = takeOption(working, START_RE);
    working = startOpt.rest;
    const endOpt = takeOption(working, END_RE);
    working = endOpt.rest;
    let startRaw = startOpt.value;
    let endRaw = endOpt.value;
    if (!startRaw && !endRaw) {
        let range = working.match(RANGE_TAIL_RE);
        if (range && bratVideo.parseTimeInput(range[1]) !== null && bratVideo.parseTimeInput(range[2]) !== null) {
            startRaw = range[1];
            endRaw = range[2];
            working = working.slice(0, range.index).trim();
        } else {
            range = working.match(RANGE_HEAD_RE);
            if (range && bratVideo.parseTimeInput(range[1]) !== null && bratVideo.parseTimeInput(range[2]) !== null) {
                startRaw = range[1];
                endRaw = range[2];
                working = working.slice(range[0].length).trim();
            }
        }
    }
    return { text: working.trim(), accentRaw: accentOpt.value, offsetRaw: offsetOpt.value, startRaw, endRaw, doc };
}

function findAudio(m, quoted) {
    const own = unwrapMessage(m?.message) || {};
    const q = quoted?.message || {};
    const ownAudio = own.audioMessage || null;
    const qAudio = q.audioMessage || null;
    const ownDoc = own.documentMessage && /^audio\//i.test(own.documentMessage.mimetype || '') ? own.documentMessage : null;
    const qDoc = q.documentMessage && /^audio\//i.test(q.documentMessage.mimetype || '') ? q.documentMessage : null;
    const node = ownAudio || qAudio || ownDoc || qDoc;
    if (!node) return null;
    const isDoc = node === ownDoc || node === qDoc;
    return { node, type: isDoc ? 'document' : 'audio', mimetype: node.mimetype || 'audio/mpeg', fileName: node.fileName || '' };
}

async function streamToBuffer(stream) {
    const chunks = [];
    for await (const c of stream) chunks.push(Buffer.from(c));
    return Buffer.concat(chunks);
}

function formatDuration(sec) {
    const t = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
}

async function deliver(sock, from, m, res, caption, asDoc = false) {
    const fileName = `mograph-${Date.now()}.mp4`;
    if (asDoc) {
        await sock.sendMessage(from, { document: res.buffer, mimetype: 'video/mp4', fileName, caption: `${caption}\n📎 _Dikirim sebagai dokumen MP4._` }, { quoted: m });
        return;
    }
    try {
        const payload = {
            video: res.buffer,
            mimetype: 'video/mp4',
            caption,
            seconds: Math.max(1, Math.round(res.durationSec)),
            width: res.width,
            height: res.height
        };
        if (res.thumbnail && Buffer.isBuffer(res.thumbnail)) payload.jpegThumbnail = res.thumbnail;
        await sock.sendMessage(from, payload, { quoted: m });
        logInfo('MOGRAPH', `Video terkirim: ${res.width}×${res.height} • ${res.durationSec.toFixed(1)}dtk • ${formatBytes(res.buffer.length)}${res.thumbnail ? ` • thumbnail ${res.thumbnail.length}B` : ''}`);
    } catch (err) {
        logWarn('MOGRAPH', `Gagal kirim video, fallback dokumen: ${err?.message || err}`);
        await sock.sendMessage(from, { document: res.buffer, mimetype: 'video/mp4', fileName, caption: `${caption}\n\n_Dikirim sebagai dokumen karena gagal dikirim sebagai video._` }, { quoted: m });
    }
}

function sceneSummary(res) {
    const counts = {};
    for (const s of res.scenes || []) counts[s.type] = (counts[s.type] || 0) + 1;
    return Object.entries(counts)
        .map(([type, n]) => `${SCENE_LABEL[type] || type}${n > 1 ? ` ×${n}` : ''}`)
        .join(' → ');
}

function captionFor({ title, artist, result, lyricSource, songSource, offsetSec = 0 }) {
    return (
        `🎥 *MOGRAPH VIDEO*\n` +
        `━━━━━━━━━━━━━━\n` +
        `🎵 *Lagu:* ${title || '-'}\n` +
        (artist ? `👤 *Artis:* ${artist}\n` : '') +
        `⏱️ *Durasi:* ${formatDuration(result.durationSec)}\n` +
        `📝 *Lirik:* ${result.segments.length} baris${lyricSource ? ` (${lyricSource})` : ''}\n` +
        `🎨 *Aksen:* ${result.accent}\n` +
        `⚙️ *Render:* ${result.width}×${result.height} • ${result.fps}fps\n` +
        `🎬 *Scene:* ${sceneSummary(result)}\n` +
        (offsetSec ? `↔️ *Offset lirik:* ${offsetSec > 0 ? '+' : ''}${offsetSec} dtk\n` : '') +
        (songSource ? `🛰️ *Sumber lagu:* ${songSource}\n` : '') +
        (result.clipped ? `✂️ *Potongan:* ${bratVideo.formatClock(result.clipStart)} – ${bratVideo.formatClock(result.clipEnd)}\n` : '')
    );
}

async function processOptions(raw) {
    const opts = parseOptions(raw);
    const accent = opts.accentRaw ? parseColor(opts.accentRaw) : null;
    if (opts.accentRaw && !accent) return { error: `❌ Warna aksen *${opts.accentRaw}* tidak valid. Gunakan hex \`#RRGGBB\` atau nama warna.` };
    const offsetSec = opts.offsetRaw ? Number(opts.offsetRaw) : 0;
    if (!Number.isFinite(offsetSec) || Math.abs(offsetSec) > 60) return { error: '❌ Offset lirik harus angka antara -60 sampai 60 detik.' };
    const startSec = opts.startRaw ? bratVideo.parseTimeInput(opts.startRaw) : 0;
    const endSec = opts.endRaw ? bratVideo.parseTimeInput(opts.endRaw) : null;
    if (opts.startRaw && startSec === null) return { error: `❌ Waktu mulai *${opts.startRaw}* tidak valid.\nContoh: 00:09, 00.09, 1:02, 01:02:03, atau 9` };
    if (opts.endRaw && endSec === null) return { error: `❌ Waktu selesai *${opts.endRaw}* tidak valid.\nContoh: 00:31, 00.31, 1:02, 01:02:03, atau 31` };
    if (endSec !== null && endSec <= startSec) return { error: '❌ Waktu selesai harus lebih besar dari waktu mulai.' };
    return { ...opts, accent, offsetSec, startSec, endSec };
}

module.exports = {
    name: 'Mograph Video',
    command: ['mograph', 'mg', 'mographvideo'],
    category: 'tools',
    description: 'Buat video motion graphics ala TikTok edit (intro, kinetic stack, IG, chat, Spotify, WA, YouTube, komentar, glitch outro)',
    usage: '.mograph <judul lagu/link>  |  reply audio + .mograph <lirik>',
    limit: 1,
    async execute(sock, m, { from, text, quoted, prefix, reply, senderNumber }) {
        const raw = String(text || '').trim();
        if (/^(help|bantuan|fitur|panduan)$/i.test(raw)) return await reply(usage(prefix));
        const audio = findAudio(m, quoted);
        if (!raw && !audio) return await reply(usage(prefix));

        const opts = await processOptions(raw);
        if (opts.error) return await reply(opts.error);
        const { accent, offsetSec, startSec, endSec } = opts;
        const clipLabel = (startSec > 0 || endSec !== null) ? `✂️ *Potongan:* ${bratVideo.formatClock(startSec)} – ${endSec !== null ? bratVideo.formatClock(endSec) : 'akhir'}\n` : '';

        const key = String(senderNumber || from || 'user');
        if (active.has(key)) return await reply('⏳ Mograph milikmu masih diproses. Tunggu sampai selesai, ya.');
        active.add(key);
        const started = Date.now();
        try {
            if (audio) {
                if (!opts.text) {
                    return await reply(`❌ Lirik belum ada.\n\nReply audio dengan:\n\`${prefix}mograph <lirik>\`\n\nContoh:\n\`${prefix}mograph halo dunia\nini baris kedua\`\n\nAtau kirim judul lagu untuk otomatis:\n\`${prefix}mograph Hindia Evaluasi\``);
                }
                const lyrics = opts.text;
                if (lyrics.length > 12000) return await reply('❌ Lirik terlalu panjang (maks 12.000 karakter).');
                await reply(`⏳ *Menyiapkan MOGRAPH VIDEO...*\n🎵 Audio: pesan kamu\n📝 Lirik: ${lyrics.split(/\r?\n/).filter((l) => l.trim()).length} baris\n🎨 Aksen: ${accent || mograph.DEFAULT_ACCENT}\n${clipLabel}\n_Mohon tunggu, render motion graphics bisa beberapa puluh detik._`);
                if (sock.mediaOk && !sock.mediaOk()) return await reply('🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
                const stream = await downloadContentFromMessage(audio.node, audio.type);
                const audioBuffer = await streamToBuffer(stream);
                if (!audioBuffer.length) return await reply('❌ Gagal mengunduh audio dari pesan.');
                const baseName = audio.fileName ? path.basename(audio.fileName, path.extname(audio.fileName)) : '';
                const title = baseName || 'lagu';
                const res = await mograph.makeMographVideo({
                    audioBuffer,
                    audioExt: bratVideo.extFromMime(audio.mimetype, audio.fileName),
                    lyricsText: lyrics,
                    title,
                    accent,
                    offsetSec,
                    startSec,
                    endSec,
                    botName: config.botName
                });
                const caption = captionFor({ title: res.title, artist: '', result: res, lyricSource: 'manual', songSource: 'audio pesan', offsetSec }) +
                    `⏱️ *Proses:* ${runtime(Math.max(1, Math.round((Date.now() - started) / 1000)))}\n📦 *Ukuran video:* ${formatBytes(res.buffer.length)}`;
                await deliver(sock, from, m, res, caption, opts.doc);
                return;
            }

            const query = opts.text;
            if (!query) return await reply(usage(prefix));
            await reply(`⏳ *MOGRAPH VIDEO — mode otomatis*\n🎵 Mencari lagu: *${query}*\n📝 Mencari lirik di LRCLIB...\n${clipLabel}\n_Mohon tunggu, proses bisa beberapa puluh detik._`);
            let song;
            try {
                song = await bratVideo.resolveSong(query);
            } catch (err) {
                return await reply(`❌ Gagal mencari/mengunduh lagu: ${err.message}\n\nAlternatif: reply audio lagu lalu ketik \`${prefix}mograph <lirik>\`.`);
            }
            const lyr = await bratVideo.fetchLyrics(song.title, song.channel, song.durationSec);
            if (!lyr) return await reply(`❌ Lirik otomatis untuk *${song.title}* tidak ditemukan.\n\nKirim/reply audio lagu lalu ketik:\n\`${prefix}mograph <lirik>\``);
            const res = await mograph.makeMographVideo({
                audioBuffer: song.buffer,
                audioExt: song.audioExt || 'mp3',
                syncedLyrics: lyr.syncedLyrics || '',
                plainLyrics: lyr.plainLyrics || '',
                title: song.title,
                artist: lyr.artistName || song.channel || '',
                accent,
                offsetSec,
                startSec,
                endSec,
                botName: config.botName
            });
            const displayTitle = bratVideo.songTitleOnly(song.title, lyr.artistName || song.channel || '') || bratVideo.songTitleOnly(lyr.trackName || '') || song.title;
            const displayArtist = bratVideo.artistFromTitle(song.title, lyr.artistName || song.channel || '');
            const lyricSource = lyr.syncedLyrics ? 'LRCLIB sinkron' : 'LRCLIB teks';
            const caption = captionFor({
                title: displayTitle,
                artist: displayArtist,
                result: res,
                lyricSource,
                songSource: song.source,
                offsetSec
            }) +
                `⏱️ *Proses:* ${runtime(Math.max(1, Math.round((Date.now() - started) / 1000)))}\n📦 *Ukuran video:* ${formatBytes(res.buffer.length)}`;
            await deliver(sock, from, m, res, caption, opts.doc);
        } catch (err) {
            await reply(`❌ *Gagal membuat MOGRAPH VIDEO*\n\n${err.message}`);
        } finally {
            active.delete(key);
        }
    },
    _parseOptions: parseOptions,
    _findAudio: findAudio,
    _usage: usage
};
