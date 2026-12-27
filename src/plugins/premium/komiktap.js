/**
 * Plugin: KOMIKTAP (premium) — satu perintah, subcommand yang jelas
 *
 * Sumber: https://komiktap.info (scraper di lib/services/komiktap.js)
 * Khusus user premium (plugin `premium: true`), owner tetap lolos.
 *
 *   .komiktap                          → update terbaru + panduan singkat
 *   .komiktap help                     → panduan lengkap
 *   .komiktap cari <judul>             → cari manga (hasil bernomor)
 *   .komiktap <nomor>                  → detail hasil nomor N dari daftar terakhir
 *   .komiktap detail <slug|url>        → detail langsung
 *   .komiktap genre [slug] [--page N]  → daftar genre / isi genre
 *   .komiktap ch <slug|nomor> [--page N]
 *                                   → daftar chapter (+ tombol list unduh)
 *   .komiktap baca <url|slug nomor> [--page N] [--all]
 *                                   → baca halaman chapter
 *   .komiktap dl <url|slug> [nomor] [--pdf|--cbz|--dir] [--workers N]
 *                                   → unduh chapter; tanpa nomor → tombol list
 *
 * Tanpa subcommand yang dikenal, argumen dianggap judul pencarian, jadi
 * `.komiktap one piece` tetap bekerja.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const komiktap = require('../../lib/services/komiktap');
const { button } = require('../../lib/wa/rich');

/* ═══════════════════════════════ konstanta ═══════════════════════════════ */

const CHAPTER_PER_PAGE = 30;   // chapter per halaman daftar
const PAGE_BATCH = 8;          // halaman gambar per perintah baca
const PAGE_BATCH_ALL = 30;     // batas `--all`
const SEND_GAP_MS = 450;       // jeda antar gambar agar tidak kena rate-limit
const DOWNLOAD_DIR = path.join(os.tmpdir(), 'manzxy-komiktap');

