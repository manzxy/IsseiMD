/**
 * ANIME AUTO UPDATE
 *
 * Memeriksa daftar anime terbaru dari API anime (sumber yang sama dipakai
 * folder anime-stream-web), mendeteksi episode baru, lalu mengirimnya
 * otomatis ke channel WhatsApp.
 *
 * Konfigurasi disimpan di database: db.data.animeUpdate =
 *   { enabled, intervalMin, lastCheck, seeded, seen: { [animeId]: { ep, at, title } } }
 *
 * Channel diambil dari db.data.settings.channel (atur dengan .setch) atau
 * config.channel. Modul tidak menyentuh sock sampai setSock() dipanggil.
 */
const db = require('../data/database');
const config = require('../../config');
const anime = require('./anime');
const { logInfo, logWarn } = require('../core/logger');

const TICK_MS = 60 * 1000;          // cek tiap menit apakah sudah waktunya
const PER_PAGE = 30;                // jumlah item "latest" yang diperiksa
const MAX_SEEN = 1000;              // batas entri state tersimpan
const MAX_SEND = 5;                // maks. update per putaran (cegah spam)

let sock = null;
let timer = null;
let running = false;
const local = {};                  // fallback bila database belum dimuat (test)

function setSock(s) { sock = s; }

function root() { return db.data || local; }

function conf() {
    const r = root();
    if (!r.animeUpdate || typeof r.animeUpdate !== 'object') {
        r.animeUpdate = { enabled: false, intervalMin: 30, lastCheck: 0, seeded: false, seen: {} };
    }
    const c = r.animeUpdate;
    if (typeof c.enabled !== 'boolean') c.enabled = false;
    if (!Number.isFinite(c.intervalMin) || c.intervalMin < 5) c.intervalMin = 30;
    if (!Number.isFinite(c.lastCheck)) c.lastCheck = 0;
    if (!c.seen || typeof c.seen !== 'object') c.seen = {};
    return c;
}

const markDirty = () => { if (db.data) db.markDirty(); };

function webUrl() {
    return (process.env.ANIME_WEB_URL || 'https://anime.manzxy.biz.id').replace(/\/+$/, '');
}

function channelJid() {
    const saved = db.data?.settings?.channel;
    const ch = saved?.jid ? saved : (config.channel || {});
    const jid = String(ch.jid || '');
    return jid.endsWith('@newsletter') ? jid : '';
}

/* ────────────────────────── logika deteksi ────────────────────────── */

/** Perbarui catatan satu anime (episode tidak boleh turun karena data glitch). */
function touch(seen, item) {
    if (!item || !item.id) return;
    const ep = Number(item.currentEpisode) || 0;
    const at = Date.parse(item.updatedAt) || Date.now();
    const prev = seen[item.id];
    seen[item.id] = {
        ep: Math.max(ep, prev?.ep || 0),
        at: Math.max(at, prev?.at || 0),
        title: item.title || prev?.title || ''
    };
}

/** Bandingkan daftar terbaru dengan state → item yang naik episode / baru. */
function diff(items, seen) {
    const out = [];
    for (const it of items || []) {
        if (!it || !it.id) continue;
        const ep = Number(it.currentEpisode) || 0;
        const prev = seen[it.id]?.ep;
        if (prev === undefined) {
            if (ep >= 1) out.push({ ...it, prevEpisode: 0 });
        } else if (ep > prev) {
            out.push({ ...it, prevEpisode: prev });
        }
    }
    return out;
}

function trim(seen) {
    const keys = Object.keys(seen);
    if (keys.length <= MAX_SEEN) return;
    keys.sort((a, b) => (seen[a].at || 0) - (seen[b].at || 0));
    for (const k of keys.slice(0, keys.length - MAX_SEEN)) delete seen[k];
}

