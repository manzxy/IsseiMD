/**
 * IsseiMD — License Issuer (Ed25519)
 * ------------------------------------------------------------------
 * Mesin PENERBIT (ManzxyBase / produksi). Menyimpan private key dan
 * menerbitkan license key yang ditandatangani secara asimetris.
 *
 * Kenapa Ed25519, bukan HMAC: pada model HMAC secret harus ada di client
 * untuk verifikasi, sehingga user bisa membuat key sendiri. Dengan Ed25519,
 * private key HANYA ada di sini; client free hanya punya public key untuk
 * memverifikasi — tidak bisa meniru tanda tangan.
 *
 * Key tidak diikat ke mesin oleh penerbit. Cukup key. Durasi diatur saat
 * penerbitan. Jenis key:
 *   - shared     → bisa dipakai banyak bot/user (rame-rame)
 *   - individual → hanya 1 mesin; lock lokal otomatis di client (tanpa kirim
 *                  fingerprint ke owner)
 *
 * Key format: MZF-<base64url(payload)>.<base64url(signature)>
 * payload = { c: customer, e: expiry ms (0=lifetime),
 *             t: tier, k: kind, j: id, v: 2 }
 *
 * File (di root proyek, JANGAN di-commit):
 *   .license-private.pem  private key penerbit
 *   .license-public.pem   public key (disalin ke script free)
 *
 * CLI: node scripts/license.js <perintah>
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PREFIX = 'MZF-';
const ROOT = path.join(__dirname, '..', '..', '..');
const PRIV_FILE = path.join(ROOT, '.license-private.pem');
const PUB_FILE = path.join(ROOT, '.license-public.pem');

const DAY = 24 * 3600 * 1000;

/* ─────────────── Jenis key ─────────────── */

const KIND_ALIASES = {
    shared: 'shared', rame: 'shared', 'rame-rame': 'shared', rame2: 'shared',
    many: 'shared', multi: 'shared', bersama: 'shared', umum: 'shared', public: 'shared',
    individual: 'individual', individu: 'individual', solo: 'individual',
    single: 'individual', personal: 'individual', private: 'individual',
    '1': 'individual', satu: 'individual'
};

/** Normalisasi jenis key. Mengembalikan null bila tidak dikenal. */
function normalizeKind(input) {
    if (input === undefined || input === null || String(input).trim() === '') return 'shared';
    return KIND_ALIASES[String(input).trim().toLowerCase()] || null;
}

const kindLabel = (k) => (k === 'individual' ? 'Individual (1 bot)' : 'Shared (banyak bot)');

/* ─────────────── Key pair ─────────────── */

function loadPrivateKey() {
    try {
        if (fs.existsSync(PRIV_FILE)) return fs.readFileSync(PRIV_FILE, 'utf8');
    } catch {}
    return null;
}

function loadPublicKey() {
    try {
        if (fs.existsSync(PUB_FILE)) return fs.readFileSync(PUB_FILE, 'utf8');
    } catch {}
    return null;
}

/** Buat keypair Ed25519. Tidak menimpa yang sudah ada. */
function ensureKeyPair() {
    if (loadPrivateKey()) return { created: false, publicKey: loadPublicKey() };
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' });
    fs.writeFileSync(PRIV_FILE, privPem, { mode: 0o600 });
    fs.writeFileSync(PUB_FILE, pubPem, { mode: 0o644 });
    return { created: true, publicKey: pubPem };
}

/* ─────────────── Durasi ─────────────── */

const DURATION_UNITS = {
    s: 1000,
    m: 60 * 1000,
    h: 3600 * 1000,
    d: DAY,
    w: 7 * DAY,
    mo: 30 * DAY,
    y: 365 * DAY,
    detik: 1000,
    menit: 60 * 1000,
    jam: 3600 * 1000,
    hari: DAY,
    minggu: 7 * DAY,
    bulan: 30 * DAY,
    tahun: 365 * DAY
};

/**
 * Parse durasi key. Bisa angka polos (hari), atau angka + satuan.
 *   30 / 30d / 30hari = 30 hari
 *   12h / 90m         = 12 jam / 90 menit
 *   1w / 1mo / 1y     = 1 minggu / 1 bulan / 1 tahun
 *   0 / lifetime      = selamanya
 * Kosong → fallbackDays.
 * @returns {{days:number, ms:number, label:string}|null}
 */
