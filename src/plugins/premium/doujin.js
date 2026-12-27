/**
 * Plugin: DOUJIN DESU (premium) — jelajah, baca, dan unduh doujin/manhwa dari
 * doujin.desu.xxx. Semua fitur lewat subcommand (tidak ada pencarian langsung).
 *
 *   .doujin                       menu bantuan
 *   .doujin home                  halaman utama (terbaru, populer, rating, genre)
 *   .doujin cari <judul> [--page N]
 *   .doujin latest|populer|rating [--page N]
 *   .doujin genre [slug] [--page N]
 *   .doujin info <slug|url>       detail langsung
 *   .doujin pilih <nomor>         pilih hasil listing → detail
 *   .doujin chapter [--page N]    daftar chapter (berhalaman)
 *   .doujin baca <ch> [hal]       kirim halaman chapter sebagai gambar
 *   .doujin dl <ch>               unduh chapter → PDF
 *
 * Setiap pesan membawa tombol cepat (quick reply / list) supaya tidak perlu
 * mengetik manual; bila tombol tidak didukung perangkat, hint teks ikut
 * ditampilkan. Khusus user premium (plugin `premium: true`, owner tetap lolos).
 * Konten 18+. Sesi pencarian/chapter disimpan per chat di memori.
 */
const fs = require('fs');
const path = require('path');
const desu = require('../../lib/services/desu');
const { button } = require('../../lib/wa/rich');

const PER_PAGE = 10;
const CHAPTER_PER_PAGE = 25;
const SESSION_CAP = 500;
const MAX_BUTTONS = 3;
const DOWNLOAD_DIR = path.join(__dirname, '..', '..', '..', 'database', 'doujin');
const FOOTER = 'Doujin Desu • 18+ • premium';

const sessions = new Map();

function sessionOf(jid) {
    if (!sessions.has(jid)) {
        if (sessions.size >= SESSION_CAP) sessions.delete(sessions.keys().next().value);
        sessions.set(jid, {});
    }
    return sessions.get(jid);
}

const fmtNum = (n) => {
    const x = Number(n) || 0;
    if (x >= 1e6) return `${(x / 1e6).toFixed(1)}jt`;
    if (x >= 1e3) return `${(x / 1e3).toFixed(1)}rb`;
    return String(x);
};

const safeName = (s) => String(s || '').replace(/[\\/:*?"<>|\r\n]+/g, '_').trim().slice(0, 120);
const sortChapters = (chs) => [...(chs || [])].sort((a, b) => (a.number || 0) - (b.number || 0));
const authorName = (a) => (typeof a === 'string' ? a : a?.name || '');

function argPage(args) {
    const i = args.findIndex((a) => /^--?page$/i.test(a));
    const n = i >= 0 ? parseInt(args[i + 1], 10) : NaN;
    return Number.isFinite(n) && n > 0 ? n : 1;
}

function stripPage(args) {
    return args.filter((a, i) => !/^--?page$/i.test(a) && !/^--?page$/i.test(args[i - 1] || ''));
}

/** Tombol cepat: simpan teks untuk fallback + objek tombol asli. */
const qbtn = (text, cmd) => ({ text, cmd, b: button.quick(text, cmd) });

/**
 * Gambar apa pun (webp/png) → JPEG. Header media WhatsApp hanya menerima
 * JPEG/PNG; webp dari CDN doujin membuat upload gagal ("invalid image header").
 */
async function jpegify(buf) {
    try {
        return await require('sharp')(buf).jpeg({ quality: 90 }).toBuffer();
    } catch {
        return buf;
    }
}

async function fetchCoverJpeg(url) {
    if (!url) return null;
    try {
        const res = await fetch(url, { headers: { Referer: desu.BASE + '/' } });
        if (!res.ok) return null;
        return await jpegify(Buffer.from(await res.arrayBuffer()));
    } catch {
        return null;
    }
}

/**
 * Kirim pesan kaya: image + body + tombol bila soket mendukung, dengan
 * fallback gambar-buffer lalu teks biasa beserta hint perintah tombol.
 */
async function sendRich(sock, m, reply, { cover, body, buttons = [] }) {
    const from = m.key.remoteJid;
    const btns = buttons.slice(0, MAX_BUTTONS);
    const img = await fetchCoverJpeg(cover);
    if (typeof sock.sendUniversalButton === 'function' && btns.length) {
        try {
            return await sock.sendUniversalButton(
                from,
                { body, footer: FOOTER, ...(img ? { image: img } : {}) },
                btns.map((x) => x.b),
                m
            );
        } catch { /* lanjut fallback */ }
    }
    const hint = btns.length
        ? `\n\n${btns.map((x) => `▸ *${x.text}* → \`${x.cmd}\``).join('\n')}`
        : '';
    if (img) {
        try {
            return await sock.sendMessage(from, { image: img, caption: body + hint }, { quoted: m });
        } catch { /* lanjut teks */ }
    }
    return reply(body + hint);
}

/* ───────────────────────────── format teks ───────────────────────────── */

function listLine(m, i) {
    return `${i + 1}. *${m.title}*\n   _[${m.type}] ★${m.rating ?? '-'} • ${fmtNum(m.views)} views • ${(m.chapters || []).length} ch_`;
}

function listBody(title, items, page) {
    return [
        `*${title}*`,
        `_Halaman ${page} • ${items.length} judul_`,
        '',
        items.map(listLine).join('\n\n'),
        '',
        `_Pilih: \`.doujin pilih <nomor>\`_`,
    ].join('\n');
}

