const path = require('path');
const { downloadContentFromMessage } = require('../../lib/wa/mediaDownload');
const { unwrapMessage } = require('../../handler/parser');
const { formatBytes, runtime } = require('../../lib/core/utils');
const { logWarn, logInfo } = require('../../lib/core/logger');
const bratVideo = require('../../lib/services/bratVideo');
const vscodeVideo = require('../../lib/services/vscodeVideo');
const vscodeCanvas = require('../../lib/services/vscodeCanvas');

const OFFSET_RE = /(?:^|\s)--(?:offset|shift|geser)(?:=|\s+)(-?\d+(?:\.\d+)?)/i;
const START_RE = /(?:^|\s)(?:--(?:start|from|mulai|awal)|-s)(?:=|\s+)([^\s]+)/i;
const END_RE = /(?:^|\s)(?:--(?:end|to|sampai|akhir)|-e)(?:=|\s+)([^\s]+)/i;
const DOC_RE = /(?:^|\s)--(?:doc|document|file)(?=\s|$)/i;
const active = new Set();

function usage(prefix = '.') {
    return vscodeCanvas.usage(prefix);
}

function takeOption(input, re) {
    const m = input.match(re);
    if (!m) return { value: '', rest: input };
    return { value: m[1], rest: input.replace(m[0], ' ').replace(/[ \t]+/g, ' ').trim() };
}

