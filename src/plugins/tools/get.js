/**
 * Plugin: GET URL
 * Mengambil isi URL apa pun dan mengirimkannya kembali:
 *   - Teks / JSON / XML / CSV / HTML → dikirim utuh (dipecah per pesan, tanpa dipotong)
 *   - Gambar / audio / video        → dikirim sebagai media
 *   - Lainnya (PDF, ZIP, dll)       → dikirim sebagai dokumen
 * Plus detail respons: status, content-type, ukuran, URL final, server, last-modified.
 *
 * Pemakaian:
 *   .get <url>            kirim isi URL
 *   .get <url> --head     hanya detail header (tanpa isi)
 *   .get <url> --text     HTML diubah jadi teks polos
 *
 * Batas unduhan (memori VPS) lewat env GET_MAX_MB (default 100).
 * Alamat privat/localhost diblokir demi keamanan (SSRF); izinkan dengan
 * env GET_ALLOW_PRIVATE=1 bila memang perlu.
 */
const path = require('node:path');
const dns = require('node:dns').promises;
const net = require('node:net');

const CHUNK = 25000;            // per pesan WhatsApp (dipotong hanya karena batas protokol)
const TIMEOUT_MS = 60000;
const MAX_MB = Number(process.env.GET_MAX_MB) || 100;
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const ALLOW_PRIVATE = process.env.GET_ALLOW_PRIVATE === '1';

/** true bila IP privat/loopback/link-local yang tidak boleh diakses bot. */
function ipPrivat(ip) {
    if (!net.isIP(ip)) return false;
    if (ip.startsWith('::ffff:')) ip = ip.slice(7);
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
    }
    const low = ip.toLowerCase();
    return low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80');
}

/** Tolak URL ke host privat (kecuali diizinkan lewat env). */
async function pastikanPublik(u) {
    if (ALLOW_PRIVATE) return;
    const host = new URL(u).hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host)) {
        if (ipPrivat(host)) throw new Error('Alamat privat/localhost tidak diizinkan.');
        return;
    }
    if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new Error('Host lokal tidak diizinkan.');
    let hasil;
    try { hasil = await dns.lookup(host, { all: true }); } catch { return; }   // biar fetch yang melaporkan DNS error
    if (hasil.some((x) => ipPrivat(x.address))) throw new Error('Host mengarah ke alamat privat.');
}

const fmtBytes = (n) => {
    const v = Number(n) || 0;
    if (v < 1024) return `${v} B`;
    if (v < 1024 ** 2) return `${(v / 1024).toFixed(1)} KB`;
    if (v < 1024 ** 3) return `${(v / 1024 ** 2).toFixed(2)} MB`;
    return `${(v / 1024 ** 3).toFixed(2)} GB`;
};

function stripHtml(html) {
    return String(html)
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
        .replace(/\s{2,}/g, ' ');
}

const isTextType = (t) => /^text\/|json|xml|javascript|csv|yaml|x-www-form-urlencoded|graphql/i.test(t);

/** Pecah teks jadi beberapa pesan tanpa membuang isi. */
async function kirimTeks(reply, teks) {
    const all = String(teks);
    if (!all.trim()) return reply('(isi kosong)');
    for (let i = 0; i < all.length; i += CHUNK) await reply(all.slice(i, i + CHUNK));
}

function detail({ status, statusText, url, finalUrl, type, size, headers }) {
    const lines = [
        `🌐 *GET ${status} ${statusText || ''}*`.trim(),
        `🔗 ${finalUrl && finalUrl !== url ? `${url}\n➡️ ${finalUrl}` : url}`,
        `📄 *Type:* ${type || '-'}`,
        `📦 *Ukuran:* ${fmtBytes(size)}`
    ];
    for (const [k, label] of [['server', 'Server'], ['last-modified', 'Terakhir diubah'], ['content-disposition', 'Disposisi']]) {
        const v = headers.get(k);
        if (v) lines.push(`• ${label}: ${v.slice(0, 120)}`);
    }
    return lines.join('\n');
}

