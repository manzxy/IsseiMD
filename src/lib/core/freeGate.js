/**
 * GERBANG LISENSI EDISI FREE
 * ------------------------------------------------------------------
 * Dijalankan paling awal oleh src/index.js, dicek ulang sebelum connect
 * (zapoEngine), dan dipantau berkala selama bot hidup.
 *
 * Lapisan proteksi:
 *   1. Public key penerbit di-embed di sini (tidak dibaca dari file).
 *   2. Hanya private key yang public-nya cocok dengan key embedded yang
 *      dianggap penerbit asli (menambah keypair sendiri tidak lolos).
 *   3. Cek tanda tangan + masa berlaku (Ed25519).
 *   4. Cek daftar pencabutan (.license-revoked.json, bila ada).
 *   5. Key individual diikat ke fingerprint mesin (.license-lock).
 *   6. Verifikasi diulang saat connect dan tiap 30 menit.
 *
 * Catatan: source JS tetap bisa diedit, jadi ini mencegah bypass sederhana
 * (ganti public key, keypair sendiri, jalankan index.js langsung), bukan
 * proteksi anti-tamper tingkat biner.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { verifySignature } = require('./license');

const ROOT = path.join(__dirname, '..', '..', '..');
const KEY_FILE = path.join(ROOT, '.license-key');
const PRIVATE_FILE = path.join(ROOT, '.license-private.pem');
const LOCK_FILE = path.join(ROOT, '.license-lock');
const REVOKED_FILE = path.join(ROOT, '.license-revoked.json');

const EMBEDDED_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEASIml+A8ct4XglrMsz4gyvKX6rPGrZ2A1fel3HMQhz9E=
-----END PUBLIC KEY-----`;

/** Key dari env LICENSE_KEY atau file .license-key. */
function readKey() {
    const env = String(process.env.LICENSE_KEY || '').trim();
    if (env) return env;
    try { return fs.readFileSync(KEY_FILE, 'utf8').trim(); } catch { return ''; }
}

/** true hanya bila private key yang ada benar-benar milik penerbit. */
function isIssuer() {
    try {
        const priv = fs.readFileSync(PRIVATE_FILE, 'utf8');
        const pub = crypto.createPublicKey(priv).export({ type: 'spki', format: 'pem' }).trim();
        return pub === EMBEDDED_PUBLIC_KEY.trim();
    } catch { return false; }
}

/** Fingerprint mesin sederhana (host + OS + arsitektur + MAC non-internal). */
function fingerprint() {
    const macs = Object.values(os.networkInterfaces()).flat()
        .filter((i) => i && !i.internal && i.mac && i.mac !== '00:00:00:00:00:00')
        .map((i) => i.mac).sort();
    return crypto.createHash('sha256')
        .update([os.hostname(), os.platform(), os.arch(), macs.join(',')].join('|'))
        .digest('hex');
}

/** false bila ID key ada di daftar pencabutan. */
function checkRevoked(id) {
    if (!id) return true;
    try {
        const list = JSON.parse(fs.readFileSync(REVOKED_FILE, 'utf8'));
        return !(Array.isArray(list) && list.map(String).includes(String(id)));
    } catch { return true; }
}

/** Key individual hanya untuk mesin pertama yang memakainya. */
function checkMachineLock(payload) {
    if (payload?.k !== 'individual' || !payload.j) return { ok: true };
    const fp = fingerprint();
    let map = {};
    try { map = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8')) || {}; } catch {}
    const saved = map[payload.j];
    if (saved && saved !== fp) {
        return { ok: false, reason: 'MACHINE_MISMATCH', message: 'Key individual ini terikat ke mesin lain. Hubungi owner.' };
    }
    if (!saved) {
        map[payload.j] = fp;
        try { fs.writeFileSync(LOCK_FILE, JSON.stringify(map, null, 2), { mode: 0o600 }); } catch {}
    }
    return { ok: true };
}

function check(key) {
    if (!key) {
        return {
            ok: false,
            reason: 'NO_KEY',
            message: 'License key belum ada. Simpan dengan: node free.js --save MZF-...'
        };
    }
    const result = verifySignature(key, { publicKey: EMBEDDED_PUBLIC_KEY });
    if (!result.ok) return result;
    if (!checkRevoked(result.payload?.j)) {
        return { ok: false, reason: 'REVOKED', message: 'Lisensi ini sudah dicabut owner.' };
    }
    const lock = checkMachineLock(result.payload);
    if (!lock.ok) return lock;
    return result;
}

/** Dipanggil di awal entry point. Keluar (exit 1) bila lisensi tidak sah. */
function enforce() {
    if (isIssuer()) return { ok: true, issuer: true };
    const result = check(readKey());
    if (!result.ok) {
        console.error(`\n❌ Edisi free butuh lisensi valid [${result.reason}]\n   ${result.message}\n`);
        process.exit(1);
    }
    return result;
}

/** Verifikasi ulang berkala selama proses hidup. */
function watch(ms = 30 * 60 * 1000) {
    if (isIssuer()) return null;
    const timer = setInterval(() => {
        const result = check(readKey());
        if (!result.ok) {
            console.error(`\n❌ Lisensi tidak lagi valid [${result.reason}]\n   ${result.message}\n`);
            process.exit(1);
        }
    }, ms);
    timer.unref?.();
    return timer;
}

module.exports = { enforce, watch, check, isIssuer, readKey, EMBEDDED_PUBLIC_KEY, KEY_FILE };
