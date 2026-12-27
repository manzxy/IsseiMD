const NodeCache = require('node-cache');
const config = require('../../config');
const { logWarn, logError, logDebug } = require('./logger');
const { collectIds } = require('../wa/identity');

/**
 * LID → JID.
 * WhatsApp versi baru memakai LID (xxxx@lid) sebagai ID anggota/pengirim, sedangkan bot, database,
 * mention, dan pengecekan owner/admin memakai JID nomor (62xxx@s.whatsapp.net). Modul inti ini
 * mengubah LID menjadi JID dengan cara: (1) pasangan yang pernah terlihat (cache), (2) mapping bawaan
 * zapo-js (sock.signalRepository.lidMapping → contact store), (3) daftar peserta grup (phoneJid/phoneNumber).
 * Jika tetap tidak ketemu, LID dikembalikan apa adanya.
 */
const lidToJid = new Map();          // 'xxx@lid' -> '62xxx@s.whatsapp.net'
const pnToLid = new Map();           // '62xxx@s.whatsapp.net' -> 'xxx@lid' (arah sebaliknya)
const failedAt = new Map();          // LID yang gagal dipetakan -> waktu (hindari tanya berulang)
const RETRY_MS = 5 * 60 * 1000;
const MAX = 20000;

const strip = (j) => String(j || '').replace(/:\d+(?=@)/, '');
const isLid = (j) => /@lid$/.test(String(j || ''));
const isJid = (j) => /@s\.whatsapp\.net$/.test(String(j || ''));

function learn(a, b) {
    const x = strip(a), y = strip(b);
    const lid = isLid(x) ? x : isLid(y) ? y : '';
    const jid = isJid(x) ? x : isJid(y) ? y : '';
    if (!lid || !jid) return;
    if (lidToJid.size > MAX) lidToJid.delete(lidToJid.keys().next().value);
    lidToJid.set(lid, jid);
    if (pnToLid.size > MAX) pnToLid.delete(pnToLid.keys().next().value);
    pnToLid.set(jid, lid);
    failedAt.delete(lid);
}

/** PN → LID bila pernah terlihat (dipakai cek owner saat PN pengirim belum terbaca). */
const lidOf = (pn) => pnToLid.get(strip(pn)) || '';

/** Pelajari pasangan LID↔JID dari key pesan (participantAlt, remoteJidAlt, senderPn, ... atau field zapo apa pun). */
function learnFromKey(k = {}, m = null) {
    learn(k.participant, k.participantAlt); learn(k.participant, k.participantPn);
    learn(k.remoteJid, k.remoteJidAlt); learn(k.remoteJid, k.senderPn);
    learn(k.recipientJid, k.recipientAlt);
    learn(k.senderLidJid, k.callerPnJid);
    // Pindai semua field identitas (nama field zapo bisa berbeda antar-versi): satu pesan = satu pengirim.
    if (m) {
        const g = String(k.remoteJid || '').endsWith('@g.us');
        const ids = collectIds(m, g);
        if (ids.jid && ids.lidJid) learn(ids.lidJid, ids.jid);
    }
}

/** Pelajari dari daftar peserta grup — bentuk Baileys {id, lid, phoneNumber, jid} maupun zapo {jid, lidJid, phoneJid}. */
function learnFromParticipants(list) {
    for (const p of list || []) {
        if (!p || typeof p === 'string') continue;
        const pn = p.phoneNumber || p.phoneJid;
        const lid = p.lid || p.lidJid;
        learn(lid, pn); learn(p.id, pn); learn(p.id, p.jid); learn(lid, p.jid); learn(p.id, lid); learn(p.jid, lid);
    }
}

/** JID satu peserta grup (string atau objek). Selalu mengutamakan nomor telepon. */
function participantJid(p) {
    if (!p) return '';
    if (typeof p === 'string') return isLid(p) ? (lidToJid.get(strip(p)) || strip(p)) : strip(p);
    const pn = p.phoneNumber || p.phoneJid;
    if (pn) return strip(pn);
    if (isJid(p.jid)) return strip(p.jid);
    if (isJid(p.id)) return strip(p.id);
    return lidToJid.get(strip(p.lid || p.lidJid || p.id)) || strip(p.jid || p.id || p.lidJid);
}

/**
 * Ubah ID apa pun menjadi JID nomor bila bisa.
 * @param {object} sock
 * @param {string} id
 * @param {{groupJid?:string, getMetadata?:(g:string)=>Promise<object>}} opts  getMetadata dipakai untuk membaca peserta grup
 */
