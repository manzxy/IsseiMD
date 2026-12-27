/**
 * IDENTITAS — pengumpul JID / LID / nomor (PN) dari event pesan zapo-js.
 *
 * zapo-js tidak selalu memberi pasangan LID↔PN dengan nama field ala Baileys
 * (participantAlt / remoteJidAlt). Modul murni ini memindai SEMUA field berbau
 * identitas pada `m` dan `m.key`, lalu mengembalikan kandidat PN & LID, sehingga
 * pengirim tetap terbaca walau nama field-nya berubah antar-versi zapo.
 */
'use strict';

const strip = (j) => String(j || '').replace(/:\d+(?=@)/, '');
const isLid = (j) => /@lid$/.test(String(j || ''));
const isPn = (j) => /@s\.whatsapp\.net$/.test(String(j || ''));

// field yang pasti BUKAN identitas pengirim (penerima, bot sendiri, kutipan, dst.)
const SKIP_NAME = /(recipient|^to$|^me|^bot|group|quoted|stanza|newsletter|broadcast|call)/i;
const PHONEISH_NAME = /(pn|phone)/i;

/** Nilai apa pun → { kind:'pn'|'lid', id } atau null. Angka polos hanya diterima untuk field bernama pn/phone. */
function classify(name, val) {
    if (typeof val !== 'string' || !val) return null;
    const s = strip(val);
    if (isLid(s)) return { kind: 'lid', id: s };
    if (isPn(s)) return { kind: 'pn', id: s };
    if (PHONEISH_NAME.test(name) && /^\+?\d{8,16}$/.test(s)) return { kind: 'pn', id: `${s.replace(/\D/g, '')}@s.whatsapp.net` };
    return null;
}

/**
 * Kumpulkan kandidat identitas pengirim.
 * @returns {{pn:string[], lid:string[], jid:string, lidJid:string}}
 */
function collectIds(m, isGroup = false) {
    const out = { pn: [], lid: [] };
    const seen = new Set();
    const pools = [m?.key || {}, m || {}];
    for (const pool of pools) {
        for (const [name, val] of Object.entries(pool)) {
            if (SKIP_NAME.test(name)) continue;
            const c = classify(name, val);
            if (!c || seen.has(c.id)) continue;
            seen.add(c.id);
            out[c.kind].push(c.id);
        }
    }
    return { ...out, jid: out.pn[0] || '', lidJid: out.lid[0] || '' };
}

/**
 * Lengkapi key pesan: participantAlt / remoteJidAlt selalu terisi bila lawannya (PN atau LID) ada
 * di field mana pun. Mengembalikan key BARU (aman bila key asli beku).
 */
function normalizeKey(m, isGroup = String(m?.key?.remoteJid || '').endsWith('@g.us')) {
    const k = { ...(m?.key || {}) };
    const ids = collectIds(m, isGroup);
    const main = isGroup ? k.participant : k.remoteJid;
    const altName = isGroup ? 'participantAlt' : 'remoteJidAlt';
    if (!k[altName]) {
        const want = isLid(main) ? ids.jid : (isPn(strip(main)) ? ids.lidJid : (ids.jid || ids.lidJid));
        if (want && strip(want) !== strip(main)) k[altName] = want;
    }
    if (isGroup && !k.participant && (ids.lidJid || ids.jid)) k.participant = ids.lidJid || ids.jid;
    return k;
}

module.exports = { strip, isLid, isPn, classify, collectIds, normalizeKey };
