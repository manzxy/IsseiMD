const path = require('path');
const config = require('../../config');
const { downloadContentFromMessage } = require('../../lib/wa/mediaDownload');
const { unwrapMessage } = require('../../handler/parser');
const { formatBytes, runtime } = require('../../lib/core/utils');
const { logWarn } = require('../../lib/core/logger');
const { parseColor, contrastInk, DEFAULT_BG } = require('../../lib/services/brat');
const bratVideo = require('../../lib/services/bratVideo');

const COLOR_RE = /(?:^|\s)(?:--(?:color|bg|warna)|-c)(?:=|\s+)([^\s]+)/i;
const INK_RE = /(?:^|\s)(?:--(?:text|fg|teks)|-t)(?:=|\s+)([^\s]+)/i;
const OFFSET_RE = /(?:^|\s)--(?:offset|shift|geser)(?:=|\s+)(-?\d+(?:\.\d+)?)/i;
const DOC_RE = /(?:^|\s)--(?:doc|document|file)(?=\s|$)/i;
const START_RE = /(?:^|\s)(?:--(?:start|from|mulai|awal)|-s)(?:=|\s+)([^\s]+)/i;
const END_RE = /(?:^|\s)(?:--(?:end|to|sampai|akhir)|-e)(?:=|\s+)([^\s]+)/i;
const TIME_TOKEN = '\\d{1,3}(?::\\d{2}(?:[:.]\\d{1,3})?|[.]\\d{2}(?:[.,]\\d{1,3})?)';
const RANGE_TAIL_RE = new RegExp(`\\s+(${TIME_TOKEN})\\s+(${TIME_TOKEN})\\s*$`);
const RANGE_HEAD_RE = new RegExp(`^(${TIME_TOKEN})\\s+(${TIME_TOKEN})\\s+`);
const active = new Set();

function usage(prefix = '.') {
    return (
        `🎬 *BRAT VIDEO*\n` +
        `━━━━━━━━━━━━━━\n` +
        `*Mode otomatis (cari lagu + lirik):*\n` +
        `• \`${prefix}bratvideo <judul lagu>\`\n` +
        `• \`${prefix}bratvideo <link youtube>\`\n` +
        `• Contoh: \`${prefix}bratvideo Hindia Evaluasi\`\n\n` +
        `*Mode manual (audio sendiri + lirik):*\n` +
        `• Reply audio lagu, lalu ketik:\n` +
        `  \`${prefix}bratvideo <lirik>\`\n` +
        `• atau kirim dokumen audio dengan caption:\n` +
        `  \`${prefix}bratvideo <lirik>\`\n` +
        `• Lirik bisa multi-baris dan memakai timestamp LRC:\n` +
        `  \`[00:12.50] baris lirik\`\n\n` +
        `*Potong durasi (opsional):*\n` +
        `• \`--start 00:09 --end 00:31\`\n` +
        `• \`--start 00:09\` (sampai habis) • \`--end 00:31\` (dari awal)\n` +
        `• Bisa juga di akhir: \`${prefix}bratvideo Hindia Evaluasi 00:09 00:31\`\n` +
        `• Format: 00:09, 00.09, 1:02, 01:02:03, atau detik langsung (9 / 9.5)\n\n` +
        `*Opsi warna & lain:*\n` +
        `• \`--color <warna>\` — latar (default putih)\n` +
        `• \`--text <warna>\` — teks (otomatis kontras)\n` +
        `• \`--offset <detik>\` — geser waktu lirik (mis. 0.5 / -0.5)\n` +
        `• \`--doc\` — kirim sebagai dokumen MP4 (lebih mudah diunduh)\n` +
        `• Contoh: \`${prefix}bratvideo Hindia Evaluasi --color pink\`\n` +
        `• atau \`${prefix}bratvideo --start 00:09 --end 00:31 --color #8ACE00 Hindia Evaluasi\`\n\n` +
        `*Catatan:*\n` +
        `• Lirik otomatis diambil dari LRCLIB (sinkron LRC bila tersedia).\n` +
        `• Audio otomatis diunduh dari YouTube via yt-dlp / y2down.cc / ytmp4.si / flvto.world.\n` +
        `• Lirik biasa tanpa timestamp akan dibagi rata sepanjang durasi lagu.\n` +
        `• Output: video MP4 ${bratVideo.DEFAULT_VIDEO_SIZE}×${bratVideo.DEFAULT_VIDEO_SIZE}, ${bratVideo.DEFAULT_FPS}fps, H.264 + AAC.\n` +
        `• Maksimal durasi ${Math.round(bratVideo.cfg().maxDurationSec / 60)} menit, audio ${Math.round(bratVideo.cfg().maxAudioBytes / 1024 / 1024)} MB.`
    );
}

function takeOption(input, re) {
    const m = input.match(re);
    if (!m) return { value: '', rest: input };
    return { value: m[1], rest: input.replace(m[0], ' ').replace(/[ \t]+/g, ' ').trim() };
}

