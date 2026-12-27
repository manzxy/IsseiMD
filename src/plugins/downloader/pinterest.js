const {
    BASE_URL,
    search,
    getPin,
    findBySearch,
    extractPinId,
    downloadMedia,
    cacheRemember,
    cacheRecall,
    cacheMeta,
    isOpaqueId
} = require('../../lib/services/pinterest');
const { button } = require('../../lib/wa/rich');
const { logWarn } = require('../../lib/core/logger');

const MAX_SEND = 10;
const DEFAULT_COUNT = 5;
const SEND_GAP_MS = 350;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchAll(results, concurrency = 3) {
    const out = new Array(results.length).fill(null);
    let cursor = 0;
    const worker = async () => {
        while (cursor < results.length) {
            const i = cursor++;
            const url = results[i].image || results[i].thumbnail;
            if (!url) continue;
            try {
                const buf = await downloadMedia(url, { retries: 1 });
                if (buf?.length) out[i] = { buf, result: results[i] };
            } catch {}
        }
    };
    await Promise.all(Array.from({ length: Math.min(concurrency, results.length) }, worker));
    return out.filter(Boolean);
}

async function sendImages(sock, from, items, caption, quoted) {
    let sent = 0;
    for (let i = 0; i < items.length; i++) {
        try {
            await sock.sendMessage(from, {
                image: items[i].buf,
                caption: i === 0 ? caption : undefined
            }, { quoted: i === 0 ? quoted : undefined });
            sent++;
        } catch {}
        if (i < items.length - 1) await sleep(SEND_GAP_MS);
    }
    return sent;
}

async function buildCards(results, prefix, total) {
    const thumbs = new Array(results.length).fill(null);
    let cursor = 0;
    const worker = async () => {
        while (cursor < results.length) {
            const i = cursor++;
            const url = results[i].thumbnail || results[i].image;
            if (!url) continue;
            try {
                const buf = await downloadMedia(url, { retries: 1 });
                if (buf?.length) thumbs[i] = buf;
            } catch {}
        }
    };
    await Promise.all(Array.from({ length: Math.min(4, results.length) }, worker));

    return results.map((r, i) => {
        const title = String(r.title || 'Tanpa judul').trim().slice(0, 80);
        const size = r.width && r.height ? `${r.width}×${r.height} • ` : '';
        return {
            title: `${i + 1}. ${title}`.slice(0, 45),
            body: `${title}\n${size}Hasil ${i + 1} dari ${total}\nKetuk *Unduh HD* untuk gambar penuh.`,
            footer: `id.pinterest.com • ${i + 1}/${total}`,
            ...(thumbs[i] ? { image: thumbs[i] } : {}),
            buttons: [
                button.quick(`Unduh HD #${i + 1}`, `${prefix}pindl ${i + 1}`),
                button.url('Buka Pin', r.url)
            ]
        };
    });
}

const extOf = (url) => {
    if (/\.png(\?|$)/i.test(url)) return 'png';
    if (/\.gif(\?|$)/i.test(url)) return 'gif';
    if (/\.webp(\?|$)/i.test(url)) return 'webp';
    return 'jpg';
};
const mimeOf = (ext) => ({ png: 'image/png', gif: 'image/gif', webp: 'image/webp' }[ext] || 'image/jpeg');
const kb = (buf) => Math.round(buf.length / 1024);

async function deliver(sock, from, m, { buf, url, title, asDoc }) {
    const ext = extOf(url);
    const fileName = `pinterest-${Date.now()}.${ext}`;
    const caption = `📌 *PIN${title ? ` — ${title.slice(0, 100)}` : ''}*\n📦 ${kb(buf)} KB • ${BASE_URL}`;
    if (asDoc) {
        return sock.sendMessage(from, {
            document: buf, mimetype: mimeOf(ext), fileName, caption
        }, { quoted: m });
    }
    try {
        return await sock.sendMessage(from, { image: buf, caption }, { quoted: m });
    } catch {
        return sock.sendMessage(from, {
            document: buf, mimetype: mimeOf(ext), fileName, caption
        }, { quoted: m });
    }
}