const MIME = {
    pdf: 'application/pdf',
    cbz: 'application/vnd.comicbook+zip',
    zip: 'application/zip',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ═══════════════════════════════ helper kecil ═══════════════════════════════ */

function truncate(text, max = 600) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

function failText(err) {
    return `❌ Gagal mengambil data Komiktap.\n_${truncate(err?.message || err, 160)}_`;
}

/**
 * Ambil semua flag dari argumen dan kembalikan sisanya.
 *   --page N    halaman daftar / halaman awal baca
 *   --all       baca semua halaman (maks PAGE_BATCH_ALL)
 *   --pdf|--cbz|--dir   format unduhan
 *   --workers N paralel unduh gambar (1–12)
 */
function parseFlags(args) {
    const rest = [];
    let page = 1;
    let all = false;
    let format = 'pdf';
    let workers = 4;

    for (let i = 0; i < args.length; i++) {
        const a = String(args[i]).toLowerCase();
        const hasNext = args[i + 1] !== undefined;

        if (a === '--all' || a === '-all') { all = true; continue; }
        if (a === '--page' || a === '-page' || a === '--mulai' || a === '-mulai') {
            if (hasNext) { page = Math.max(parseInt(args[++i], 10) || 1, 1); }
            continue;
        }
        if (a === '--pdf' || a === '-pdf') { format = 'pdf'; continue; }
        if (a === '--cbz' || a === '-cbz') { format = 'cbz'; continue; }
        if (a === '--dir' || a === '-dir' || a === '--zip' || a === '-zip') { format = 'dir'; continue; }
        if ((a === '--workers' || a === '-workers') && hasNext) {
            workers = Math.min(Math.max(parseInt(args[++i], 10) || 4, 1), 12);
            continue;
        }
        rest.push(args[i]);
    }

    return { rest, page, all, format, workers };
}

/* ═══════════════════════════════ helper data ═══════════════════════════════ */

/** Input user → slug manga. Angka = nomor dari daftar terakhir di chat. */
function resolveManga(input, from) {
    const raw = String(input || '').trim();
    if (!raw) return { error: 'Sebutkan judul/slug manga.' };

    if (/^\d{1,2}$/.test(raw)) {
        const list = komiktap.recall(from);
        if (!list) return { error: 'Belum ada daftar di chat ini. Buka dulu: `.komiktap` atau `.komiktap cari <judul>`' };
        const n = parseInt(raw, 10);
        if (n < 1 || n > list.length) return { error: `Pilih nomor 1–${list.length}.` };
        return { slug: list[n - 1].slug };
    }

    return { slug: raw };
}

/** Cari chapter berdasarkan nomor chapter (bukan urutan tampilan). */
function findChapter(manga, number) {
    const n = Number(number);
    if (!Number.isFinite(n)) return null;
    return manga.chapters.find((c) => c.number === n)
        || manga.chapters.find((c) => new RegExp(`chapter\\s*0*${n}(?!\\d)`, 'i').test(c.title || ''))
        || null;
}

/** URL chapter dari `<url>` langsung atau `<slug> <nomor>`. */
async function resolveChapterUrl(input, from) {
    const tokens = String(input || '').trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return { error: 'Sebutkan URL chapter atau <slug> <nomor chapter>.' };
    if (/^https?:/i.test(tokens[0])) return { url: tokens[0] };

    const number = tokens[tokens.length - 1];
    if (tokens.length < 2 || !/^\d+(\.\d+)?$/.test(number)) {
        return { error: 'Format: `<url chapter>` atau `<slug> <nomor chapter>`.' };
    }

    const resolved = resolveManga(tokens.slice(0, -1).join(' '), from);
    if (resolved.error) return resolved;

    const manga = await komiktap.getManga(resolved.slug);
    const chapter = findChapter(manga, number);
    if (!chapter) {
        return { error: `Chapter *${number}* tidak ada di *${manga.title}*. Lihat daftar: \`.komiktap ch ${manga.slug}\`` };
    }
    return { url: chapter.url, title: manga.title };
}

/** Potongan chapter untuk satu halaman daftar. */
function chapterSlice(manga, page) {
    const pages = Math.max(1, Math.ceil(manga.chapters.length / CHAPTER_PER_PAGE));
    const now = Math.min(Math.max(1, page), pages);
    const offset = (now - 1) * CHAPTER_PER_PAGE;
    return { slice: manga.chapters.slice(offset, offset + CHAPTER_PER_PAGE), page: now, pages, offset };
}

/* ═══════════════════════════════ helper tampilan ═══════════════════════════════ */

/** Baris ringkas satu manga untuk daftar bernomor. */
function mangaListLine(item, i) {
    const bits = [];
    if (item.latestChapter) bits.push(item.latestChapter);
    if (item.rating) bits.push(`⭐ ${item.rating}`);
    return `*${i + 1}.* ${item.title || item.slug}\n     ${bits.join(' • ') || '-'}`;
}

/** Grid genre 3 kolom, berhalaman. */
function genreGrid(genres, page) {
    const total = Math.max(1, Math.ceil(genres.length / 30));
    const now = Math.min(Math.max(1, page), total);
    const slice = genres.slice((now - 1) * 30, now * 30);
    const col = Math.ceil(slice.length / 3);
    const rows = [];
    for (let i = 0; i < col; i++) {
        rows.push([slice[i], slice[i + col], slice[i + col * 2]]
            .filter(Boolean).map((s) => String(s).padEnd(18)).join('').trimEnd());
    }
    return { text: rows.join('\n'), page: now, total };
}

function detailText(d, prefix) {
    const out = [`*${String(d.title || d.slug).toUpperCase()}*`];
    if (d.altTitles) out.push(`_${truncate(d.altTitles, 160)}_`);

    const info = [];
    if (d.rating) info.push(`⭐ *Rating:* ${d.rating}`);
    if (d.status) info.push(`📗 *Status:* ${d.status}`);
    if (d.type) info.push(`📘 *Tipe:* ${d.type}`);
    if (d.author) info.push(`✍️ *Author:* ${d.author}`);
    if (d.artist) info.push(`🎨 *Artist:* ${d.artist}`);
    if (d.released) info.push(`📅 *Rilis:* ${d.released}`);
    if (d.serialization) info.push(`📰 *Serialisasi:* ${d.serialization}`);
    if (d.genres.length) info.push(`🎭 *Genre:* ${d.genres.map((g) => g.name).join(', ')}`);
    info.push(`📚 *Chapter:* ${d.chapterCount}${d.latestChapter ? ` _(terbaru: ${d.latestChapter})_` : ''}`);
    out.push('', info.join('\n'));

    if (d.description) out.push('', '*Sinopsis*', truncate(d.description, 700));

    out.push('', `🔗 ${d.url}`);
    out.push('', `_Ketik \`${prefix}komiktap ch ${d.slug}\` untuk daftar chapter._`);
    return out.join('\n');
}

function detailButtons(d, prefix) {
    const btns = [];
    if (d.chapters.length) btns.push(button.quick('📚 Chapter', `${prefix}komiktap ch ${d.slug}`));
    if (d.chapters[0]) btns.push(button.quick('📖 Baca Terbaru', `${prefix}komiktap baca ${d.chapters[0].url}`));
    if (d.genres[0]) btns.push(button.quick(`🎭 ${truncate(d.genres[0].name, 12)}`, `${prefix}komiktap genre ${d.genres[0].slug}`));
    return btns.slice(0, 3);
}

function chapterText(d, page, prefix) {
    const { slice, page: now, pages, offset } = chapterSlice(d, page);
    const rows = slice.map((c, i) => {
        const n = offset + i + 1;
        const label = c.title || `Chapter ${c.number ?? n}`;
        return `*${n}.* ${label}${c.date ? ` _(${c.date})_` : ''}`;
    });

    const nav = pages > 1
        ? `\n\n_Halaman ${now}/${pages} • \`${prefix}komiktap ch ${d.slug} --page ${now < pages ? now + 1 : 1}\`_`
        : '';

    return `*${String(d.title || d.slug).toUpperCase()}*\n_${d.chapters.length} chapter${d.status ? ` • ${d.status}` : ''}_\n\n` +
        `${rows.join('\n')}${nav}\n\n` +
        `• \`${prefix}komiktap baca ${d.slug} <nomor chapter>\`\n` +
        `• \`${prefix}komiktap dl ${d.slug} <nomor chapter>\``;
}

/** Baris single_select untuk memilih chapter yang akan diunduh. */
function chapterRows(d, page, prefix, format) {
    const { slice, offset } = chapterSlice(d, page);
    return slice.map((c, i) => ({
        header: c.number != null ? `CH ${c.number}` : `#${offset + i + 1}`,
        title: truncate(c.title || `Chapter ${c.number ?? offset + i + 1}`, 24),
        description: truncate([c.date, format.toUpperCase()].filter(Boolean).join(' • '), 72),
        id: `${prefix}komiktap dl ${c.url}${format !== 'pdf' ? ` --${format}` : ''}`,
    }));
}

function chapterListButton(d, page, prefix) {
    const rows = chapterRows(d, page, prefix, 'pdf');
    if (!rows.length) return null;
    return button.list('📥 Unduh Chapter', [{ title: 'Pilih chapter', rows }]);
}

/**
 * Kirim pesan kaya dengan fallback bertingkat:
 * gambar+tombol → tombol tanpa gambar → gambar saja → teks.
 */
async function sendCard(sock, m, reply, { image, body, buttons = [], footer = 'Komiktap' }) {
    const from = m.key.remoteJid;
    const mediaDown = Boolean(sock.mediaOk && !sock.mediaOk());

    if (typeof sock.sendUniversalButton === 'function' && buttons.length) {
        if (image && !mediaDown) {
            try {
                return await sock.sendUniversalButton(from, { body, footer, image: { url: image } }, buttons, m);
            } catch { /* lanjut */ }
        }
        try {
            return await sock.sendUniversalButton(from, { body, footer }, buttons, m);
        } catch { /* lanjut */ }
    }

    if (image && !mediaDown) {
        try {
            return await sock.sendMessage(from, { image: { url: image }, caption: body }, { quoted: m });
        } catch { /* lanjut */ }
    }

    return reply(body);
}

/* ═══════════════════════════════ subcommand ═══════════════════════════════ */

/** `.komiktap help` */
async function cmdHelp(sock, m, { reply, prefix }) {
    return sendCard(sock, m, reply, {
        body:
            `*📚 KOMIK — KOMIKTAP*\n\n` +
            `• \`${prefix}komik\` — update terbaru\n` +
            `• \`${prefix}komiktap cari <judul>\`\n` +
            `• \`${prefix}komiktap detail <slug|url>\`\n` +
            `• \`${prefix}komiktap genre [slug]\`\n` +
            `• \`${prefix}komiktap ch <slug>\`\n` +
            `• \`${prefix}komiktap baca <url|slug nomor>\`\n` +
            `• \`${prefix}komiktap dl <url|slug> [nomor]\`\n\n` +
            `*Opsi*\n` +
            `• \`--page N\` halaman daftar / awal baca\n` +
            `• \`--all\` baca semua halaman (maks ${PAGE_BATCH_ALL})\n` +
            `• \`--pdf\` \`--cbz\` \`--dir\` format unduhan\n` +
            `• \`--workers N\` paralel unduh gambar\n\n` +
            `_Hasil daftar bisa dipilih dengan nomor: \`${prefix}komiktap 2\`._`,
        buttons: [button.quick('🏠 Terbaru', `${prefix}komiktap`), button.quick('🎭 Genre', `${prefix}komiktap genre`)],
    });
}

/** `.komiktap` — update terbaru. */
async function cmdHome(sock, m, { reply, prefix }) {
    const items = await komiktap.getHome();
    return showMangaList(sock, m, reply, {
        title: '📚 KOMIK TERBARU',
        items: items.slice(0, 20),
        prefix,
        hint: 'Cari judul lain: `.komiktap <judul>` • Panduan: `.komiktap help`',
    });
}

/** `.komiktap cari <judul>` / `.komiktap <judul>` */
async function cmdSearch(sock, m, { args, reply, prefix }) {
    const query = args.join(' ').trim();
    if (!query) return cmdHome(sock, m, { reply, prefix });

    await reply(`🔎 Mencari *${query}* di Komiktap…`);
    const hasil = await komiktap.searchManga(query);
    if (!hasil.length) {
        return reply(`❌ Tidak ada hasil untuk *${query}*.\n_Coba kata kunci lain atau ejaan yang berbeda._`);
    }

    return showMangaList(sock, m, reply, {
        title: `🔎 HASIL: ${query.toUpperCase()}`,
        items: hasil.slice(0, 20),
        prefix,
    });
}

/** `.komiktap detail <slug|url>` / `.komiktap <nomor>` */
async function cmdDetail(sock, m, { args, reply, prefix }) {
    const input = args.join(' ').trim();
    if (!input) return reply(`❌ Pakai: \`${prefix}komiktap detail <slug|url>\``);

    const resolved = resolveManga(input, m.key.remoteJid);
    if (resolved.error) return reply(`❌ ${resolved.error}`);
    return openDetail(sock, m, reply, prefix, resolved.slug);
}

/** `.komiktap genre [slug] [--page N]` */
async function cmdGenre(sock, m, { args, reply, prefix }) {
    const { rest, page } = parseFlags(args);
    const slug = rest.join(' ').trim().toLowerCase();

    if (!slug) {
        const genres = await komiktap.getGenres();
        if (!genres.length) return reply('❌ Tidak ada genre yang terbaca dari Komiktap.');
        const grid = genreGrid(genres.map((g) => g.slug), page);
        const nav = grid.total > 1
            ? `\n\n_Hal. ${grid.page}/${grid.total} • \`${prefix}komiktap genre --page ${grid.page < grid.total ? grid.page + 1 : 1}\`_`
            : '';
        return reply(
            `*🎭 DAFTAR GENRE (${genres.length})*\n\n` +
            `\`\`\`\n${grid.text}\`\`\`\n\n` +
            `Pakai: \`${prefix}komiktap genre action\`${nav}`
        );
    }

    const items = await komiktap.listByGenre(slug, page);
    if (!items.length) {
        return reply(`❌ Tidak ada manga di genre *${slug}* halaman ${page}.\n_Cek ejaan slug: \`${prefix}komiktap genre\`_`);
    }

    return showMangaList(sock, m, reply, {
        title: `🎭 GENRE: ${slug.toUpperCase()} (hal. ${page})`,
        items,
        prefix,
        buttons: [
            button.quick('▶️ Berikutnya', `${prefix}komiktap genre ${slug} --page ${page + 1}`),
            button.quick('🎭 Semua Genre', `${prefix}komiktap genre`),
        ],
    });
}

/** `.komiktap ch <slug|nomor> [--page N]` */
async function cmdChapters(sock, m, { args, reply, prefix }) {
    const { rest, page } = parseFlags(args);
    if (!rest.length) {
        return reply(
            `*📚 DAFTAR CHAPTER*\n\n` +
            `• \`${prefix}komiktap ch <slug>\`\n` +
            `• \`${prefix}komiktap ch <slug> --page 2\`\n` +
            `• \`${prefix}komiktap ch <nomor>\` dari daftar terakhir\n\n` +
            `_Slug didapat dari \`${prefix}komiktap cari <judul>\` → pilih nomor._`
        );
    }

    const resolved = resolveManga(rest.join(' '), m.key.remoteJid);
    if (resolved.error) return reply(`❌ ${resolved.error}`);

    const d = await komiktap.getManga(resolved.slug);
    if (!d.chapters.length) return reply(`❌ *${d.title}* belum punya chapter.`);

    const listBtn = chapterListButton(d, page, prefix);
    const btns = [
        ...(listBtn ? [listBtn] : []),
        button.quick('📖 Baca Terbaru', `${prefix}komiktap baca ${d.chapters[0].url}`),
        button.quick('📄 Detail', `${prefix}komiktap detail ${d.slug}`),
    ].slice(0, 3);

    return sendCard(sock, m, reply, { image: d.cover, body: chapterText(d, page, prefix), buttons: btns });
}

/** `.komiktap baca <url|slug nomor> [--page N] [--all]` */
async function cmdRead(sock, m, { args, reply, prefix }) {
    const { rest, page, all } = parseFlags(args);
    if (!rest.length) {
        return reply(
            `*📖 BACA CHAPTER*\n\n` +
            `• \`${prefix}komiktap baca <url chapter>\`\n` +
            `• \`${prefix}komiktap baca <slug> <nomor chapter>\`\n\n` +
            `_Opsi: \`--page N\` mulai dari halaman N • \`--all\` semua halaman (maks ${PAGE_BATCH_ALL})._`
        );
    }

    const resolved = await resolveChapterUrl(rest.join(' '), m.key.remoteJid);
    if (resolved.error) return reply(`❌ ${resolved.error}`);

    return readChapter(sock, m, reply, prefix, resolved.url, { page, all, mangaTitle: resolved.title });
}

/** `.komiktap dl <url|slug> [nomor] [--pdf|--cbz|--dir] [--workers N] [--page N]` */
async function cmdDownload(sock, m, { args, reply, prefix }) {
    const from = m.key.remoteJid;
    const { rest, format, workers, page } = parseFlags(args);

    if (!rest.length) {
        return reply(
            `*📥 UNDUH CHAPTER*\n\n` +
            `• \`${prefix}komiktap dl <url chapter>\`\n` +
            `• \`${prefix}komiktap dl <slug>\` → pilih chapter lewat tombol\n` +
            `• \`${prefix}komiktap dl <slug> <nomor chapter>\`\n\n` +
            `*Opsi*\n` +
            `• \`--pdf\` (default) • \`--cbz\` • \`--dir\` (ZIP)\n` +
            `• \`--workers N\` paralel unduh (1–12)\n\n` +
            `_Contoh: \`${prefix}komiktap dl one-piece 1080 --cbz --workers 8\`_`
        );
    }

    /* ── slug tanpa nomor → tombol list ── */
    const lastIsNumber = /^\d+(\.\d+)?$/.test(rest[rest.length - 1]);
    if (!/^https?:/i.test(rest[0]) && !lastIsNumber) {
        const resolved = resolveManga(rest.join(' '), from);
        if (resolved.error) return reply(`❌ ${resolved.error}`);
        const d = await komiktap.getManga(resolved.slug);
        if (!d.chapters.length) return reply(`❌ *${d.title}* belum punya chapter.`);

        const rows = chapterRows(d, page, prefix, format);
        const { page: now, pages } = chapterSlice(d, page);
        const nav = pages > 1
            ? `\n_Hal. ${now}/${pages} • \`${prefix}komiktap dl ${d.slug} --page ${now < pages ? now + 1 : 1}\`_`
            : '';

        return sendCard(sock, m, reply, {
            image: d.cover,
            body: `*📥 UNDUH: ${String(d.title).toUpperCase()}*\n_${d.chapters.length} chapter • format ${format.toUpperCase()}_${nav}\n\nPilih chapter lewat tombol di bawah.`,
            buttons: [button.list('📥 Pilih Chapter', [{ title: 'Chapter', rows }])],
        });
    }

    /* ── unduh langsung ── */
    const resolved = await resolveChapterUrl(rest.join(' '), from);
    if (resolved.error) return reply(`❌ ${resolved.error}`);
    const chapterUrl = resolved.url;

    await reply(`⏳ Mengunduh chapter (${format === 'dir' ? 'folder → ZIP' : format.toUpperCase()})…\n_${chapterUrl}_`);

    const file = await komiktap.downloadChapter(chapterUrl, { outDir: DOWNLOAD_DIR, format, workers });
    if (!file) return reply('❌ Chapter ini tidak punya gambar yang bisa diunduh.');

    const { buffer, fileName, mimetype } = packDownload(file, format);
    const size = buffer.length >= 1e6 ? `${(buffer.length / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(buffer.length / 1e3))} KB`;

    return sock.sendMessage(from, {
        document: buffer,
        fileName,
        mimetype,
        caption:
            `📥 *UNDUH KOMIK SELESAI*\n\n` +
            `📄 ${truncate(fileName, 120)}\n` +
            `💾 ${size}\n` +
            `🔗 ${chapterUrl}\n\n` +
            `_Lanjut baca: \`${prefix}komiktap baca ${chapterUrl}\`_`,
    }, { quoted: m });
}

/* ═══════════════════════════════ helper aksi ═══════════════════════════════ */

/** Tampilkan daftar manga bernomor + simpan ke cache chat. */
async function showMangaList(sock, m, reply, { title, items, prefix, hint, buttons }) {
    if (!items.length) return reply(`❌ Tidak ada data untuk *${title}*.`);

    komiktap.remember(m.key.remoteJid, items);
    const body = items.map(mangaListLine).join('\n\n');

    return sendCard(sock, m, reply, {
        image: items[0]?.cover,
        body:
            `*${title}*\n\n${body}\n\n` +
            `Ketik \`${prefix}komiktap <nomor>\` untuk lihat detail.` +
            (hint ? `\n_${hint}_` : ''),
        buttons: buttons || [
            button.quick('🏠 Terbaru', `${prefix}komiktap`),
            button.quick('🎭 Genre', `${prefix}komiktap genre`),
        ],
    });
}

async function openDetail(sock, m, reply, prefix, slugOrUrl) {
    const d = await komiktap.getManga(slugOrUrl);
    return sendCard(sock, m, reply, {
        image: d.cover,
        body: detailText(d, prefix),
        buttons: detailButtons(d, prefix),
    });
}

/** Kirim beberapa halaman chapter sebagai gambar. */
async function readChapter(sock, m, reply, prefix, chapterUrl, { page = 1, all = false, mangaTitle = null } = {}) {
    const from = m.key.remoteJid;
    const ch = await komiktap.getChapter(chapterUrl);
    if (!ch.pages.length) return reply('❌ Chapter ini tidak punya gambar yang bisa dibaca.');

    const total = ch.pages.length;
    const limit = Math.min(all ? PAGE_BATCH_ALL : PAGE_BATCH, total);
    const start = Math.min(Math.max(1, page), total);
    const end = Math.min(start + limit - 1, total);
    const title = mangaTitle || ch.title || 'Komik';

    await reply(`📖 *${truncate(title, 80)}*\n_Mengirim halaman ${start}–${end} dari ${total}…_`);

    let sent = 0;
    let failed = 0;
    let sendFails = 0;

    for (let i = start - 1; i < end; i++) {
        let buffer;
        try {
            buffer = await komiktap.fetchImage(ch.pages[i]);
        } catch {
            failed++;
            continue;
        }
        try {
            await sock.sendMessage(from, {
                image: buffer,
                ...(sent === 0 ? { caption: `📖 *${truncate(title, 80)}*\n_Halaman ${i + 1}/${total}_` } : {}),
            }, sent === 0 ? { quoted: m } : {});
            sent++;
            sendFails = 0;
        } catch {
            sendFails++;
            failed++;
            if (sendFails >= 2) break;
        }
        await sleep(SEND_GAP_MS);
    }

    const next = end < total
        ? `\n\n▶️ Lanjut: \`${prefix}komiktap baca ${chapterUrl} --page ${end + 1}\``
        : `\n\n✅ Selesai${ch.nextUrl ? ` • Chapter berikutnya: \`${prefix}komiktap baca ${ch.nextUrl}\`` : ''}`;

    return reply(
        `📖 *${truncate(title, 80)}*\n` +
        `_${sent} halaman terkirim${failed ? ` • ${failed} gagal` : ''} (${start}–${end}/${total})_` +
        `${next}\n📥 Unduh penuh: \`${prefix}komiktap dl ${chapterUrl}\``
    );
}

