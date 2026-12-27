/**
 * CLOUDFLARE TURNSTILE — proteksi captcha untuk pendaftaran panel web.
 *
 * Opsional dan DEFAULT MATI. Widget aktif hanya bila kedua kunci diisi:
 *   CF_TURNSTILE_SITE_KEY  → dipakai browser (boleh publik)
 *   CF_TURNSTILE_SECRET_KEY → dipakai server (RAHASIA, jangan kirim ke klien)
 *
 * Verifikasi gagal = pendaftaran ditolak (fail-closed), supaya key tidak
 * bisa diabaikan sewaktu Cloudflare sedang tidak dapat dijangkau.
 */
const config = require('../../config');
const { logWarn } = require('../core/logger');

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function siteKey() {
    return String(config.turnstile?.siteKey || '').trim();
}

function secretKey() {
    return String(config.turnstile?.secretKey || '').trim();
}

const enabled = () => Boolean(siteKey() && secretKey());

/**
 * Periksa token captcha di server.
 * @param {string} token response token dari widget
 * @param {string} [ip] IP klien (dipercaya hanya dari proxy internal)
 * @returns {Promise<{ok:boolean, error?:string, skipped?:boolean}>}
 */
async function verify(token, ip = '') {
    if (!enabled()) return { ok: true, skipped: true };
    if (!token || typeof token !== 'string' || token.length > 4096) {
        return { ok: false, error: 'Verifikasi keamanan belum selesai. Tunggu captcha lalu coba lagi.' };
    }
    try {
        const res = await fetch(VERIFY_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                secret: secretKey(),
                response: token,
                ...(ip ? { remoteip: ip } : {})
            }),
            signal: AbortSignal.timeout(8000)
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (data?.success === true) return { ok: true };
        const codes = Array.isArray(data?.['error-codes']) ? data['error-codes'].join(', ') : 'tidak diketahui';
        logWarn('TURNSTILE', `Verifikasi ditolak: ${codes}`);
        return { ok: false, error: 'Verifikasi keamanan gagal. Muat ulang halaman lalu coba lagi.' };
    } catch (err) {
        logWarn('TURNSTILE', `Gagal menghubungi Cloudflare: ${err.message}`);
        return { ok: false, error: 'Verifikasi keamanan sementara tidak tersedia. Coba lagi sebentar.' };
    }
}

module.exports = { enabled, siteKey, secretKey, verify, SCRIPT_URL, VERIFY_URL };