function parseOptions(raw) {
    let working = String(raw || '').trim();
    const colorOpt = takeOption(working, COLOR_RE);
    working = colorOpt.rest;
    const inkOpt = takeOption(working, INK_RE);
    working = inkOpt.rest;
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
    return { text: working.trim(), bgRaw: colorOpt.value, inkRaw: inkOpt.value, offsetRaw: offsetOpt.value, startRaw, endRaw, doc };
}

async function streamToBuffer(stream) {
    const chunks = [];
    for await (const c of stream) chunks.push(Buffer.from(c));
    return Buffer.concat(chunks);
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
    return {
        node,
        type: isDoc ? 'document' : 'audio',
        mimetype: node.mimetype || 'audio/mpeg',
        fileName: node.fileName || ''
    };
}

function formatDuration(sec) {
    const t = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
}

function captionFor({ title, artist, result, lyricSource, songSource, offsetSec = 0 }) {
    return (
        `🎬 *BRAT VIDEO*\n` +
        `━━━━━━━━━━━━━━\n` +
        `🎵 *Lagu:* ${title || '-'}\n` +
        (artist ? `👤 *Artis:* ${artist}\n` : '') +
        `⏱️ *Durasi:* ${formatDuration(result.durationSec)}\n` +
        `📝 *Lirik:* ${result.segments.length} segmen${lyricSource ? ` (${lyricSource})` : ''}\n` +
        `🎨 *Warna:* ${result.bg} / ${result.ink}\n` +
        `⚙️ *Render:* ${result.size}×${result.size} • ${result.fps}fps\n` +
        (offsetSec ? `↔️ *Offset lirik:* ${offsetSec > 0 ? '+' : ''}${offsetSec} dtk\n` : '') +
        (songSource ? `🛰️ *Sumber lagu:* ${songSource}\n` : '') +
        (result.clipped ? `✂️ *Potongan:* ${bratVideo.formatClock(result.clipStart)} – ${bratVideo.formatClock(result.clipEnd)}\n` : '')
    );
}


async function deliver(sock, from, m, res, caption, asDoc = false) {
    const fileName = `bratvideo-${Date.now()}.mp4`;
    if (asDoc) {
        await sock.sendMessage(from, {
            document: res.buffer,
            mimetype: 'video/mp4',
            fileName,
            caption: `${caption}\n📎 _Dikirim sebagai dokumen MP4._`
        }, { quoted: m });
        return;
    }
    try {
        await sock.sendMessage(from, {
            video: res.buffer,
            mimetype: 'video/mp4',
            caption,
            seconds: Math.max(1, Math.round(res.durationSec)),
            width: res.size,
            height: res.size
        }, { quoted: m });
    } catch (err) {
        logWarn('BRATVIDEO', `Gagal kirim video, fallback dokumen: ${err?.message || err}`);
        await sock.sendMessage(from, {
            document: res.buffer,
            mimetype: 'video/mp4',
            fileName,
            caption: `${caption}\n\n_Dikirim sebagai dokumen karena gagal dikirim sebagai video._`
        }, { quoted: m });
    }
}