async function resolveJid(sock, id, { groupJid = '', getMetadata } = {}) {
    const x = strip(id);
    if (!x || !isLid(x)) return x;
    const hit = lidToJid.get(x);
    if (hit) return hit;
    if (Date.now() - (failedAt.get(x) || 0) < RETRY_MS) return x;

    try {
        const m = await sock?.signalRepository?.lidMapping?.getPNForLID?.(x);
        if (m) {
            const jid = String(m).includes('@') ? strip(m) : `${String(m).replace(/\D/g, '')}@s.whatsapp.net`;
            if (isJid(jid)) { learn(x, jid); if (lidToJid.has(x)) return lidToJid.get(x); }   // balasan berupa LID lagi = belum terpetakan
        }
    } catch { /* tidak ada mapping bawaan */ }

    if (groupJid) {
        try {
            const meta = getMetadata ? await getMetadata(groupJid) : await sock.groupMetadata(groupJid);
            learnFromParticipants(meta?.participants);
            if (lidToJid.has(x)) return lidToJid.get(x);
        } catch { /* grup tidak terbaca */ }
    }
    failedAt.set(x, Date.now());
    if (failedAt.size > MAX) failedAt.delete(failedAt.keys().next().value);
    return x;
}

const _reset = () => { lidToJid.clear(); pnToLid.clear(); failedAt.clear(); };         // untuk pengujian


/* ═════════ CACHE & ANTREAN (mantan lib/cache.js) ═════════ */

/**
 * CACHE & ANTREAN
 *  - groupCache      : metadata grup (hemat panggilan ke WhatsApp)
 *  - msgDedupeCache  : mencegah satu pesan diproses dua kali
 *  - commandQueue    : antrean command (concurrency & ukuran maks dari config)
 * Tidak ada batas RAM: cache otomatis kedaluwarsa (TTL) dan jumlah kuncinya dibatasi.
 */

class TtlCache {
    constructor({ stdTTL = 60, maxKeys = 10000 } = {}) {
        this.stdTTL = Math.max(1, Number(stdTTL) || 60);
        this.maxKeys = Math.max(1, Number(maxKeys) || 10000);
        this.data = new Map();
    }
    _purge(now = Date.now()) {
        for (const [key, item] of this.data) {
            if (item.expires <= now) this.data.delete(key);
            else break;
        }
    }
    _live(key, now = Date.now()) {
        const k = String(key);
        const item = this.data.get(k);
        if (!item) return null;
        if (item.expires <= now) { this.data.delete(k); return null; }
        return item;
    }
    get(key) {
        const item = this._live(key);
        return item ? item.value : undefined;
    }
    has(key) {
        return this._live(key) !== null;
    }
    set(key, value, ttl) {
        const k = String(key);
        const seconds = ttl == null ? this.stdTTL : Math.max(1, Number(ttl) || this.stdTTL);
        const now = Date.now();
        if (this.data.has(k)) this.data.delete(k);
        this._purge(now);
        while (this.data.size >= this.maxKeys) this.data.delete(this.data.keys().next().value);
        this.data.set(k, { value, expires: now + seconds * 1000 });
        return true;
    }
    del(key) {
        return this.data.delete(String(key)) ? 1 : 0;
    }
    flushAll() {
        this.data.clear();
    }
}

const groupCache = new NodeCache({ stdTTL: config.groupCacheTTL || 300, checkperiod: 120, maxKeys: 500, useClones: false });
const msgDedupeCache = new TtlCache({ stdTTL: 60, maxKeys: Math.max(2000, Number(config.msgDedupeMaxKeys) || 20000) });

async function getCachedGroupMetadata(sock, jid) {
    if (!jid || !jid.endsWith('@g.us')) return null;
    let metadata = groupCache.get(jid);
    if (!metadata) {
        try {
            metadata = await sock.groupMetadata(jid);
            if (metadata) { groupCache.set(jid, metadata); learnFromParticipants(metadata.participants); }
        } catch (err) { logDebug('GROUP', `groupMetadata ${jid}: ${err.message}`); return null; }
    }
    return metadata;
}

function bindGroupCacheListeners(sock) {
    sock.ev.on('groups.update', (updates) => { for (const u of updates) if (u.id) groupCache.del(u.id); });
    sock.ev.on('group-participants.update', (u) => { if (u.id) groupCache.del(u.id); });
}

class TaskQueue {
    constructor(concurrency = 3, maxSize = 30) {
        this.concurrency = concurrency;
        this.maxSize = maxSize;
        this.running = 0;
        this.queue = [];
    }
    get size() { return this.queue.length + this.running; }
    push(fn) {
        if (this.queue.length >= this.maxSize) { logWarn('QUEUE', `Antrean penuh (${this.maxSize}), command dibuang`); return false; }
        this.queue.push(fn);
        this.next();
        return true;
    }
    next() {
        while (this.running < this.concurrency && this.queue.length > 0) {
            const fn = this.queue.shift();
            this.running++;
            Promise.resolve().then(fn)
                .catch((err) => logError('QUEUE', err))
                .finally(() => { this.running--; this.next(); });
        }
    }
}

const commandQueue = new TaskQueue(config.queueConcurrency, config.queueMaxSize);

module.exports = {
    // LID → JID
    lidToJid, pnToLid, lidOf, failedAt, strip, isLid, isJid, learn, learnFromKey, learnFromParticipants,
    participantJid, resolveJid, _reset,
    // cache & antrean
    groupCache, msgDedupeCache, getCachedGroupMetadata, bindGroupCacheListeners, commandQueue,
};