const fmtNum = (n) => {
    const v = Number(n) || 0;
    if (v >= 1e9) return `${(v / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
    return String(v);
};
const truncate = (s, n) => { const t = String(s || ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const clip = (s, n) => truncate(String(s || '').replace(/\s+/g, ' ').trim(), n);

/** Buang catatan penerjemah otomatis & rapikan spasi sinopsis. */
function cleanSynopsis(s) {
    return String(s || '')
        .replace(/\s*Catatan:\s*Sinopsis diterjemahkan secara otomatis oleh Google Translate\.?/gi, '')
        .replace(/([.!?])([A-Z])/g, '$1 $2')
        .replace(/\s+/g, ' ')
        .trim();
}

function fmtDate(value, withTime = false) {
    const d = value instanceof Date ? value : new Date(Number(value) || 0);
    if (Number.isNaN(d.getTime())) return '';
    try {
        return d.toLocaleString('id-ID', { timeZone: config.timezone, dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' } : {}) });
    } catch { return d.toISOString(); }
}

/** Susun pesan update selengkap mungkin dari item daftar + detail (bila ada). */
function formatCaption(u) {
    const d = u.detail || {};
    const title = d.title || u.title || u.id;
    const alt = (d.altTitles || []).find((t) => t && t !== title);
    const ep = Number(u.currentEpisode) || 0;
    const totalEp = Array.isArray(d.episodes) ? d.episodes.length : 0;
    const status = d.status || u.status;
    const type = d.type || u.type;
    const genres = (d.genres?.length ? d.genres : u.genres) || [];
    const rating = d.rating || u.rating;
    const views = d.views ?? u.views;
    const favorites = d.favorites ?? u.favorites;

    const lines = ['🎬 *ANIME UPDATE*', ''];
    lines.push(`📺 *${title}*`);
    if (alt) lines.push(`🔖 _${clip(alt, 70)}_`);
    lines.push(`📌 Episode *${ep}*${totalEp ? ` / ${totalEp}` : ''}${status ? ` · ${status}` : ''}${type ? ` · ${type}` : ''}`);
    if (genres.length) lines.push(`🏷️ ${genres.slice(0, 5).join(', ')}`);

    const stat = [];
    if (rating && rating !== '-') stat.push(`⭐ ${rating}`);
    if (views) stat.push(`👁️ ${fmtNum(views)}`);
    if (favorites) stat.push(`💗 ${fmtNum(favorites)}`);
    if (stat.length) lines.push(stat.join(' · '));

    const meta = [];
    if (d.studio && d.studio !== '-') meta.push(`🏢 ${d.studio}`);
    if (d.season && d.season !== '-') meta.push(`🗓️ ${d.season}`);
    if (d.duration && d.duration !== '-') meta.push(`⏱️ ${d.duration}`);
    if (d.origin && d.origin !== '-') meta.push(`🌍 ${d.origin}`);
    if (meta.length) lines.push(meta.join(' · '));

    if (Array.isArray(u.qualities) && u.qualities.length) lines.push(`🎞️ Kualitas: ${u.qualities.join(', ')}`);
    if (d.nextAiring?.at) lines.push(`⏭️ Berikutnya: Ep ${d.nextAiring.episode || '-'} · ${fmtDate(d.nextAiring.at, true)}`);
    if (u.uploadedAgo) lines.push(`🕒 Update: ${u.uploadedAgo}`);

    const synopsis = cleanSynopsis(d.synopsis);
    if (synopsis) lines.push('', `📝 ${clip(synopsis, 280)}`);
    lines.push('', `🔗 ${webUrl()}/#/detail/${u.id}`);
    return truncate(lines.join('\n'), 950);
}

/* ────────────────────────── kirim & cek ────────────────────────── */

/** Tebak mimetype gambar dari magic bytes. */
function sniffImage(buf) {
    if (!buf || buf.length < 4) return '';
    if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
    if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
    if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    if (buf.toString('ascii', 0, 3) === 'GIF') return 'image/gif';
    return '';
}

/** Ambil gambar sebagai { buffer, mimetype } (lebih andal dari URL: server WA tak perlu mengaksesnya). */
async function fetchImage(url) {
    if (!url) return null;
    try {
        const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
        if (!res.ok) return null;
        const header = (res.headers.get('content-type') || '').split(';')[0].trim();
        const buf = Buffer.from(await res.arrayBuffer());
        if (!buf.length || buf.length > 8 * 1024 * 1024) return null;
        const mimetype = (header.startsWith('image/') ? header : '') || sniffImage(buf);
        if (!mimetype) return null;
        return { buffer: buf, mimetype };
    } catch { return null; }
}