async function runSearch(sock, m, ctx) {
    const { args, reply, prefix, command } = ctx;
    const from = m.key.remoteJid;
    let count = DEFAULT_COUNT;
    let listOnly = false;
    let more = false;
    const words = [];

    for (let i = 0; i < args.length; i++) {
        const flag = String(args[i]).toLowerCase();
        if (flag === '-list' || flag === '--list' || flag === '-l') { listOnly = true; continue; }
        if (flag === '-more' || flag === '--more' || flag === '-next') { more = true; continue; }
        if (flag === '-n' || flag === '--n') {
            const n = parseInt(args[i + 1], 10);
            if (Number.isFinite(n) && n > 0) count = Math.min(n, MAX_SEND);
            i++;
            continue;
        }
        words.push(args[i]);
    }

    let query = words.join(' ').trim();
    const prev = cacheMeta(from);
    if (more && !query) {
        if (!prev?.query) {
            return reply(`❌ Belum ada pencarian di chat ini.\nCari dulu: \`${prefix}${command} <kata kunci>\``);
        }
        query = prev.query;
    }
    if (!query) {
        return reply(
            `*📌 PINTEREST SEARCH*\n\n` +
            `• \`${prefix}${command} anime aesthetic\` — ${DEFAULT_COUNT} kartu carousel\n` +
            `• \`${prefix}${command} kucing lucu -n 10\` — sampai ${MAX_SEND} gambar\n` +
            `• \`${prefix}${command} wallpaper -list\` — daftar link saja\n` +
            `• \`${prefix}${command} -more\` — halaman berikutnya\n\n` +
            `_Sumber: ${BASE_URL}_\n_Unduh HD: \`${prefix}pindl <nomor>\` atau \`${prefix}pindl <link pin>\`_`
        );
    }

    const sameQuery = Boolean(prev?.query) && prev.query === query;
    const bookmarks = more && sameQuery ? (prev.bookmarks || []) : [];
    if (more && prev?.query && !sameQuery) await reply('ℹ️ Query berubah, mulai dari halaman pertama.');

    await reply(`🔍 Mencari *${query}* di Pinterest...`);

    let data;
    try {
        data = await search(query, { pageSize: count, bookmarks });
    } catch (err) {
        return reply(`❌ Gagal mencari.\n_${err.message}_`);
    }
    if (!data.results.length) {
        return reply(`❌ Tidak ada hasil untuk *${query}*.\n_Coba kata kunci bahasa Inggris._`);
    }

    const results = data.results.slice(0, count);
    cacheRemember(from, results, { query, bookmarks: data.bookmarks, at: Date.now() });

    if (listOnly) {
        const lines = results.map((r, i) => `${i + 1}. *${(r.title || 'Tanpa judul').slice(0, 60)}*\n   ${r.url}`).join('\n');
        const next = data.hasMore ? `\n\n_Lanjut: \`${prefix}${command} ${query} -more\`_` : '';
        return reply(`📌 *PINTEREST — ${query}*\n\n${lines}\n\n_Unduh: \`${prefix}pindl <nomor>\` • ${results.length} hasil._${next}`);
    }

    const cards = await buildCards(results, prefix, results.length);
    const nextHint = data.hasMore ? `\n_Geser habis lalu \`${prefix}${command} ${query} -more\` untuk lanjut._` : '';
    const mainContent = {
        body: `📌 *Pinterest — ${query}*\n${results.length} gambar • geser kartu & ketuk *Unduh HD* untuk kualitas penuh.${nextHint}`,
        footer: ctx.config?.footerText
    };

    // Carousel butuh kartu bergambar. Kalau sebagian besar thumbnail gagal
    // diunduh, WA bisa menolak/menyembunyikan carousel -> langsung kirim gambar.
    const hasImages = cards.filter((c) => c.image).length >= Math.min(2, cards.length);
    if (hasImages) {
        try {
            await sock.sendCarousel(from, mainContent, cards, m);
            return;
        } catch (err) {
            logWarn('PINTEREST', `carousel gagal, fallback gambar: ${err?.message}`);
        }
    }

    const items = await fetchAll(results);
    if (!items.length) return reply('❌ Hasil ketemu tapi semua gambar gagal diunduh. Coba lagi sebentar.');
    const caption = `📌 *Pinterest — ${query}*\n${items.length} gambar • \`${prefix}pindl <nomor>\` untuk HD`;
    const sent = await sendImages(sock, from, items, caption, m);
    if (sent === 0) return reply('❌ Gambar gagal dikirim.');
    if (sent < items.length) await reply(`ℹ️ ${sent}/${items.length} gambar terkirim.`);
}

