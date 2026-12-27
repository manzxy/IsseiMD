/**
 * AI MUSIC — generator lagu & lirik lewat SonivaMusic (lib/services/aiMusic).
 *
 * Perintah:
 *   .aimusic                    → bantuan
 *   .aimusic create <deskripsi> [| genre=Pop mood=Happy gender=female ...]
 *   .aimusic fromlyrics <judul> | <lirik>
 *   .aimusic lyrics <prompt>    → tulis lirik (teks)
 *   .aimusic job <jobId>        → cek status job
 *   .aimusic get <songId>       → kirim audio lagu
 *   .aimusic search [popular|recent|trending|clips] [page] [limit]
 *   .aimusic library [page] [q]
 *   .aimusic genres | moods | info | session
 */
const ai = require('../../lib/services/aiMusic');
const config = require('../../config');

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function parseSongInput(raw) {
    const parts = String(raw || '').split('|').map((x) => x.trim()).filter(Boolean);
    const main = parts[0] || '';
    const flags = {};
    for (const token of parts.slice(1)) {
        const m = token.match(/^([a-z_-]+)\s*=\s*(.+)$/i);
        if (m) flags[m[1].toLowerCase()] = m[2].trim();
        else if (/^(instrumental|dual|no_vocal|novocal)$/i.test(token)) flags[token.toLowerCase().replace('novocal', 'no_vocal')] = 'true';
    }
    return { main, flags, rest: parts.slice(1).join(' | ') };
}

function songOptions(f = {}) {
    return {
        genre: f.genre || f.genre_label || undefined,
        mood: f.mood || undefined,
        vocalGender: f.gender || f.vocal || f.vocal_gender || undefined,
        recordType: f.record || f.record_type || undefined,
        instrumental: ['true', '1', 'yes', 'on'].includes(String(f.instrumental || f.no_vocal || '').toLowerCase()),
        dual: ['true', '1', 'yes', 'on'].includes(String(f.dual || '').toLowerCase())
    };
}

/** Ambil teks lirik dari berbagai bentuk respons API. */
function lyricsText(d) {
    if (!d) return '';
    if (typeof d === 'string') return d;
    for (const k of ['lyrics', 'content', 'text', 'result', 'output', 'answer']) {
        if (typeof d[k] === 'string' && d[k].trim()) return d[k].trim();
    }
    if (d.data) return lyricsText(d.data);
    if (d.song && typeof d.song.lyrics === 'string') return d.song.lyrics;
    return JSON.stringify(d, null, 2);
}

/** Ambil array item dari respons explore/library. */
function extractList(d) {
    if (Array.isArray(d)) return d;
    if (!d || typeof d !== 'object') return [];
    for (const k of ['songs', 'items', 'results', 'data', 'list', 'tracks', 'videos', 'clips']) {
        if (Array.isArray(d[k])) return d[k];
        if (d[k] && typeof d[k] === 'object') {
            const nested = extractList(d[k]);
            if (nested.length) return nested;
        }
    }
    return [];
}

const statusMark = { complete: '✅', completed: '✅', done: '✅', queued: '⏳', pending: '⏳', processing: '⚙️', generating: '⚙️', error: '❌', failed: '❌' };

/* Job yang sedang dipantau otomatis (edit pesan progres + kirim audio saat selesai). */
const activeJobs = new Map();
const POLL_MS = 6000;
const MAX_WAIT_MS = 10 * 60 * 1000;