async function sendUpdate(item) {
    const jid = channelJid();
    if (!jid || !sock?.user) return false;
    // Lengkapi dengan detail (sinopsis, studio, total episode, jadwal berikutnya).
    let detail = null;
    try { detail = await anime.detail(item.id); } catch { /* pakai data daftar saja */ }
    const u = { ...item, detail };
    const caption = formatCaption(u);
    // Unduh poster dulu lalu kirim sebagai Buffer agar thumbnail benar-benar tampil.
    const thumb = await fetchImage(u.detail?.poster || u.poster);
    try {
        if (thumb) await sock.sendMessage(jid, { image: thumb.buffer, mimetype: thumb.mimetype, caption });
        else await sock.sendMessage(jid, { text: caption });
        return true;
    } catch (err) {
        logWarn('ANIMEUPD', `Gagal kirim ${u.id}: ${err.message}`);
        try { await sock.sendMessage(jid, { text: caption }); return true; } catch { return false; }
    }
}

/**
 * Periksa sekali. Putaran pertama hanya menyimpan baseline (tidak mengirim).
 * @returns {Promise<object>} ringkasan hasil
 */
async function check({ force = false } = {}) {
    if (running) return { skipped: 'masih berjalan' };
    const c = conf();
    running = true;
    try {
        const res = await anime.list('latest', { perPage: PER_PAGE });
        const items = res.items || [];

        if (!c.seeded) {
            for (const it of items) touch(c.seen, it);
            c.seeded = true;
            markDirty();
            return { seeded: true, checked: items.length, found: 0, sent: 0 };
        }

        const updates = diff(items, c.seen);
        for (const it of items) touch(c.seen, it);

        let sent = 0;
        const sentTitles = [];
        const max = force ? MAX_SEND * 2 : MAX_SEND;
        for (const u of updates.slice(0, max)) {
            if (await sendUpdate(u)) { sent++; sentTitles.push(u.title || u.id); }
        }

        trim(c.seen);
        markDirty();
        if (sent) logInfo('ANIMEUPD', `Mengirim ${sent} update anime ke channel.`);
        return { checked: items.length, found: updates.length, sent, sentTitles };
    } finally {
        c.lastCheck = Date.now();
        running = false;
    }
}

async function maybeUpdate() {
    const c = conf();
    if (!c.enabled || !sock?.user) return;
    if (Date.now() - c.lastCheck < c.intervalMin * 60 * 1000) return;
    await check();
}

/** Kirim satu contoh update terbaru ke channel (untuk uji konfigurasi). */
async function sendTest() {
    const res = await anime.list('latest', { perPage: 1 });
    const item = res.items?.[0];
    if (!item) throw new Error('Tidak ada anime terbaru dari API.');
    if (!channelJid()) throw new Error('Channel belum diatur. Gunakan .setch <link saluran>.');
    const ok = await sendUpdate(item);
    if (!ok) throw new Error('Gagal mengirim ke channel (pastikan bot admin saluran dan sudah terhubung).');
    return item;
}

/* ────────────────────────── kontrol ────────────────────────── */

function status() {
    const c = conf();
    return {
        enabled: c.enabled,
        intervalMin: c.intervalMin,
        seeded: Boolean(c.seeded),
        lastCheck: c.lastCheck,
        tracked: Object.keys(c.seen).length,
        channel: channelJid()
    };
}

function setEnabled(on) { const c = conf(); c.enabled = Boolean(on); markDirty(); return status(); }
function setIntervalMin(n) {
    const c = conf();
    const v = Math.floor(Number(n));
    if (!Number.isFinite(v) || v < 5 || v > 1440) throw new Error('Interval harus 5–1440 menit.');
    c.intervalMin = v;
    markDirty();
    return status();
}
function resetSeen() { const c = conf(); c.seen = {}; c.seeded = false; markDirty(); return status(); }

function start() {
    if (timer) return;
    timer = setInterval(() => { maybeUpdate().catch((err) => logWarn('ANIMEUPD', err.message)); }, TICK_MS);
    if (timer.unref) timer.unref();
    logInfo('ANIMEUPD', 'Penjadwal update anime aktif.');
}

function stop() { if (timer) { clearInterval(timer); timer = null; } }

module.exports = {
    setSock, start, stop,
    status, setEnabled, setIntervalMin, resetSeen,
    check, maybeUpdate, sendTest, sendUpdate,
    // helper murni (dipakai test)
    diff, touch, formatCaption, channelJid
};
