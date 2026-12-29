const config = require('../../config');
const {
    renderBrat, parseColor, looksLikeColor, contrastInk,
    MAX_TEXT, normalizeText, STICKER_PACK, DEFAULT_BG
} = require('../../lib/services/brat');
const { makeSticker } = require('../../lib/services/sticker');

const COLOR_RE = /(?:^|\s)(?:--(?:color|bg|warna)|-c)(?:=|\s+)([^\s]+)/i;
const INK_RE = /(?:^|\s)(?:--(?:text|fg|teks)|-t)(?:=|\s+)([^\s]+)/i;
const STICKER_RE = /(?:^|\s)--(?:sticker|stiker)(?=\s|$)/i;

const COLOR_HELP = 'putih, hitam, merah, pink, hijau, biru, kuning, ungu, oranye, abu, lime, cyan, emas, navy, dll.';

function usage(prefix = '.') {
    return (
        `🟢 *BRAT STICKER*\n` +
        `━━━━━━━━━━━━━━\n` +
        `• \`${prefix}brat <teks>\` → stiker BRAT (latar putih)\n` +
        `• \`${prefix}brat <warna> <teks>\` → latar warna custom\n` +
        `• \`${prefix}brat --color <warna> <teks>\` → latar warna custom\n` +
        `• \`${prefix}brat --text <warna> <teks>\` → warna teks custom\n` +
        `• \`${prefix}brats <teks>\` → alias stiker\n\n` +
        `*Contoh:*\n` +
        `${prefix}brat i think so\n` +
        `${prefix}brat pink brat summer\n` +
        `${prefix}brat --color #8ACE00 brat\n` +
        `${prefix}brat --color black --text white hello\n\n` +
        `Warna: hex \`#RRGGBB\` atau nama — ${COLOR_HELP}\n` +
        `Default: latar *putih* (${DEFAULT_BG}), warna teks otomatis menyesuaikan kontras.\n` +
        `Bisa juga reply pesan teks lalu ketik *${prefix}brat*.\n` +
        `_Teks otomatis lowercase, emoji didukung, maksimal ${MAX_TEXT} karakter._`
    );
}

function takeOption(input, re) {
    const m = input.match(re);
    if (!m) return { value: '', rest: input };
    return { value: m[1], rest: input.replace(m[0], ' ').replace(/[ \t]+/g, ' ').trim() };
}

function parseBratArgs(raw, quotedText = '') {
    let working = String(raw || '').trim();
    const colorOpt = takeOption(working, COLOR_RE);
    working = colorOpt.rest;
    const inkOpt = takeOption(working, INK_RE);
    working = inkOpt.rest;
    working = working.replace(STICKER_RE, ' ').replace(/[ \t]+/g, ' ').trim();
    if (!working && quotedText) working = String(quotedText).trim();

    let bgRaw = colorOpt.value;
    if (!bgRaw) {
        const first = working.match(/^(\S+)\s+([\s\S]+)$/);
        if (first && looksLikeColor(first[1])) {
            bgRaw = first[1];
            working = first[2].trim();
        }
    }
    const bg = bgRaw ? parseColor(bgRaw) : DEFAULT_BG;
    const ink = inkOpt.value ? parseColor(inkOpt.value) : (bg ? contrastInk(bg) : null);
    return { text: working, bgRaw, inkRaw: inkOpt.value, bg, ink };
}

module.exports = {
    name: 'Brat Sticker',
    command: ['brat', 'brats', 'bratsticker'],
    category: 'canvas',
    description: 'Buat stiker WebP gaya cover BRAT (default putih, warna bisa diatur)',
    usage: '.brat <teks>  |  .brat <warna> <teks>  |  .brat --color <warna> <teks>',
    limit: 0,
    async execute(sock, m, { from, text, quoted, prefix, reply, pushname }) {
        const quotedText = String(quoted?.text || '').trim();
        const raw = String(text || quotedText || '').trim();
        if (!raw || /^(help|bantuan|fitur)$/i.test(raw)) return await reply(usage(prefix));

        const parsed = parseBratArgs(raw, quotedText);
        if (parsed.bgRaw && !parsed.bg) return await reply(`❌ Warna latar *${parsed.bgRaw}* tidak valid.\nGunakan hex \`#RRGGBB\` atau nama — ${COLOR_HELP}`);
        if (parsed.inkRaw && !parsed.ink) return await reply(`❌ Warna teks *${parsed.inkRaw}* tidak valid.\nGunakan hex \`#RRGGBB\` atau nama — ${COLOR_HELP}`);
        if (!parsed.text) return await reply(`Teksnya belum ada.\nContoh: *${prefix}brat i think so*`);
        if (normalizeText(parsed.text).length > MAX_TEXT) return await reply(`❌ Teks terlalu panjang (maks ${MAX_TEXT} karakter).`);
        if (sock.mediaOk && !sock.mediaOk()) return await reply('🔄 Koneksi media sedang disambung ulang otomatis. Coba lagi sebentar.');

        try {
            const result = await renderBrat(parsed.text, { bg: parsed.bg, ink: parsed.ink });
            const meta = { pack: config.botName || STICKER_PACK, author: pushname || config.ownerName || 'IsseiMD' };
            const sticker = await makeSticker(result.buffer, meta);
            await sock.sendMessage(from, { sticker }, { quoted: m });
        } catch (err) {
            if (err.code === 'NO_CANVAS') return await reply('❌ Modul canvas belum terpasang di server.');
            if (err.code === 'NO_SHARP') return await reply('❌ Fitur stiker butuh `sharp`. Jalankan: npm i sharp');
            await reply(`❌ Gagal membuat BRAT: ${err.message}`);
        }
    },
    _parseBratArgs: parseBratArgs,
    _usage: usage
};