module.exports = {
    name: 'GET URL',
    command: ['get', 'fetch', 'curl', 'urlget'],
    category: 'tools',
    description: 'Ambil isi URL apa pun (teks, JSON, gambar, audio, video, dokumen) tanpa dipotong',
    usage: '.get <url> [--head] [--text]',
    limit: 1,

    async execute(sock, m, { text, reply, from, prefix, command }) {
        const args = String(text || '').trim().split(/\s+/).filter(Boolean);
        const url = args.find((a) => /^https?:\/\//i.test(a));
        const headOnly = args.includes('--head');
        const asText = args.includes('--text');

        if (!url) {
            return reply(
                `🌐 *GET URL*\n\n` +
                `• \`${prefix}${command} <url>\` ambil isi URL\n` +
                `• \`${prefix}${command} <url> --head\` detail header saja\n` +
                `• \`${prefix}${command} <url> --text\` HTML jadi teks polos\n\n` +
                `_Mendukung teks/JSON/HTML, gambar, audio, video, dan dokumen._`
            );
        }

        const cap = MAX_MB * 1024 * 1024;
        try {
            await pastikanPublik(url);
            const res = await fetch(url, {
                headers: { 'User-Agent': UA, Accept: '*/*' },
                redirect: 'follow',
                signal: AbortSignal.timeout(TIMEOUT_MS)
            });
            await pastikanPublik(res.url || url);   // cek juga setelah redirect
            const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
            const info = detail({
                status: res.status,
                statusText: res.statusText,
                url,
                finalUrl: res.url,
                type,
                size: Number(res.headers.get('content-length')) || 0,
                headers: res.headers
            });

            if (headOnly) {
                await res.body?.cancel();
                return reply(info);
            }

            const declared = Number(res.headers.get('content-length')) || 0;
            if (declared && declared > cap) {
                await res.body?.cancel();
                return reply(`${info}\n\n❌ File terlalu besar (${fmtBytes(declared)} > ${MAX_MB} MB).\n_Ubah env GET_MAX_MB untuk menaikkan batas._`);
            }

            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length > cap) return reply(`${info}\n\n❌ File terlalu besar (${fmtBytes(buf.length)} > ${MAX_MB} MB).`);

            const jid = from || m.chat || m.key?.remoteJid;
            const namaFile = decodeURIComponent(path.basename(new URL(res.url || url).pathname)) || `file-${Date.now()}`;

            // ── Media ──
            if (type.startsWith('image/')) {
                if (!jid) return reply(`${info}\n\n(chat tidak dikenali)`);
                return await sock.sendMessage(jid, { image: buf, caption: info }, { quoted: m });
            }
            if (type.startsWith('audio/')) {
                if (!jid) return reply(`${info}\n\n(chat tidak dikenali)`);
                return await sock.sendMessage(jid, { audio: buf, mimetype: type }, { quoted: m });
            }
            if (type.startsWith('video/')) {
                if (!jid) return reply(`${info}\n\n(chat tidak dikenali)`);
                return await sock.sendMessage(jid, { video: buf, caption: info }, { quoted: m });
            }

            // ── Teks ──
            if (isTextType(type) || (!type && !/[\x00-\x08\x0E-\x1F]/.test(buf.subarray(0, 512).toString('latin1')))) {
                const charset = /charset=([\w-]+)/i.exec(res.headers.get('content-type') || '')?.[1] || 'utf-8';
                let teks;
                try { teks = new TextDecoder(charset).decode(buf); } catch { teks = buf.toString('utf8'); }
                if (/json/i.test(type)) {
                    try { teks = JSON.stringify(JSON.parse(teks), null, 2); } catch { /* biarkan mentah */ }
                } else if (asText && /html/i.test(type)) {
                    teks = stripHtml(teks);
                }
                await reply(info);
                return await kirimTeks(reply, teks);
            }

            // ── Dokumen ──
            if (!jid) return reply(`${info}\n\n(chat tidak dikenali)`);
            return await sock.sendMessage(jid, {
                document: buf,
                fileName: namaFile.slice(0, 80),
                mimetype: type || 'application/octet-stream',
                caption: info
            }, { quoted: m });
        } catch (err) {
            const msg = /timeout|abort/i.test(String(err?.name || err?.message))
                ? 'Waktu habis menunggu server.'
                : (err?.message || 'Gagal mengambil URL.');
            return reply(`❌ *GET gagal*\n${msg}`);
        }
    }
};