function parseDuration(input, fallbackDays = 30) {
    const raw = input === undefined || input === null ? '' : String(input).trim();
    if (!raw) {
        const d = Math.max(0, Number(fallbackDays) || 0);
        return { days: d, ms: d * DAY, label: d === 0 ? 'lifetime' : d + ' hari' };
    }
    const s = raw.toLowerCase();
    if (['0', '0d', 'lifetime', 'selamanya', 'forever', 'permanent', '∞'].includes(s)) {
        return { days: 0, ms: 0, label: 'lifetime' };
    }
    const m = s.match(/^(\d+(?:\.\d+)?)\s*([a-z]+)?$/);
    if (!m) return null;
    const n = Number(m[1]);
    const unit = (m[2] || 'd');
    const mult = DURATION_UNITS[unit];
    if (!mult) return null;
    const ms = Math.round(n * mult);
    const days = +(ms / DAY).toFixed(6);
    let label;
    if (ms === 0) label = 'lifetime';
    else if (ms < 3600 * 1000) label = Math.round(ms / 60000) + ' menit';
    else if (ms < DAY) label = +(ms / 3600000).toFixed(2) + ' jam';
    else if (days < 365) label = +days.toFixed(2) + ' hari';
    else label = +(days / 365).toFixed(2) + ' tahun';
    return { days, ms, label };
}

/* ─────────────── Issue / verify ─────────────── */

const b64url = (buf) => Buffer.from(buf).toString('base64url');

/**
 * Terbitkan key. `id` unik (dipakai untuk pencabutan via .delkey).
 * `duration` bisa angka hari atau string seperti '12h', '7d', '1y'.
 * `kind` = 'shared' (rame-rame) atau 'individual' (1 mesin).
 * `days` diterima untuk kompatibilitas dengan pemanggil lama.
 */
function issueKey({ customer, duration, days, tier = 'free', kind = 'shared', id = null } = {}) {
    const priv = loadPrivateKey();
    if (!priv) throw new Error('Private key belum ada. Jalankan: node scripts/license.js keypair');
    if (!customer) throw new Error('customer wajib diisi.');

    const dur = parseDuration(duration !== undefined ? duration : days);
    if (!dur) throw new Error('Durasi tidak valid. Pakai angka hari, atau satuan: 12h / 7d / 1w / 1mo / 1y / 0 (lifetime).');

    const k = normalizeKind(kind);
    if (!k) throw new Error('Jenis key tidak valid. Pilih: shared (rame-rame) atau individual (1 bot).');

    const payload = {
        c: String(customer).slice(0, 80),
        e: dur.ms === 0 ? 0 : Date.now() + dur.ms,
        t: String(tier).slice(0, 20),
        k,
        j: String(id || crypto.randomBytes(6).toString('hex')).slice(0, 24),
        v: 2
    };
    const payloadB64 = b64url(JSON.stringify(payload));
    const sig = crypto.sign(null, Buffer.from(payloadB64), priv);
    return { key: PREFIX + payloadB64 + '.' + b64url(sig), payload, duration: dur };
}

/** Verifikasi dengan public key. Dipakai juga untuk cek key buatan sendiri. */
function verifySignature(key, { publicKey = loadPublicKey(), now = Date.now() } = {}) {
    if (!publicKey) return { ok: false, reason: 'PUBLIC_KEY_MISSING', message: 'Public key tidak ditemukan.' };
    if (!key || typeof key !== 'string' || !key.startsWith(PREFIX)) {
        return { ok: false, reason: 'NO_KEY', message: 'License key tidak ada / format salah.' };
    }
    const body = key.slice(PREFIX.length);
    const dot = body.lastIndexOf('.');
    if (dot < 1) return { ok: false, reason: 'MALFORMED', message: 'Format license key rusak.' };
    const payloadB64 = body.slice(0, dot);
    const sigB64 = body.slice(dot + 1);
    let valid = false;
    try {
        valid = crypto.verify(null, Buffer.from(payloadB64), publicKey, Buffer.from(sigB64, 'base64url'));
    } catch {}
    if (!valid) return { ok: false, reason: 'BAD_SIGNATURE', message: 'Tanda tangan lisensi tidak valid.' };

    let payload;
    try { payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')); }
    catch { return { ok: false, reason: 'BAD_PAYLOAD', message: 'Isi lisensi tidak bisa dibaca.' }; }
    if (payload.e && Number(payload.e) < now) {
        return { ok: false, reason: 'EXPIRED', message: 'Lisensi sudah kedaluwarsa.', payload };
    }
    return { ok: true, reason: 'OK', message: 'Lisensi aktif.', payload };
}

module.exports = {
    PREFIX,
    PRIV_FILE,
    PUB_FILE,
    DAY,
    loadPrivateKey,
    loadPublicKey,
    ensureKeyPair,
    parseDuration,
    normalizeKind,
    kindLabel,
    issueKey,
    verifySignature
};