const dur = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return s >= 60 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s` : `${s}s`;
};

/** Edit pesan status. Gagal edit = diam (jangan spam), kecuali fallback diizinkan. */
async function updateStatus(sock, from, key, text, reply, fallback = false) {
    if (key?.id) {
        try { await sock.sendMessage(from, { text, edit: key }); return true; } catch { /* abaikan */ }
    }
    if (fallback && reply) { await reply(text); return true; }
    return false;
}

function progressText(job, meta, elapsed) {
    const st = String(job?.status || 'queued').toLowerCase();
    const done = ['complete', 'completed', 'done'].includes(st);
    const fail = ['error', 'failed', 'cancelled', 'canceled'].includes(st);
    const pct = Number(job?.progress);
    const bar = Number.isFinite(pct)
        ? `${'▰'.repeat(Math.min(10, Math.round(pct / 10)))}${'▱'.repeat(10 - Math.min(10, Math.round(pct / 10)))} ${Math.round(pct)}%`
        : '';
    return [
        `${done ? '✅' : fail ? '❌' : '🎵'} *AI MUSIC — ${meta.label}*`,
        '',
        `Status: ${statusMark[st] || '⏳'} *${st}*`,
        bar,
        `⏱️ ${dur(elapsed)} berlalu`,
        meta.detail ? `${meta.detail}\n` : '',
        done ? '🎉 Selesai! Audio sedang dikirim...' : fail
            ? `❌ ${job?.error_message || job?.error_type || 'Generasi gagal.'}`
            : '_Pesannya ini akan ter-update otomatis. Tidak perlu cek manual._'
    ].filter(Boolean).join('\n');
}

async function sendAudioResult(sock, from, songId, reply) {
    try {
        const d = await ai.getSongDetails(songId);
        const info = ai.songInfo(d);
        if (!info.audio) throw new Error('URL audio tidak tersedia');
        const buf = await ai.downloadAudio(info.audio);
        try {
            return await sock.sendMessage(from, { audio: buf, mimetype: 'audio/mpeg', ptt: false });
        } catch {
            return await sock.sendMessage(from, {
                document: buf, mimetype: 'audio/mpeg', fileName: `${info.title || 'lagu'}.mp3`,
                caption: `🎵 ${info.title} — ${info.artist}`
            });
        }
    } catch (err) {
        if (reply) await reply(`⚠️ Gagal mengirim audio \`${songId}\`: ${err.message}`);
        return null;
    }
}

/** Pantau job di background: edit pesan progres, lalu kirim audio otomatis. */
function trackJob(sock, from, key, jobId, meta, reply) {
    if (!jobId || activeJobs.has(jobId)) return;
    const startedAt = Date.now();
    let last = '';
    const timer = setInterval(async () => {
        let job;
        try { job = await ai.getSongJob(jobId); }
        catch { return; } // gangguan sementara, coba lagi

        const elapsed = Date.now() - startedAt;
        const st = String(job?.status || '').toLowerCase();
        const done = ['complete', 'completed', 'done'].includes(st);
        const fail = ['error', 'failed', 'cancelled', 'canceled'].includes(st);
        const timedOut = elapsed > MAX_WAIT_MS;
        const text = progressText(job, meta, elapsed);
        if (text !== last) { await updateStatus(sock, from, key, text); last = text; }

        if (!done && !fail && !timedOut) return;
        clearInterval(timer);
        activeJobs.delete(jobId);

        if (done) {
            const ids = [job.id, job.variant_id, job.song_id].filter(Boolean);
            await updateStatus(sock, from, key,
                `✅ *SELESAI*\n\n${meta.label}\n🎵 ${ids.length} lagu dikirim otomatis di bawah ini.`, reply, true);
            for (const id of ids) await sendAudioResult(sock, from, id, reply);
        } else {
            await updateStatus(sock, from, key,
                `❌ *GAGAL / TIMEOUT*\n\n${meta.label}\n${job?.error_message || job?.error_type || 'Job tidak selesai dalam 10 menit.'}\n\nCoba lagi: *${meta.prefix}${meta.command} create <deskripsi>*`,
                reply, true);
        }
    }, POLL_MS);
    if (timer.unref) timer.unref();
    activeJobs.set(jobId, { timer, startedAt, label: meta.label });
}

