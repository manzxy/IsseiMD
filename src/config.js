/* Muat .env bila ada (tanpa dependency tambahan) supaya WEB_PANEL_URL, PAIRING_NUMBER, dll terbaca juga via `npm start`. */
(function loadDotEnv() {
    const fs = require('fs');
    const path = require('path');
    const file = path.join(__dirname, '..', '.env');
    try {
        if (!fs.existsSync(file)) return;
        for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
            const line = raw.trim();
            if (!line || line.startsWith('#')) continue;
            const eq = line.indexOf('=');
            if (eq < 0) continue;
            const key = line.slice(0, eq).trim();
            let val = line.slice(eq + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
            // Timpa juga bila env berisi string kosong (mis. pm2 menyimpan KIPAY_API_KEY='')
            if (process.env[key] === undefined || process.env[key] === '') process.env[key] = val;
        }
    } catch { /* abaikan: env opsional */ }
})();

module.exports = {
    /* Identitas */
    botName: 'IsseiMD',
    ownerName: 'Manzxy',
    ownerNumber: (process.env.OWNER_NUMBER || '6288989721627').split(',').map(s => s.trim()).filter(Boolean),  // Root Owner: lewat env, pisahkan dengan koma
    prefix: '.',
    prefixes: ['.', '!', '#', '/', '~'],  // dipakai bila multiPrefix aktif (bawaan: aktif)

    /* Login & mode */
    selfMode: false,                       // true = hanya owner, false = publik
    usePairingCode: true,                 // false = pakai QR
    pairingNumber: process.env.PAIRING_NUMBER || '6285829304548',

    /* Pembayaran QRIS (KiPay). WAJIB lewat env KIPAY_API_KEY — jangan menaruh API key di source code. */
    kipay: { api_key: process.env.KIPAY_API_KEY || '', pollIntervalSec: 5 },

    /* Panel web */
    webPanelUrl: process.env.WEB_PANEL_URL || 'https://panel.manzxy.biz.id',

    /* Cloudflare Turnstile — opsional, aktif bila kedua kunci diisi (RAHASIA: secretKey) */
    turnstile: {
        siteKey: process.env.CF_TURNSTILE_SITE_KEY || process.env.TURNSTILE_SITE_KEY || '',
        secretKey: process.env.CF_TURNSTILE_SECRET_KEY || process.env.TURNSTILE_SECRET_KEY || ''
    },

    /* Harga & limit */
    limit: { daily: 50 },                                                   // limit harian user biasa
    premium: { price: { perDay: 2000, perHour: 1000 } },
    jadibot: { max: 10, price: { perDay: 1000, packages: { '7d': 5000, '30d': 15000, '90d': 35000 } } },

    /* Performa */
    antiSpam: { cooldownMs: 0, maxBodyLength: 10000 },                      // 0 = tanpa jeda antar command
    queueConcurrency: 5,                                                   // command paralel (bawaan 3)

    /* Tampilan */
    footerText: 'IsseiMD',
    logoUrl: 'https://lunara.softbotz.my.id/f/IoiSOS6jIVV4.jpeg',
    thumbnailUrl: 'https://lunara.softbotz.my.id/f/IoiSOS6jIVV4.jpeg',
    sourceUrl: 'https://zapo.to',
    replyStyle: 'forward',                // forward = kartu dokumen + saluran | ad = externalAdReply | plain = teks
    channel: { jid: '', name: 'IsseiMD' }, // atau cukup ketik .setch <link saluran>
    menu: { useButtons: true, imageUrl: 'https://lunara.softbotz.my.id/f/LD7ifrOK77oy.jpeg' },           // true = menu bertombol, false = menu teks
    button: { listMode: 'legacy' }         // native = tombol native-flow (WA modern) | legacy = listMessage lama
};