async function runDownload(sock, m, ctx) {
    const { args, reply, prefix, command } = ctx;
    const from = m.key.remoteJid;
    let asDoc = false;
    const rest = [];
    for (const raw of args) {
        const flag = String(raw).toLowerCase();
        if (flag === '-doc' || flag === '--doc' || flag === '-file') { asDoc = true; continue; }
        rest.push(raw);
    }
    const target = rest.join(' ').trim();
    if (!target) {
        return reply(
            `*📌 PINTEREST DOWNLOAD*\n\n` +
            `• \`${prefix}${command} 3\` — hasil ke-3 dari \`${prefix}pinsearch\`\n` +
            `• \`${prefix}${command} https://pin.it/xxxx\`\n` +
            `• \`${prefix}${command} ${BASE_URL}/pin/123.../\`\n\n` +
            `*Opsi:* \`-doc\` — kirim sebagai file\n_Kualitas: originals (tanpa kompres)_`
        );
    }

    let found = null;
    if (/^\d{1,2}$/.test(target)) {
        const list = cacheRecall(from);
        if (!list) return reply(`❌ Belum ada hasil \`${prefix}pinsearch\` di chat ini.\nCari dulu: \`${prefix}pinsearch <kata kunci>\``);
        const n = parseInt(target, 10);
        if (n < 1 || n > list.length) return reply(`❌ Nomor harus 1–${list.length}.`);
        found = list[n - 1];
    } else {
        let pinId;
        try {
            pinId = await extractPinId(target);
        } catch {
            return reply(`❌ Input tidak dikenali.\n\nGunakan nomor hasil \`${prefix}pinsearch\`, URL Pinterest, atau \`https://pin.it/...\`.`);
        }
        found = (cacheRecall(from) || []).find((r) => r.id === pinId) || null;
        if (!found) {
            try {
                found = await getPin(pinId);
            } catch {}
        }
        if (!found) {
            try {
                found = await findBySearch(pinId, target);
            } catch {}
        }
        if (!found) {
            if (isOpaqueId(pinId)) {
                return reply(
                    `❌ Pin ini memakai ID model baru yang tidak bisa dibaca langsung.\n\n` +
                    `*Solusinya:* cari dulu lewat \`${prefix}pinsearch <kata kunci>\`, lalu unduh dengan nomornya:\n\`${prefix}${command} 3\``
                );
            }
            return reply(`❌ Pin \`${pinId}\` tidak ditemukan. Mungkin sudah dihapus atau privat.`);
        }
    }

    if (!found.image) return reply('❌ Pin ini tidak punya gambar.');
    await reply('⏳ Mengunduh...');
    try {
        const buf = await downloadMedia(found.image);
        return await deliver(sock, from, m, { buf, url: found.image, title: found.title, asDoc });
    } catch (err) {
        return reply(`❌ Gagal mengunduh: ${err.message}`);
    }
}

module.exports = {
    name: 'Pinterest',
    command: ['pinsearch', 'pindl'],
    category: 'downloader',
    description: 'Cari & unduh gambar dari id.pinterest.com',
    usage: '.pinsearch <kata kunci> [-n jumlah] [-list] [-more] • .pindl <nomor|url> [-doc]',
    order: 1,

    async execute(sock, m, ctx) {
        const cmd = String(ctx.command || '').toLowerCase();
        if (cmd === 'pindl') return runDownload(sock, m, ctx);
        return runSearch(sock, m, ctx);
    }
};