module.exports = {
    _internals: { updateStatus, progressText, trackJob, activeJobs, POLL_MS },
    name: 'AI Music',
    command: ['aimusic', 'musicai', 'aimu'],
    category: 'ai',
    description: 'Buat lagu & lirik dengan AI (SonivaMusic): deskripsi, lirik, explore, library',
    usage: '.aimusic create <deskripsi> [| genre=Pop mood=Happy gender=female]\n.aimusic lyrics <prompt> • .aimusic job <id> • .aimusic get <songId> • .aimusic search popular',
    limit: 2,
    async execute(sock, m, { args, text, reply, prefix, command, from, isOwner, isRootOwner }) {
        const sub = (args[0] || '').toLowerCase();
        const rest = clean(args.slice(1).join(' '));

        if (!sub || sub === 'help' || sub === 'bantuan') {
            return await reply(
                `🎵 *AI MUSIC — SONIVA*\n\n` +
                `• *${prefix}${command} create <deskripsi>* — buat lagu dari deskripsi\n` +
                `   _opsi: | genre=Pop mood=Happy gender=female record=studio instrumental dual_\n` +
                `• *${prefix}${command} fromlyrics <judul> | <lirik>* — buat dari lirik\n` +
                `• *${prefix}${command} lyrics <prompt>* — tulis lirik saja\n` +
                `• *${prefix}${command} jobs* — daftar job yang masih dipantau\n` +
                `• *${prefix}${command} job <jobId>* — cek manual (opsional)\n` +
                `• *${prefix}${command} get <songId>* — kirim audio lagu\n` +
                `• *${prefix}${command} search <popular|recent|trending|clips> [page] [limit]*\n` +
                `• *${prefix}${command} library [page] [q]*\n` +
                `• *${prefix}${command} genres* • *${prefix}${command} moods* • *${prefix}${command} info*\n\n` +
                `_Genre: ${ai.GENRES.slice(0, 8).join(', ')}, …_\n` +
                `_Mood: ${ai.MOODS.slice(0, 8).join(', ')}, …_\n\n` +
                `⚡ Otomatis: progres di-update lewat edit pesan, audio langsung dikirim saat selesai — tidak perlu cek satu-satu.`
            );
        }

        if (sub === 'genres') return await reply(`🎼 *GENRE*\n\n${ai.GENRES.join(' • ')}`);
        if (sub === 'moods') return await reply(`💭 *MOOD*\n\n${ai.MOODS.join(' • ')}`);

        if (sub === 'session') {
            if (!isOwner && !isRootOwner) return await reply(`🔒 Hanya Owner.`);
            const s = ai.sessionSummary();
            return await reply(
                `🔐 *SESAI MUSIC SESSION*\n\n` +
                `User ID: \`${s.user_id || '-'}\`\n` +
                `Referral: \`${s.referral_code || '-'}\`\n` +
                `Bound: ${s.bound ? 'ya' : 'tidak'}\n` +
                `Token aktif: ${s.token_expires_at ? new Date(s.token_expires_at).toLocaleString('id-ID') : '-'}`
            );
        }

        if (sub === 'info') {
            try {
                await reply(`⏳ Mengambil info akun AI Music...`);
                const d = await ai.getUserInfo();
                const lines = [
                    `🎵 *AI MUSIC — INFO AKUN*`, '',
                    ...Object.entries(d || {}).filter(([, v]) => typeof v !== 'object')
                        .slice(0, 15).map(([k, v]) => `• *${k}*: ${v}`),
                    '', `Sesi: \`${ai.sessionSummary().user_id || '-'}\``
                ];
                return await reply(lines.join('\n'));
            } catch (err) { return await reply(`❌ Gagal: ${err.message}`); }
        }

        if (sub === 'lyrics') {
            if (!rest) return await reply(`Cara pakai: *${prefix}${command} lyrics <prompt> lagu*`);
            try {
                await reply(`✍️ Menulis lirik... mohon tunggu.`);
                const d = await ai.generateLyrics(rest);
                const txt = lyricsText(d);
                if (txt.length > 3500) {
                    return await sock.sendMessage(from, {
                        document: Buffer.from(txt, 'utf8'), mimetype: 'text/plain',
                        fileName: 'lirik-ai.txt', caption: `📝 Lirik: ${rest.slice(0, 80)}`
                    }, { quoted: m });
                }
                return await reply(`📝 *LIRIK AI*\n\n_${rest}_\n\n${txt}`);
            } catch (err) { return await reply(`❌ Gagal membuat lirik: ${err.message}`); }
        }

        if (sub === 'create' || sub === 'buat' || sub === 'generate') {
            const { main, rest: optTxt } = parseSongInput(rest);
            if (!main) return await reply(`Cara pakai: *${prefix}${command} create <deskripsi lagu>*\nContoh: *${prefix}${command} create lagu pop romantis tentang hujan di kota*`);
            const opt = songOptions(parseSongInput(rest).flags);
            const detail = `🎼 Genre: ${opt.genre || 'Pop'} • Mood: ${opt.mood || 'Happy'} • ${opt.instrumental ? 'Instrumental' : opt.vocalGender || 'female'}` +
                (optTxt ? `\n⚙️ Opsi: ${optTxt}` : '');
            const initial =
                `🎵 *MENBUAT LAGU...*\n\n📝 ${main}\n${detail}\n\n⏳ Menyiapkan job...`;
            let sent = null;
            try { sent = await sock.sendMessage(from, { text: initial }, { quoted: m }); }
            catch { sent = null; }
            const key = sent?.key || null;
            try {
                const job = await ai.createSongFromDescription({ ...opt, description: main, wait: false });
                const jid = job.job_id || job.id || job.jobId;
                await updateStatus(sock, from, key,
                    `🎵 *AI MUSIC — ${main.slice(0, 60)}*\n\n${detail}\n\n⏳ Job \`${jid || '-'}\` dibuat.\nProgres akan ter-update otomatis di pesan ini — audio langsung dikirim saat selesai.`,
                    reply, true);
                trackJob(sock, from, key, jid, { label: main.slice(0, 60), detail, prefix, command }, reply);
            } catch (err) {
                await updateStatus(sock, from, key, `❌ Gagal membuat lagu: ${err.message}`, reply, true);
            }
        }

        if (sub === 'fromlyrics' || sub === 'lirik' || sub === 'lyricsong') {
            const parts = String(rest || '').split('|').map((x) => x.trim());
            if (parts.length < 2) return await reply(`Cara pakai: *${prefix}${command} fromlyrics <judul> | <lirik penuh>*`);
            const title = parts[0], lyrics = parts.slice(1).join(' | ');
            if (!title || !lyrics) return await reply(`Judul dan lirik wajib diisi.`);
            const opt = songOptions(parseSongInput(parts.slice(1).join(' | ')).flags);
            const detail = `📝 Dari lirik • 🎼 ${opt.genre || 'Pop'} / ${opt.mood || 'Happy'}`;
            let sent = null;
            try { sent = await sock.sendMessage(from, { text: `🎵 *MENBUAT LAGU...*\n\n📝 ${title}\n${detail}\n\n⏳ Menyiapkan job...` }, { quoted: m }); }
            catch { sent = null; }
            const key = sent?.key || null;
            try {
                const job = await ai.createSongFromLyrics({ ...opt, title, lyrics, wait: false });
                const jid = job.job_id || job.id || job.jobId;
                await updateStatus(sock, from, key,
                    `🎵 *AI MUSIC — ${title.slice(0, 60)}*\n\n${detail}\n\n⏳ Job \`${jid || '-'}\` dibuat.\nProgres ter-update otomatis di pesan ini.`,
                    reply, true);
                trackJob(sock, from, key, jid, { label: title.slice(0, 60), detail, prefix, command }, reply);
            } catch (err) {
                await updateStatus(sock, from, key, `❌ Gagal: ${err.message}`, reply, true);
            }
        }

        if (sub === 'jobs' || sub === 'antrean') {
            if (!activeJobs.size) return await reply(`📭 Tidak ada job AI Music yang sedang dipantau.`);
            const rows = [...activeJobs.entries()].map(([id, j]) =>
                `• \`${id}\` — ${j.label} (${dur(Date.now() - j.startedAt)})`);
            return await reply(`⏳ *JOB AKTIF* — ${activeJobs.size}\n\n${rows.join('\n')}`);
        }

        if (sub === 'job' || sub === 'status') {
            if (!rest) return await reply(`Cara pakai: *${prefix}${command} job <jobId>*`);
            try {
                const job = await ai.getSongJob(rest);
                const st = String(job.status || 'unknown').toLowerCase();
                let body =
                    `📊 *STATUS JOB*\n\n🆔 \`${rest}\`\n` +
                    `Status: ${statusMark[st] || '•'} *${st}*\n` +
                    (job.title ? `🎵 ${clean(job.title)}\n` : '') +
                    (job.progress != null ? `📈 Progres: ${job.progress}%\n` : '') +
                    (job.error_message ? `\n❌ ${job.error_message}\n` : '');
                if (['complete', 'completed', 'done'].includes(st)) {
                    const ids = [job.id, job.variant_id, job.song_id].filter(Boolean);
                    body += `\n🎉 *SELESAI!*\n` + ids.map((id) => `• \`${id}\` — ambil: *${prefix}${command} get ${id}*`).join('\n');
                } else {
                    body += `\n⏳ Cek lagi: *${prefix}${command} job ${rest}*`;
                }
                return await reply(body);
            } catch (err) { return await reply(`❌ Gagal cek job: ${err.message}`); }
        }

        if (sub === 'get' || sub === 'song' || sub === 'audio') {
            if (!rest) return await reply(`Cara pakai: *${prefix}${command} get <songId>*`);
            try {
                await reply(`⏳ Mengambil lagu...`);
                const d = await ai.getSongDetails(rest);
                const info = ai.songInfo(d);
                if (!info.audio) {
                    return await reply(
                        `🎵 *${info.title}*\n👤 ${info.artist}\n\n` +
                        `⚠️ URL audio tidak ditemukan pada detail lagu.\n` +
                        `Respons: \`${JSON.stringify(d).slice(0, 400)}\``
                    );
                }
                const buf = await ai.downloadAudio(info.audio);
                await reply(`🎵 *${info.title}*\n👤 ${info.artist}${info.duration ? `\n⏱️ ${info.duration}` : ''}`);
                try {
                    return await sock.sendMessage(from, { audio: buf, mimetype: 'audio/mpeg', ptt: false }, { quoted: m });
                } catch {
                    return await sock.sendMessage(from, {
                        document: buf, mimetype: 'audio/mpeg', fileName: `${info.title || 'lagu'}.mp3`,
                        caption: `🎵 ${info.title} — ${info.artist}`
                    }, { quoted: m });
                }
            } catch (err) { return await reply(`❌ Gagal mengambil lagu: ${err.message}`); }
        }

        if (sub === 'search' || sub === 'cari') {
            const parts = rest.split(/\s+/).filter(Boolean);
            const type = parts[0] || 'popular';
            const page = Number(parts[1]) || 1;
            const limit = Math.min(30, Number(parts[2]) || 10);
            try {
                const d = await ai.search(type, { page, limit });
                const list = extractList(d).slice(0, limit);
                if (!list.length) return await reply(`🔍 Tidak ada hasil untuk *${type}* (halaman ${page}).`);
                const rows = list.map((x, i) => {
                    const s = ai.songInfo(x);
                    return `${i + 1}. *${clean(s.title)}* — ${clean(s.artist)}\n   🆔 \`${s.id}\` • ambil: *${prefix}${command} get ${s.id}*`;
                });
                return await reply(`🔍 *EXPLORE — ${type.toUpperCase()}* (hal ${page})\n\n${rows.join('\n')}`);
            } catch (err) { return await reply(`❌ Gagal mencari: ${err.message}`); }
        }

        if (sub === 'library' || sub === 'pustaka') {
            const parts = rest.split(/\s+/).filter(Boolean);
            const page = Number(parts[0]) || 1;
            const q = parts.slice(1).join(' ');
            try {
                const d = await ai.getLibrary({ page, limit: 10, q });
                const list = extractList(d).slice(0, 10);
                if (!list.length) return await reply(`📚 Library kosong${q ? ` untuk "${q}"` : ''}.`);
                const rows = list.map((x, i) => {
                    const s = ai.songInfo(x);
                    return `${i + 1}. *${clean(s.title)}* — ${clean(s.artist)} \`${s.id}\``;
                });
                return await reply(`📚 *LIBRARY* (hal ${page}${q ? ` • "${q}"` : ''})\n\n${rows.join('\n')}\n\nAmbil: *${prefix}${command} get <id>*`);
            } catch (err) { return await reply(`❌ Gagal mengambil library: ${err.message}`); }
        }

        return await reply(`❓ Perintah tidak dikenal: *${sub}*. Cek *${prefix}${command}* untuk bantuan.`);
    }
};
