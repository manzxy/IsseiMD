/**
 * Penyimpan pesan kecil (in-memory, dibatasi) — dipakai untuk polling & RVO.
 * Baileys butuh pesan pembuat polling (getMessage) agar suara (vote) bisa didekripsi,
 * jadi setiap polling yang masuk / dikirim bot dicatat di sini.
 *
 * Media view-once juga dicatat (termasuk ke disk) supaya saat pengguna membalas
 * view-once yang sudah di-redact WhatsApp, kunci media aslinya masih tersedia —
 * bahkan setelah bot restart.
 */
const fs = require('node:fs');
const path = require('node:path');

const MAX = 2000;
const store = new Map();     // id pesan -> WebMessageInfo
const botPolls = new Set();  // id polling yang dibuat bot sendiri
const unavailable = new Map(); // id -> { kind, at } (placeholder tanpa media)

const VIEW_ONCE_MAX = 300;
const VIEW_ONCE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const CACHE_DIR = path.join(process.cwd(), 'database');
const CACHE_FILE = path.join(CACHE_DIR, 'rvo-cache.json');
const viewOnce = new Map();  // id -> { message, chat, sender, at }
let saveTimer = null;

function remember(m) {
    const id = m?.key?.id;
    if (!id || !m.message) return;
    store.delete(id);
    store.set(id, m);
    while (store.size > MAX) store.delete(store.keys().next().value);
}

const get = (id) => getViewOnce(id) || store.get(id);

/** Untuk opsi `getMessage` pada makeWASocket. */
const getMessage = async (key) => store.get(key?.id)?.message || undefined;

/* ───────────────────────── VIEW-ONCE CACHE (disk) ───────────────────────── */

/** Kembalikan Buffer dari bentuk JSON `{type:'Buffer',data:[...]}`. */
function reviveBytes(value) {
    if (Array.isArray(value)) return value.map(reviveBytes);
    if (value && typeof value === 'object') {
        if (value.type === 'Buffer' && Array.isArray(value.data)) return Buffer.from(value.data);
        const out = {};
        for (const [k, v] of Object.entries(value)) out[k] = reviveBytes(v);
        return out;
    }
    return value;
}

function loadViewOnce() {
    try {
        const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
        for (const [id, entry] of Object.entries(raw || {})) {
            if (!entry?.message) continue;
            viewOnce.set(id, { ...entry, message: reviveBytes(entry.message) });
        }
    } catch { /* cache belum ada / rusak — abaikan */ }
}

function persistViewOnceSoon() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
        saveTimer = null;
        try {
            fs.mkdirSync(CACHE_DIR, { recursive: true });
            const out = {};
            for (const [id, entry] of viewOnce) out[id] = entry;
            fs.writeFileSync(CACHE_FILE, JSON.stringify(out));
        } catch { /* disk penuh / izin — jangan ganggu pesan */ }
    }, 2000);
    if (saveTimer.unref) saveTimer.unref();
}

function pruneViewOnce() {
    const now = Date.now();
    for (const [id, entry] of viewOnce) {
        if (now - (entry.at || 0) > VIEW_ONCE_MAX_AGE_MS) viewOnce.delete(id);
    }
    while (viewOnce.size > VIEW_ONCE_MAX) viewOnce.delete(viewOnce.keys().next().value);
}

/** Catat media view-once + simpan kunci medianya ke disk. */
function rememberViewOnce(m) {
    const id = m?.key?.id;
    if (!id || !m.message) return remember(m);
    remember(m);
    viewOnce.delete(id);
    viewOnce.set(id, {
        message: m.message,
        chat: m.key?.remoteJid || '',
        sender: m.key?.participant || m.key?.remoteJid || '',
        at: Date.now()
    });
    pruneViewOnce();
    persistViewOnceSoon();
}

const toWAMessage = (id, entry) => (entry ? { key: { id, remoteJid: entry.chat }, message: entry.message } : null);

function getViewOnce(id) {
    if (!id) return null;
    pruneViewOnce();
    return toWAMessage(id, viewOnce.get(id));
}

/** Tandai polling buatan bot (hanya polling ini yang suaranya boleh dijalankan sebagai perintah). */
function markBotPoll(id) {
    if (!id) return;
    botPolls.add(id);
    while (botPolls.size > MAX) botPolls.delete(botPolls.values().next().value);
}
const isBotPoll = (id) => botPolls.has(id);

/* ───────────────────────── PLACEHOLDER TANPA MEDIA ───────────────────────── */

/** WhatsApp kadang mengirim `<unavailable type="view_once">` — tidak ada media. */
function markUnavailable(id, kind = '') {
    if (!id) return;
    unavailable.delete(id);
    unavailable.set(id, { kind, at: Date.now() });
    while (unavailable.size > 500) unavailable.delete(unavailable.keys().next().value);
}

const isUnavailable = (id) => Boolean(id && unavailable.has(id));

/**
 * Tunggu sampai media view-once hasil resend dari primary masuk cache.
 * Dipakai `.rvo` / `.tourl` saat pesan masih berupa placeholder.
 *
 * Placeholder yang sudah masuk cache TIDAK boleh dianggap hasil: entri
 * dianggap baru hanya bila `at` berubah (rememberViewOnce selalu memperbarui
 * `at`), sehingga penungguan benar-benar menunggu kiriman ulang WhatsApp.
 */
function waitForViewOnce(id, timeoutMs = 15000, intervalMs = 750) {
    return new Promise((resolve) => {
        if (!id) return resolve(null);
        const initialAt = viewOnce.get(id)?.at || 0;
        const started = Date.now();
        const tick = () => {
            const entry = viewOnce.get(id);
            if (entry && entry.at !== initialAt) return resolve(toWAMessage(id, entry));
            if (Date.now() - started >= timeoutMs) return resolve(null);
            setTimeout(tick, intervalMs);
        };
        tick();
    });
}

/** Info ringkas untuk diagnosa RVO. */
const stats = () => ({ messages: store.size, viewOnce: viewOnce.size, unavailable: unavailable.size });

loadViewOnce();

module.exports = { remember, rememberViewOnce, get, getViewOnce, waitForViewOnce, getMessage, markBotPoll, isBotPoll, markUnavailable, isUnavailable, stats };