function cleanTextOption(value) {
    return String(value || '').replace(/^["'“”]+|["'“”]+$/g, '').trim();
}

function parseOptions(raw) {
    let working = String(raw || '').trim();
    const titleOpt = vscodeCanvas.takeTextOption(working, 'judul|title|lagu');
    working = titleOpt.rest;
    const artistOpt = vscodeCanvas.takeTextOption(working, 'artis|artist|penyanyi');
    working = artistOpt.rest;
    const offsetOpt = takeOption(working, OFFSET_RE);
    working = offsetOpt.rest;
    const startOpt = takeOption(working, START_RE);
    working = startOpt.rest;
    const endOpt = takeOption(working, END_RE);
    working = endOpt.rest;
    const doc = DOC_RE.test(working);
    if (doc) working = working.replace(DOC_RE, ' ').replace(/[ \t]+/g, ' ').trim();
    working = working.replace(/^\s*\|+\s*/, '').replace(/\s*\|+\s*$/, '').trim();

    const offsetSec = offsetOpt.value ? Number(offsetOpt.value) : 0;
    if (!Number.isFinite(offsetSec) || Math.abs(offsetSec) > 60) {
        return { error: '❌ Offset lirik harus angka antara -60 sampai 60 detik.' };
    }
    const startSec = startOpt.value ? bratVideo.parseTimeInput(startOpt.value) : 0;
    const endSec = endOpt.value ? bratVideo.parseTimeInput(endOpt.value) : null;
    if (startOpt.value && startSec === null) {
        return { error: `❌ Waktu mulai *${startOpt.value}* tidak valid.\nContoh: 00:09, 00.09, 1:02, 01:02:03, atau 9` };
    }
    if (endOpt.value && endSec === null) {
        return { error: `❌ Waktu selesai *${endOpt.value}* tidak valid.\nContoh: 00:31, 00.31, 1:02, 01:02:03, atau 31` };
    }
    if (endSec !== null && endSec <= startSec) {
        return { error: '❌ Waktu selesai harus lebih besar dari waktu mulai.' };
    }
    return {
        text: working,
        title: cleanTextOption(titleOpt.value),
        artist: cleanTextOption(artistOpt.value),
        offsetSec,
        startSec,
        endSec,
        doc
    };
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
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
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
    const fileName = `vscode-lyric-${Date.now()}.mp4`;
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
        logInfo('VSCODE', `Video terkirim: ${res.width}×${res.height} • ${res.durationSec.toFixed(1)}dtk • ${formatBytes(res.buffer.length)}${res.thumbnail ? ` • thumbnail ${res.thumbnail.length}B` : ''}`);
    } catch (err) {
        logWarn('VSCODE', `Gagal kirim video, fallback dokumen: ${err?.message || err}`);
        await sock.sendMessage(from, {
            document: res.buffer,
            mimetype: 'video/mp4',
            fileName,
            caption: `${caption}\n\n_Dikirim sebagai dokumen karena gagal dikirim sebagai video._`
        }, { quoted: m });
    }
}

function captionFor({ title, artist, result, lyricSource, songSource, offsetSec = 0 }) {
    return [
        '💻 *VS CODE LYRIC VIDEO*',
        '━━━━━━━━━━━━━━',
        `🎵 *Lagu:* ${title || '-'}`,
        artist ? `👤 *Artis:* ${artist}` : '',
        `⏱️ *Durasi:* ${formatDuration(result.durationSec)}`,
        `📝 *Lirik:* ${result.segments.length} baris${lyricSource ? ` (${lyricSource})` : ''}`,
        `⚙️ *Render:* ${result.width}×${result.height} • ${result.fps}fps`,
        '🎨 *Gaya:* Rose Code 9:16 + kode JS asli + efek & transisi halus',
        offsetSec ? `↔️ *Offset lirik:* ${offsetSec > 0 ? '+' : ''}${offsetSec} dtk` : '',
        songSource ? `🛰️ *Sumber lagu:* ${songSource}` : '',
        result.clipped ? `✂️ *Potongan:* ${bratVideo.formatClock(result.clipStart)} – ${bratVideo.formatClock(result.clipEnd)}` : ''
    ].filter(Boolean).join('\n');
}

module.exports = {
    name: 'VS Code Lyric Video',
    command: ['vscode', 'code', 'codeeditor'],
    category: 'tools',
    description: 'Buat video lirik bergaya code editor Rose Code yang mengetik lirik lagu secara sinkron',
    usage: '.vscode <judul lagu/link>  |  reply audio + .vscode <lirik>',
    limit: 1,
    async execute(sock, m, { from, text, quoted, prefix, reply, senderNumber }) {
        const raw = String(text || '').trim();
        if (/^(help|bantuan|fitur|panduan)$/i.test(raw)) return await reply(usage(prefix));
        const audio = findAudio(m, quoted);
        if (!raw && !audio) return await reply(usage(prefix));

        const opts = parseOptions(raw);
        if (opts.error) return await reply(opts.error);
        const { offsetSec, startSec, endSec } = opts;
        const clipLabel = (startSec > 0 || endSec !== null)
            ? `✂️ *Potongan:* ${bratVideo.formatClock(startSec)} – ${endSec !== null ? bratVideo.formatClock(endSec) : 'akhir'}\n`
            : '';

        const key = String(senderNumber || from || 'user');
        if (active.has(key)) return await reply('⏳ VS Code Lyric Video milikmu masih diproses. Tunggu sampai selesai, ya.');
        active.add(key);
        const started = Date.now();
        try {
            if (audio) {
                if (!opts.text) {
                    return await reply(`❌ Lirik belum ada.\n\nReply audio dengan:\n\`${prefix}vscode <lirik>\`\n\nContoh:\n\`${prefix}vscode halo dunia | ini baris kedua\`\n\nAtau kirim judul lagu untuk otomatis:\n\`${prefix}vscode Hindia Evaluasi\``);
                }
                const lyricsRaw = opts.text;
                if (lyricsRaw.length > 12000) return await reply('❌ Lirik terlalu panjang (maks 12.000 karakter).');
                const lyricsText = lyricsRaw.replace(/\s*\|\s*/g, '\n');
                const lineCount = lyricsText.split(/\r?\n/).filter((l) => l.trim()).length;
                await reply(
                    `⏳ *Menyiapkan VS CODE LYRIC VIDEO...*\n` +
                    `🎵 Audio: pesan kamu\n` +
                    `📝 Lirik: ${lineCount} baris\n` +
                    `${clipLabel}` +
                    `_Mohon tunggu, render video VS Code bisa beberapa puluh detik._`
                );
                if (sock.mediaOk && !sock.mediaOk()) return await reply('🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');
                const stream = await downloadContentFromMessage(audio.node, audio.type);
                const audioBuffer = await streamToBuffer(stream);
                if (!audioBuffer.length) return await reply('❌ Gagal mengunduh audio dari pesan.');
                const baseName = audio.fileName ? path.basename(audio.fileName, path.extname(audio.fileName)) : '';
                const title = opts.title || baseName || 'lagu';
                const artist = opts.artist || '';
                const res = await vscodeVideo.makeVscodeVideo({
                    audioBuffer,
                    audioExt: bratVideo.extFromMime(audio.mimetype, audio.fileName),
                    lyricsText,
                    title,
                    artist,
                    offsetSec,
                    startSec,
                    endSec
                });
                const caption = captionFor({
                    title: res.title,
                    artist: res.artist,
                    result: res,
                    lyricSource: 'manual',
                    songSource: 'audio pesan',
                    offsetSec
                }) +
                    `⏱️ *Proses:* ${runtime(Math.max(1, Math.round((Date.now() - started) / 1000)))}\n` +
                    `📦 *Ukuran video:* ${formatBytes(res.buffer.length)}`;
                await deliver(sock, from, m, res, caption, opts.doc);
                return;
            }

            const query = opts.text || opts.title;
            if (!query) return await reply(usage(prefix));
            await reply(
                `⏳ *VS CODE LYRIC VIDEO — mode otomatis*\n` +
                `🎵 Mencari lagu: *${query}*\n` +
                `📝 Mencari lirik di LRCLIB...\n` +
                `${clipLabel}` +
                `_Mohon tunggu, proses bisa beberapa puluh detik._`
            );
            let song;
            try {
                song = await bratVideo.resolveSong(query);
            } catch (err) {
                return await reply(`❌ Gagal mencari/mengunduh lagu: ${err.message}\n\nAlternatif: reply audio lagu lalu ketik \`${prefix}vscode <lirik>\`.`);
            }
            const lyr = await bratVideo.fetchLyrics(song.title, song.channel, song.durationSec);
            if (!lyr) {
                return await reply(`❌ Lirik otomatis untuk *${song.title}* tidak ditemukan.\n\nKirim/reply audio lagu lalu ketik:\n\`${prefix}vscode <lirik>\``);
            }
            const res = await vscodeVideo.makeVscodeVideo({
                audioBuffer: song.buffer,
                audioExt: song.audioExt || 'mp3',
                syncedLyrics: lyr.syncedLyrics || '',
                plainLyrics: lyr.plainLyrics || '',
                title: song.title,
                artist: opts.artist || lyr.artistName || song.channel || '',
                offsetSec,
                startSec,
                endSec
            });
            const displayTitle = bratVideo.songTitleOnly(song.title, lyr.artistName || song.channel || '') ||
                bratVideo.songTitleOnly(lyr.trackName || '') || song.title;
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
                `⏱️ *Proses:* ${runtime(Math.max(1, Math.round((Date.now() - started) / 1000)))}\n` +
                `📦 *Ukuran video:* ${formatBytes(res.buffer.length)}`;
            await deliver(sock, from, m, res, caption, opts.doc);
        } catch (err) {
            await reply(`❌ *Gagal membuat VS CODE LYRIC VIDEO*\n\n${err.message}`);
        } finally {
            active.delete(key);
        }
    },
    _parseOptions: parseOptions,
    _findAudio: findAudio,
    _usage: usage
};