module.exports = {
    name: 'Brat Video',
    command: ['bratvideo', 'bratvid'],
    category: 'tools',
    description: 'Buat video lirik lagu bergaya BRAT dari judul lagu/link YouTube atau audio + lirik manual',
    usage: '.bratvideo <judul lagu/link>  |  reply audio + .bratvideo <lirik>',
    limit: 1,
    async execute(sock, m, { from, text, quoted, prefix, reply, senderNumber }) {
        const raw = String(text || '').trim();
        if (/^(help|bantuan|fitur|panduan)$/i.test(raw)) return await reply(usage(prefix));
        const audio = findAudio(m, quoted);
        if (!raw && !audio) return await reply(usage(prefix));

        const opts = parseOptions(raw);
        const bg = opts.bgRaw ? parseColor(opts.bgRaw) : DEFAULT_BG;
        if (opts.bgRaw && !bg) return await reply(`❌ Warna latar *${opts.bgRaw}* tidak valid. Gunakan hex \`#RRGGBB\` atau nama warna.`);
        const ink = opts.inkRaw ? parseColor(opts.inkRaw) : (bg ? contrastInk(bg) : null);
        if (opts.inkRaw && !ink) return await reply(`❌ Warna teks *${opts.inkRaw}* tidak valid. Gunakan hex \`#RRGGBB\` atau nama warna.`);
        const offsetSec = opts.offsetRaw ? Number(opts.offsetRaw) : 0;
        if (!Number.isFinite(offsetSec) || Math.abs(offsetSec) > 60) return await reply('❌ Offset lirik harus angka antara -60 sampai 60 detik.');
        const startSec = opts.startRaw ? bratVideo.parseTimeInput(opts.startRaw) : 0;
        const endSec = opts.endRaw ? bratVideo.parseTimeInput(opts.endRaw) : null;
        if (opts.startRaw && startSec === null) return await reply(`❌ Waktu mulai *${opts.startRaw}* tidak valid.\nContoh: 00:09, 00.09, 1:02, 01:02:03, atau 9`);
        if (opts.endRaw && endSec === null) return await reply(`❌ Waktu selesai *${opts.endRaw}* tidak valid.\nContoh: 00:31, 00.31, 1:02, 01:02:03, atau 31`);
        if (endSec !== null && endSec <= startSec) return await reply('❌ Waktu selesai harus lebih besar dari waktu mulai.');
        const clipLabel = (startSec > 0 || endSec !== null) ? `✂️ *Potongan:* ${bratVideo.formatClock(startSec)} – ${endSec !== null ? bratVideo.formatClock(endSec) : 'akhir'}\n` : '';

        const key = String(senderNumber || from || 'user');
        if (active.has(key)) return await reply('⏳ BRAT Video milikmu masih diproses. Tunggu sampai selesai, ya.');
        active.add(key);
        const started = Date.now();
        try {
            if (audio) {
                if (!opts.text) {
                    return await reply(`❌ Lirik belum ada.\n\nReply audio dengan:\n\`${prefix}bratvideo <lirik>\`\n\nContoh:\n\`${prefix}bratvideo halo dunia\nini baris kedua\`\n\nAtau kirim judul lagu untuk otomatis:\n\`${prefix}bratvideo Hindia Evaluasi\``);
                }
                const lyrics = opts.text;
                if (lyrics.length > 12000) return await reply('❌ Lirik terlalu panjang (maks 12.000 karakter).');
                await reply(`⏳ *Menyiapkan BRAT Video...*\n🎵 Audio: pesan kamu\n📝 Lirik: ${lyrics.split(/\r?\n/).filter((l) => l.trim()).length} baris\n🎨 Warna: ${bg} / ${ink}\n${clipLabel}\n_Mohon tunggu, proses render video bisa beberapa puluh detik._`);
                if (sock.mediaOk && !sock.mediaOk()) return await reply('🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
                const stream = await downloadContentFromMessage(audio.node, audio.type);
                const audioBuffer = await streamToBuffer(stream);
                if (!audioBuffer.length) return await reply('❌ Gagal mengunduh audio dari pesan.');
                const baseName = audio.fileName ? path.basename(audio.fileName, path.extname(audio.fileName)) : '';
                const title = baseName || 'lagu';
                const res = await bratVideo.makeVideo({
                    audioBuffer,
                    audioExt: bratVideo.extFromMime(audio.mimetype, audio.fileName),
                    lyricsText: lyrics,
                    title,
                    bg,
                    ink,
                    offsetSec,
                    startSec,
                    endSec
                });
                const caption = captionFor({ title, artist: '', result: res, lyricSource: 'manual', songSource: 'audio pesan', offsetSec }) +
                    `⏱️ *Proses:* ${runtime(Math.max(1, Math.round((Date.now() - started) / 1000)))}\n📦 *Ukuran video:* ${formatBytes(res.buffer.length)}`;
                await deliver(sock, from, m, res, caption, opts.doc);
                return;
            }

            const query = opts.text;
            if (!query) return await reply(usage(prefix));
            const asking = `⏳ *BRAT Video — mode otomatis*\n🎵 Mencari lagu: *${query}*\n📝 Mencari lirik di LRCLIB...\n${clipLabel}\n_Mohon tunggu, proses bisa beberapa puluh detik._`;
            await reply(asking);
            let song;
            try {
                song = await bratVideo.resolveSong(query);
            } catch (err) {
                return await reply(`❌ Gagal mencari/mengunduh lagu: ${err.message}\n\nAlternatif: reply audio lagu lalu ketik \`${prefix}bratvideo <lirik>\`.`);
            }
            const lyr = await bratVideo.fetchLyrics(song.title, song.channel, song.durationSec);
            if (!lyr) {
                return await reply(`❌ Lirik otomatis untuk *${song.title}* tidak ditemukan.\n\nKirim/reply audio lagu lalu ketik:\n\`${prefix}bratvideo <lirik>\``);
            }
            const res = await bratVideo.makeVideo({
                audioBuffer: song.buffer,
                audioExt: song.audioExt || 'mp3',
                syncedLyrics: lyr.syncedLyrics || '',
                plainLyrics: lyr.plainLyrics || '',
                title: song.title,
                bg,
                ink,
                offsetSec,
                startSec,
                endSec
            });
            const lyricSource = lyr.syncedLyrics ? 'LRCLIB sinkron' : 'LRCLIB teks';
            const displayTitle = bratVideo.songTitleOnly(song.title, lyr.artistName || song.channel || '') || bratVideo.songTitleOnly(lyr.trackName || '') || song.title;
            const displayArtist = bratVideo.artistFromTitle(song.title, lyr.artistName || song.channel || '');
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
            await reply(`❌ *Gagal membuat BRAT Video*\n\n${err.message}`);
        } finally {
            active.delete(key);
        }
    },
    _parseOptions: parseOptions,
    _findAudio: findAudio,
    _usage: usage
};