function detailBody(m) {
    const chs = sortChapters(m.chapters);
    const meta = [
        `📑 *Tipe*    : ${m.type || '-'}`,
        `📌 *Status*  : ${m.status || '-'}`,
        `⭐ *Rating*  : ${m.rating ?? '-'}`,
        `👁️ *Views*   : ${fmtNum(m.views)}`,
        `📚 *Chapter* : ${chs.length}`,
    ];
    if (m.genres?.length) meta.push(`🏷️ *Genre*   : ${m.genres.map((g) => g.name).join(', ')}`);
    const author = authorName(m.author);
    if (author) meta.push(`✍️ *Author*  : ${author}`);
    const out = [
        `📖 *${m.title}*`,
        '',
        meta.join('\n'),
    ];
    if (m.description) {
        out.push('', `📝 *Deskripsi*`, m.description.slice(0, 600) + (m.description.length > 600 ? '…' : ''));
    }
    out.push('', `🔗 ${m.url}`);
    return out.join('\n');
}

function chapterBody(manga, chs, page) {
    const totalPages = Math.max(1, Math.ceil(chs.length / CHAPTER_PER_PAGE));
    const slice = chs.slice((page - 1) * CHAPTER_PER_PAGE, page * CHAPTER_PER_PAGE);
    const lines = slice.map((c, i) => {
        const n = (page - 1) * CHAPTER_PER_PAGE + i + 1;
        return `${n}. *Ch ${c.number}*${c.title ? ` — ${c.title.slice(0, 45)}` : ''} _(${fmtNum(c.views)})_`;
    });
    return [
        `📚 *CHAPTER: ${manga.title}*`,
        `_${chs.length} chapter • hal ${page}/${totalPages}_`,
        '',
        lines.join('\n'),
        '',
        `_Baca: \`.doujin baca <nomor> [halaman]\` • Unduh: \`.doujin dl <nomor>\`_`,
    ].join('\n');
}

const HELP = [
    '📖 *DOUJIN DESU* _18+ • premium_',
    '',
    '*Jelajah*',
    '• `.doujin home` halaman utama',
    '• `.doujin cari <judul> [--page N]` cari',
    '• `.doujin latest|populer|rating [--page N]`',
    '• `.doujin genre [slug] [--page N]`',
    '• `.doujin info <slug|url>` detail langsung',
    '',
    '*Baca*',
    '• `.doujin pilih <nomor>` pilih hasil → detail',
    '• `.doujin chapter [--page N]` daftar chapter',
    '• `.doujin baca <ch> [hal]` baca halaman',
    '',
    '*Unduh*',
    '• `.doujin dl <ch>` chapter → PDF',
].join('\n');

