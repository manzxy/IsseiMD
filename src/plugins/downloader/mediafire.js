/**
 * MEDIAFIRE DOWNLOADER (scrape) — ambil link unduh langsung dari halaman file
 * MediaFire, lalu kirim berkasnya sebagai dokumen.
 *
 * Alur:
 *   1. Buka halaman https://www.mediafire.com/file/<key>/<nama>
 *   2. Scrape tombol unduh: href="#downloadButton" atau data-scrambled-url (base64).
 *   3. Unduh berkas langsung dari server download*.mediafire.com.
 *
 * Pemakaian: .mediafire <link mediafire>  (alias .mf)
 * Hanya file publik; link folder atau yang butuh password akan ditolak.
 */
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TIMEOUT = 20000;
const DL_TIMEOUT = 5 * 60 * 1000;

const fmtBytes = (n) => {
    const b = Number(n) || 0;
    if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
    if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(2)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
};

const MIME = {
    zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
    apk: 'application/vnd.android.package-archive', pdf: 'application/pdf', mp3: 'audio/mpeg',
    mp4: 'video/mp4', mkv: 'video/x-matroska', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    png: 'image/png', gif: 'image/gif', txt: 'text/plain', json: 'application/json',
    epub: 'application/epub+zip', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};
const mimeOf = (name) => MIME[String(name).split('.').pop().toLowerCase()] || 'application/octet-stream';

/** 'nama file (1).zip' → nama aman tanpa path aneh. */
const safeName = (name) => String(name || '').replace(/[\\/:*?"<>|\r\n]+/g, '_').trim().slice(0, 180) || `mediafire-${Date.now()}.bin`;

const isMediafire = (input) => {
    try {
        const u = new URL(input);
        return /(^|\.)mediafire\.com$/i.test(u.hostname);
    } catch { return false; }
};

/** data-scrambled-url bisa base64 biasa atau base64url. */
function decodeScrambled(s) {
    try { return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8').trim(); }
    catch { return ''; }
}

async function fetchPage(url) {
    const res = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' },
        signal: AbortSignal.timeout(TIMEOUT)
    });
    if (!res.ok) throw new Error(`MediaFire membalas HTTP ${res.status}.`);
    return { url: res.url, html: await res.text() };
}

/** Ambil link unduh + nama + ukuran dari HTML halaman. */
function parsePage(html, pageUrl) {
    // Tombol unduh: cari tag <a> yang punya id="downloadButton" (urutan atribut bebas).
    const tags = html.match(/<a\b[^>]*>/gi) || [];
    const btn = tags.find((t) => /id=["']downloadButton["']/i.test(t)) || tags.find((t) => /data-scrambled-url=/i.test(t)) || '';
    const href = btn.match(/href=["']([^"']+)["']/i)?.[1] || '';
    const scrambled = btn.match(/data-scrambled-url=["']([^"']+)["']/i)?.[1]
        || html.match(/data-scrambled-url=["']([^"']+)["']/i)?.[1] || '';
    let direct = href || (scrambled ? decodeScrambled(scrambled) : '');
    if (direct.startsWith('//')) direct = `https:${direct}`;
    if (!/^https?:\/\//i.test(direct)) {
        const hasPassword = /downloadPassword|password_form|id=["']password/i.test(html);
        throw new Error(hasPassword ? 'File ini dilindungi password / butuh login.' : 'Link unduh tidak ditemukan (file mungkin sudah dihapus atau privat).');
    }

    const title = html.match(/<div class=["']filename["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]
        || html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '';
    const cleanTitle = title.replace(/<[^>]+>/g, '').replace(/\s*[-|]\s*MediaFire\s*$/i, '').trim();
    const urlName = decodeURIComponent(new URL(pageUrl).pathname.split('/').filter(Boolean).pop() || '');
    const name = safeName(cleanTitle || urlName || '');

    const details = html.match(/<ul[^>]*class=["'][^"']*details[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i)?.[1] || '';
    const size = (details.match(/([\d.]+\s*(?:KB|MB|GB|TB))/i) || html.match(/([\d.]+\s*(?:MB|GB))\b/i) || [])[1] || '';

    return { direct, name, size };
}

async function download(direct, referer) {
    const res = await fetch(direct, {
        redirect: 'follow',
        headers: { 'User-Agent': UA, Referer: referer, Accept: '*/*' },
        signal: AbortSignal.timeout(DL_TIMEOUT)
    });
    if (!res.ok) throw new Error(`Gagal mengunduh berkas (HTTP ${res.status}).`);
    const len = Number(res.headers.get('content-length')) || 0;
    const buf = Buffer.from(await res.arrayBuffer());
    const cd = res.headers.get('content-disposition') || '';
    const cdName = cd.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)/i)?.[1];
    return { buf, len: len || buf.length, cdName: cdName ? safeName(decodeURIComponent(cdName)) : '' };
}

module.exports = {
    name: 'MediaFire Downloader',
    command: ['mediafire', 'mf', 'mfdl'],
    category: 'downloader',
    description: 'Unduh file dari link MediaFire (scrape halaman, kirim sebagai dokumen)',
    usage: '.mediafire <link mediafire>',
    limit: 1,

    async execute(sock, m, { args, text, reply, prefix, command, from }) {
        const input = args.find((a) => /^https?:\/\//i.test(a)) || String(text || '').trim();
        if (!input) {
            return reply(
                `📥 *MEDIAFIRE DOWNLOADER*\n\n` +
                `• \`${prefix}${command} <link>\`\n\n` +
                `Contoh: \`${prefix}${command} https://www.mediafire.com/file/xxxx/nama.zip/file\`\n` +
                `_Hanya file publik (bukan folder / password)._`
            );
        }
        if (!isMediafire(input)) return reply('❌ Kirim link MediaFire yang valid.');

        try {
            await reply('⏳ Mengambil info dari MediaFire...');
            const page = await fetchPage(input);
            if (/\/folder\//i.test(page.url)) throw new Error('Link folder belum didukung — kirim link file-nya langsung.');

            const info = parsePage(page.html, page.url);
            await reply(`⬇️ Mengunduh *${info.name}*${info.size ? ` (${info.size})` : ''}...`);

            const file = await download(info.direct, page.url);
            const name = info.name && info.name !== 'file' ? info.name : (file.cdName || info.name);
            const caption = [
                '📦 *MEDIAFIRE*',
                `📄 ${name}`,
                `📊 ${fmtBytes(file.len)}`,
                `🔗 ${page.url}`
            ].join('\n');

            return await sock.sendMessage(from, {
                document: file.buf,
                fileName: name,
                mimetype: mimeOf(name),
                caption
            }, { quoted: m });
        } catch (err) {
            return reply(`❌ *Gagal:* ${err.message}`);
        }
    }
};
