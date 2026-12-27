/**
 * Tes offline identitas LID ↔ PN (tanpa koneksi WhatsApp):  node scripts/test-identity.js
 * Memakai modul murni + stub ringan untuk dependensi berat, jadi bisa jalan sebelum npm install selesai.
 */
'use strict';
const Module = require('node:module');
const orig = Module._load;
Module._load = function (req, ...rest) {
    try { return orig.call(this, req, ...rest); }
    catch (e) {
        if (e.code !== 'MODULE_NOT_FOUND') throw e;
        if (req === 'node-cache') return class { constructor() { this.m = new Map(); } get(k) { return this.m.get(k); } set(k, v) { this.m.set(k, v); return true; } del(k) { this.m.delete(k); } has(k) { return this.m.has(k); } };
        if (req === 'zapo-js') return { toUserJid: (s) => (String(s).includes('@') ? s : `${s}@s.whatsapp.net`), proto: {}, WaClient: class {}, getContentType() {}, unwrapMessage: (x) => x, getContextInfo() {}, resolveMessageTarget() {}, WA_DISCONNECT_REASONS: {}, delay() {}, downloadMediaMessage() {} };
        if (/^\.\/(mediaDownload|zapoButtonNode)$/.test(req)) return { downloadContentFromMessage() {}, downloadMessageBuffer() {}, patchButtonRouting() {} };
        // dependensi eksternal lain yang belum ter-install (chalk, pino, ...) → stub berantai tanpa efek
        if (req === 'chalk') {
            const c = new Proxy((x) => String(x ?? ''), { get: (_, k) => (k === 'default' ? c : c) , apply: (t, _, a) => (typeof a[0] === 'string' && a[0].startsWith('#') ? c : t(a[0])) });
            return c;
        }
        if (!req.startsWith('.') && !req.startsWith('node:')) {
            const stub = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'default' ? stub : stub), apply: (_, __, a) => (typeof a[0] === 'string' ? a[0] : stub) });
            return stub;
        }
        throw e;
    }
};

const assert = require('node:assert/strict');
const { collectIds, normalizeKey } = require('../src/lib/wa/identity');
const jid = require('../src/lib/core/jid');
const { smsg } = require('../src/lib/wa/serialize');
const { resolveIdentity, participantMatches } = require('../src/handler/access');

let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('  ✓', name); };