/* ───────────────────────────── plugin ───────────────────────────── */

module.exports = {
    name: 'Doujin Desu',
    command: ['doujin'],
    category: 'premium',
    premium: true,
    description: 'Jelajah, baca, dan unduh doujin/manhwa dari doujin.desu.xxx (khusus premium, 18+)',
    usage: '.doujin home  •  .doujin cari yuri  •  .doujin genre yuri  •  .doujin baca 1 5  •  .doujin dl 1',
    limit: 1,

    async execute(sock, m, { args, reply, prefix, command, from }) {
        const page = argPage(args);
        const rest = stripPage(args);
        const first = (rest[0] || '').toLowerCase();
        const session = sessionOf(from);
        const hint = `${prefix}${command}`;

        try {
            /* ── home ── */
            if (first === 'home') {
                const h = await desu.getHome(5);
                const genres = (await desu.getGenres()).slice(0, 10);
                const line = (x) => `• ${x.title} _[${x.type}] ★${x.rating ?? '-'}_`;
                return await sendRich(sock, m, reply, {
                    cover: h.latest[0]?.cover,
                    body: [
                        `🏠 *DOUJIN DESU* _18+ • premium_`,
                        '',
                        `🆕 *Terbaru*`, h.latest.map(line).join('\n'),
                        '',
                        `🔥 *Populer*`, h.popular.map(line).join('\n'),
                        '',
                        `⭐ *Rating*`, h.rated.map(line).join('\n'),
                        '',
                        `🏷️ ${genres.map((g) => `\`${g.slug}\``).join(' • ')}`,
                        '',
                        `_Cari: \`${hint} cari <judul>\` • bantuan: \`${hint} help\`_`,
                    ].join('\n'),
                    buttons: [
                        qbtn('🆕 Terbaru', `${hint} latest`),
                        qbtn('🔥 Populer', `${hint} populer`),
                        qbtn('🏷️ Genre', `${hint} genre`),
                    ],
                });
            }

            /* ── bantuan ── */
            if (!rest.length || first === 'help' || first === 'menu') {
                return await sendRich(sock, m, reply, {
                    body: HELP,
                    buttons: [
                        qbtn('🏠 Home', `${hint} home`),
                        qbtn('🆕 Terbaru', `${hint} latest`),
                        qbtn('🔥 Populer', `${hint} populer`),
                    ],
                });
            }

            /* ── listing home ── */
            if (['latest', 'populer', 'rating'].includes(first)) {
                const fn = { latest: desu.listLatest, populer: desu.listPopular, rating: desu.listTopRated }[first];
                const items = await fn({ page, limit: PER_PAGE });
                if (!items.length) return reply(`❌ Tidak ada data di halaman ${page}.`);
                session.results = items;
                const hasNext = items.length === PER_PAGE;
                return await sendRich(sock, m, reply, {
                    cover: items[0]?.cover,
                    body: listBody(first.toUpperCase(), items, page),
                    buttons: [
                        ...(page > 1 ? [qbtn('◀️ Sebelumnya', `${hint} ${first} --page ${page - 1}`)] : []),
                        ...(hasNext ? [qbtn('▶️ Berikutnya', `${hint} ${first} --page ${page + 1}`)] : []),
                        qbtn('🏠 Home', `${hint} home`),
                    ],
                });
            }

            /* ── genre ── */
            if (first === 'genre') {
                const slug = (rest[1] || '').toLowerCase();
                if (!slug) {
                    const genres = (await desu.getGenres()).slice(0, 40);
                    return await sendRich(sock, m, reply, {
                        body: `🏷️ *GENRE (${genres.length} teratas)*\n\n` +
                            genres.map((g) => `• \`${g.slug}\` _(${g.count})_`).join('\n') +
                            `\n\n_Pakai: \`${hint} genre yuri\`_`,
                        buttons: [
                            qbtn('🆕 Terbaru', `${hint} latest`),
                            qbtn('🏠 Home', `${hint} home`),
                            qbtn('❓ Bantuan', `${hint} help`),
                        ],
                    });
                }
                const items = await desu.listByGenre(slug, { page, limit: PER_PAGE });
                if (!items.length) return reply(`❌ Tidak ada doujin untuk genre *${slug}* di halaman ${page}.`);
                session.results = items;
                const hasNext = items.length === PER_PAGE;
                return await sendRich(sock, m, reply, {
                    cover: items[0]?.cover,
                    body: listBody(`GENRE: ${slug.toUpperCase()}`, items, page),
                    buttons: [
                        ...(page > 1 ? [qbtn('◀️ Sebelumnya', `${hint} genre ${slug} --page ${page - 1}`)] : []),
                        ...(hasNext ? [qbtn('▶️ Berikutnya', `${hint} genre ${slug} --page ${page + 1}`)] : []),
                        qbtn('🏷️ Semua Genre', `${hint} genre`),
                    ],
                });
            }

            /* ── info langsung ── */
            if (first === 'info') {
                const target = rest[1];
                if (!target) return reply(`❌ Pakai: \`${hint} info <slug|url>\``);
                const slug = target.replace(/^.*\/manga\//, '').replace(/\/+$/, '');
                const detail = await desu.getManga(slug);
                session.manga = detail;
                session.chapters = sortChapters(detail.chapters);
                return await sendRich(sock, m, reply, {
                    cover: detail.cover,
                    body: detailBody(detail),
                    buttons: [
                        qbtn('📚 Chapter', `${hint} chapter`),
                        qbtn('📄 PDF Ch 1', `${hint} dl 1`),
                        qbtn('🏠 Home', `${hint} home`),
                    ],
                });
            }

            /* ── pilih hasil listing ── */
            if (first === 'pilih') {
                const n = parseInt(rest[1], 10);
                const pick = session.results?.[n - 1];
                if (!pick) return reply(`❌ Hasil nomor ${rest[1] || '?'} tidak ada. Buat listing dulu (\`.${command} cari ...\` / \`.${command} latest\`).`);
                const detail = await desu.getManga(pick.slug);
                session.manga = detail;
                session.chapters = sortChapters(detail.chapters);
                return await sendRich(sock, m, reply, {
                    cover: detail.cover,
                    body: detailBody(detail),
                    buttons: [
                        qbtn('📚 Chapter', `${hint} chapter`),
                        qbtn('📄 PDF Ch 1', `${hint} dl 1`),
                        qbtn('🏠 Home', `${hint} home`),
                    ],
                });
            }

            /* ── daftar chapter ── */
            if (first === 'chapter' || first === 'ch') {
                if (!session.manga) return reply(`❌ Pilih doujin dulu: \`${hint} cari <judul>\` → \`${hint} pilih <nomor>\`.`);
                const chs = session.chapters || [];
                if (!chs.length) return reply('❌ Manga ini tidak punya chapter.');
                const totalPages = Math.max(1, Math.ceil(chs.length / CHAPTER_PER_PAGE));
                if (page > totalPages) return reply(`❌ Halaman ${page} di luar rentang (1–${totalPages}).`);
                return await sendRich(sock, m, reply, {
                    body: chapterBody(session.manga, chs, page),
                    buttons: [
                        qbtn('📖 Baca Ch 1', `${hint} baca 1 1`),
                        ...(page > 1 ? [qbtn('◀️ Sebelumnya', `${hint} chapter --page ${page - 1}`)] : []),
                        ...(page < totalPages ? [qbtn('▶️ Berikutnya', `${hint} chapter --page ${page + 1}`)] : []),
                    ],
                });
            }

            /* ── baca halaman ── */
            if (first === 'baca' || first === 'read') {
                const n = parseInt(rest[1], 10);
                const ch = session.chapters?.[n - 1];
                if (!ch) return reply(`❌ Nomor chapter tidak valid. Lihat: \`${hint} chapter\`.`);
                const hal = parseInt(rest[2], 10) || 1;
                const detail = await desu.getChapter(ch.id);
                if (!detail.pages.length) return reply('❌ Chapter ini tidak punya gambar.');
                if (hal < 1 || hal > detail.pages.length) {
                    return reply(`❌ Halaman ${hal} di luar rentang (1–${detail.pages.length}).`);
                }
                const caption = `📖 *${session.manga.title}*\n_Ch ${ch.number} • halaman ${hal}/${detail.pages.length}_`;
                const next = hal < detail.pages.length
                    ? [qbtn('▶️ Halaman Berikutnya', `${hint} baca ${n} ${hal + 1}`)]
                    : [];
                const img = await jpegify(await desu.fetchImage(detail.pages[hal - 1]));
                if (typeof sock.sendUniversalButton === 'function' && next.length) {
                    try {
                        return await sock.sendUniversalButton(from,
                            { body: caption, image: img },
                            [next[0].b, qbtn('📚 Chapter', `${hint} chapter`).b, qbtn('🏠 Home', `${hint} home`).b],
                            m);
                    } catch { /* fallback gambar */ }
                }
                return await sock.sendMessage(from, {
                    image: img,
                    caption: caption + (next.length ? `\n_› \`${next[0].cmd}\` untuk lanjut_` : '\n_› halaman terakhir_'),
                }, { quoted: m });
            }

            /* ── unduh chapter → PDF ── */
            if (first === 'dl' || first === 'unduh' || first === 'download') {
                const n = parseInt(rest[1], 10);
                const ch = session.chapters?.[n - 1];
                if (!ch) return reply(`❌ Nomor chapter tidak valid. Lihat: \`${hint} chapter\`.`);
                await reply(`⏳ Mengunduh *Ch ${ch.number}* dan menyusun PDF...`);
                const file = await desu.downloadChapter(ch.id, {
                    outDir: DOWNLOAD_DIR,
                    slug: session.manga.slug,
                    number: ch.number,
                    format: 'pdf',
                });
                if (!file) return reply('❌ Chapter ini tidak punya gambar.');
                const buf = fs.readFileSync(file);
                return await sock.sendMessage(from, {
                    document: buf,
                    fileName: safeName(`${session.manga.title} - ch${ch.number}`) + '.pdf',
                    mimetype: 'application/pdf',
                    caption: `📄 *${session.manga.title}*\nChapter ${ch.number} • ${(buf.length / 1e6).toFixed(1)} MB\n_Baca: \`${hint} baca ${n} 1\` • Daftar: \`${hint} chapter\`_`,
                }, { quoted: m });
            }

            /* ── cari ── */
            if (first === 'cari' || first === 'search') {
                const query = rest.slice(1).join(' ').trim();
                if (!query) return reply(`❌ Pakai: \`${hint} cari <judul>\``);
                const items = await desu.searchManga(query, { limit: PER_PAGE, offset: (page - 1) * PER_PAGE });
                if (!items.length) return reply(`❌ Tidak ada hasil untuk *${query}* di halaman ${page}.`);
                session.results = items;
                const hasNext = items.length === PER_PAGE;
                return await sendRich(sock, m, reply, {
                    cover: items[0]?.cover,
                    body: listBody(`HASIL: ${query}`, items, page),
                    buttons: [
                        ...(page > 1 ? [qbtn('◀️ Sebelumnya', `${hint} cari ${query} --page ${page - 1}`)] : []),
                        ...(hasNext ? [qbtn('▶️ Berikutnya', `${hint} cari ${query} --page ${page + 1}`)] : []),
                        qbtn('🏠 Home', `${hint} home`),
                    ],
                });
            }

            /* ── subcommand tidak dikenal ── */
            return reply(`❌ Subcommand *${rest[0]}* tidak dikenal.\n\n` + HELP);
        } catch (err) {
            return reply(`❌ *Gagal:* ${err.message}`);
        }
    },
};