/** File hasil unduhan → buffer + nama + mimetype siap kirim. */
function packDownload(file, format) {
    if (format === 'dir') {
        const zip = new AdmZip();
        zip.addLocalFolder(file);
        return {
            buffer: zip.toBuffer(),
            fileName: `${path.basename(path.dirname(file))} - ${path.basename(file)}.zip`,
            mimetype: MIME.zip,
        };
    }
    return {
        buffer: fs.readFileSync(file),
        fileName: `${path.basename(path.dirname(file))} - ${path.basename(file)}`,
        mimetype: MIME[format] || 'application/octet-stream',
    };
}

/* ═══════════════════════════════ router ═══════════════════════════════ */

const SUBCOMMANDS = {
    cari: cmdSearch,
    search: cmdSearch,
    detail: cmdDetail,
    info: cmdDetail,
    genre: cmdGenre,
    genres: cmdGenre,
    ch: cmdChapters,
    chapter: cmdChapters,
    chapters: cmdChapters,
    baca: cmdRead,
    read: cmdRead,
    dl: cmdDownload,
    unduh: cmdDownload,
    download: cmdDownload,
    help: cmdHelp,
    bantuan: cmdHelp,
};

module.exports = {
    name: 'Komiktap',
    command: ['komiktap'],
    category: 'premium',
    premium: true,
    description: 'Cari, baca, dan unduh manga Komiktap lewat subcommand (khusus premium)',
    usage: '.komiktap [cari|detail|genre|ch|baca|dl|help] ...',
    limit: 1,

    async execute(sock, m, ctx) {
        const [first, ...rest] = ctx.args;
        const sub = String(first || '').toLowerCase();
        const subCtx = { ...ctx, args: rest };

        try {
            /* tanpa argumen → update terbaru */
            if (!sub) return await cmdHome(sock, m, ctx);

            /* angka → detail hasil daftar terakhir */
            if (/^\d{1,2}$/.test(sub)) return await cmdDetail(sock, m, ctx);

            /* subcommand dikenal */
            const handler = SUBCOMMANDS[sub];
            if (handler) return await handler(sock, m, subCtx);

            /* bukan subcommand → anggap judul pencarian */
            return await cmdSearch(sock, m, ctx);
        } catch (err) {
            return ctx.reply(failText(err));
        }
    },
};