(async () => {
    const LID = '169969455263976@lid', PN = '6281234567890@s.whatsapp.net', G = '120363000000000000@g.us';

    await t('collectIds: field Baileys (participantAlt)', () => {
        const r = collectIds({ key: { remoteJid: G, participant: LID, participantAlt: PN } }, true);
        assert.equal(r.jid, PN); assert.equal(r.lidJid, LID);
    });
    await t('collectIds: nama field zapo bebas (senderPnJid / senderLidJid / angka polos)', () => {
        assert.equal(collectIds({ key: { remoteJid: G, participant: LID }, senderPnJid: PN }, true).jid, PN);
        assert.equal(collectIds({ key: { remoteJid: LID }, senderPn: '6281234567890' }, false).jid, PN);
    });
    await t('collectIds: mengabaikan field penerima/bot', () => {
        const r = collectIds({ key: { remoteJid: LID }, recipientPn: '6289999999999@s.whatsapp.net', meJid: '6280000000000@s.whatsapp.net' }, false);
        assert.equal(r.jid, '');
    });
    await t('normalizeKey: isi participantAlt dari field mana pun, tanpa mengubah key asli', () => {
        const key = Object.freeze({ remoteJid: G, participant: `${LID.split('@')[0]}:7@lid`, fromMe: false, id: 'A1' });
        const k = normalizeKey({ key, senderPnJid: PN });
        assert.equal(k.participantAlt, PN); assert.equal(key.participantAlt, undefined);
    });
    await t('normalizeKey: chat pribadi LID → remoteJidAlt', () => {
        assert.equal(normalizeKey({ key: { remoteJid: LID, id: 'B' }, senderPn: PN }).remoteJidAlt, PN);
    });

    await t('resolveIdentity: grup, LID + alt → m.sender nomor asli', async () => {
        jid._reset();
        const m = { key: { remoteJid: G, participant: LID, participantAlt: PN, fromMe: false, id: 'x' } };
        const id = await resolveIdentity({ user: {} }, m, true, '6280000000000@s.whatsapp.net');
        assert.equal(id.jid, PN); assert.equal(id.lid, LID); assert.equal(id.number, '6281234567890'); assert.equal(id.resolved, true);
    });
    await t('resolveIdentity: LID tanpa alt → dipetakan lewat peserta grup (phoneJid zapo)', async () => {
        jid._reset();
        const sock = { groupMetadata: async () => ({ participants: [{ jid: LID, lidJid: LID, phoneJid: PN, role: 'member' }] }), user: {} };
        const id = await resolveIdentity(sock, { key: { remoteJid: G, participant: LID, id: 'y' } }, true, 'bot@s.whatsapp.net');
        assert.equal(id.jid, PN); assert.equal(id.resolved, true);
    });
    await t('resolveIdentity: tidak terpetakan → resolved=false (jangan anggap digit LID sebagai nomor)', async () => {
        jid._reset();
        const id = await resolveIdentity({ user: {} }, { key: { remoteJid: LID, id: 'z' } }, false, 'bot@s.whatsapp.net');
        assert.equal(id.resolved, false); assert.equal(id.lid, LID);
    });
    await t('lidOf: pasangan yang pernah terlihat bisa dicari dari nomor owner', async () => {
        jid._reset();
        jid.learn(LID, PN);
        assert.equal(jid.lidOf(PN), LID);
    });
    await t('participantMatches: bentuk zapo & Baileys', () => {
        const idn = { jid: PN, number: '6281234567890', lid: LID };
        assert.ok(participantMatches({ lid: LID }, idn));
        assert.ok(participantMatches({ id: LID, phoneNumber: PN }, idn));
        assert.ok(participantMatches({ jid: PN }, idn));
        assert.ok(!participantMatches({ id: '6289@lid' }, idn));
    });

    await t('smsg: m.chat / m.sender / m.senderLid / m.quoted / m.mentionedJid', async () => {
        jid._reset();
        const sent = [];
        const sock = { user: { lid: '99@lid' }, reply: async (...a) => sent.push(a), sendMessage: async (...a) => sent.push(a) };
        const m = { key: { remoteJid: G, participant: LID, id: 'M1', fromMe: false }, pushName: 'Manz' };
        const quoted = { id: 'Q1', sender: PN, senderLid: LID, text: 'halo', mtype: 'conversation', kind: 'text', message: { conversation: 'halo' } };
        const identity = { jid: PN, lid: LID, number: '6281234567890', resolved: true };
        await smsg(sock, m, { from: G, isGroup: true, botJid: '6280000000000@s.whatsapp.net', identity, body: '.spr', mtype: 'conversation', kind: 'text', unwrapped: { conversation: '.spr' }, quoted, mentions: [LID], toJid: async (x) => (x === LID ? PN : x) });
        assert.equal(m.chat, G); assert.equal(m.sender, PN); assert.equal(m.senderLid, LID); assert.equal(m.senderNumber, '6281234567890');
        assert.equal(m.isGroup, true); assert.equal(m.text, '.spr'); assert.deepEqual(m.mentionedJid, [PN]); assert.deepEqual(m.mentionedLid, [LID]);
        assert.equal(m.quoted.chat, G); assert.equal(m.quoted.senderLid, LID); assert.equal(m.quoted.key.id, 'Q1'); assert.ok(m.quoted.message);
        await m.reply('ok'); assert.equal(sent.length, 1);
    });
    await t('smsg: chat pribadi LID → chatPn terisi saat sender terpetakan', async () => {
        const m = { key: { remoteJid: LID, id: 'M2', fromMe: false } };
        await smsg({ user: {} }, m, { from: LID, isGroup: false, botJid: 'b@s.whatsapp.net', identity: { jid: PN, lid: LID, number: '6281234567890', resolved: true }, body: 'x', mtype: 'conversation', kind: 'text', unwrapped: {}, quoted: null, mentions: [], toJid: async (x) => x });
        assert.equal(m.chat, LID); assert.equal(m.chatPn, PN); assert.equal(m.chatLid, LID); assert.equal(m.isPrivate, true);
    });

    /* ───────────── TOMBOL: klik → command, fallback teks ───────────── */
    // findPlugin dipalsukan SEBELUM parser di-require (parser mengambilnya lewat destructuring).
    const pl = require('../src/lib/bot/pluginLoader');
    pl.findPlugin = (w) => (['menu', 'ping', 'spr'].includes(w) ? { commands: [w] } : null);
    const parser = require('../src/handler/parser');
    const { composeButtonFallback, button } = require('../src/lib/wa/rich');

    await t('klik quick_reply (nativeFlowResponse) → body = id tombol', () => {
        const r = parser.describeMessage({ interactiveResponseMessage: { nativeFlowResponseMessage: { name: 'quick_reply', paramsJson: JSON.stringify({ display_text: 'Menu', id: '.menu' }) } } });
        assert.equal(r.kind, 'buttonreply'); assert.equal(r.body, '.menu');
    });
    await t('klik single_select (list native) → body = id baris', () => {
        const r = parser.describeMessage({ interactiveResponseMessage: { nativeFlowResponseMessage: { name: 'single_select', paramsJson: JSON.stringify({ title: 'Ping', id: '.ping' }) } } });
        assert.equal(r.body, '.ping');
    });
    await t('klik list lama (listResponseMessage) & buttonsResponse → id terbaca', () => {
        assert.equal(parser.describeMessage({ listResponseMessage: { title: 'Menu', singleSelectReply: { selectedRowId: '.menu' } } }).body, '.menu');
        assert.equal(parser.describeMessage({ buttonsResponseMessage: { selectedButtonId: '{"id":".ping"}', selectedDisplayText: 'Ping' } }).body, '.ping');
    });
    await t('normalizeButtonBody: prefix grup berbeda / id tanpa prefix tetap jadi command', () => {
        assert.equal(parser.normalizeButtonBody('.menu', '!'), '!menu');
        assert.equal(parser.normalizeButtonBody('!ping', ''), '.ping');
        assert.equal(parser.normalizeButtonBody('menu', ''), '.menu');
        assert.equal(parser.normalizeButtonBody('bukan-command', ''), 'bukan-command');
    });
    await t('klik tombol dgn prefix grup custom → parseCommandAndPrefix menemukan command', () => {
        const p = parser.parseCommandAndPrefix(parser.normalizeButtonBody('.menu', '!'), '!');
        assert.equal(p.command, 'menu'); assert.equal(p.usedPrefix, '!');
    });
    await t('composeButtonFallback: judul → isi → pilihan → petunjuk → footer', () => {
        const txt = composeButtonFallback({ title: 'MENU', body: 'Pilih fitur', footer: 'Bot' }, [button.quick('Ping', '.ping'), button.url('Web', 'https://x.id')]);
        const order = ['*MENU*', 'Pilih fitur', '*Pilih salah satu:*', '.ping', 'https://x.id', 'Tombol tidak tampil', '_Bot_'].map((x) => txt.indexOf(x));
        assert.ok(order.every((i) => i >= 0), txt); assert.deepEqual([...order].sort((a, b) => a - b), order);
    });

    console.log(`\n${pass} tes lulus`);
})().catch((e) => { console.error('\n✗ GAGAL:', e.message); console.error(e.stack.split('\n').slice(1, 4).join('\n')); process.exit(1); });
