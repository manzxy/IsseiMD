/**
 * SERIALIZE — menambahkan properti praktis ke objek pesan `m` (gaya smsg), dengan identitas
 * yang SUDAH dipetakan LID ↔ nomor (PN):
 *
 *   m.chat          jid chat apa adanya (aman dipakai untuk kirim/balas)      → '1203..@g.us' / '628xx@s.whatsapp.net' / 'xxx@lid'
 *   m.chatPn        jid chat dalam bentuk nomor (chat pribadi; kosong bila belum terpetakan)
 *   m.chatLid       jid chat dalam bentuk LID (chat pribadi; kosong bila tidak diketahui)
 *   m.sender        JID NOMOR pengirim (628xx@s.whatsapp.net). Jika belum terpetakan → LID (cek m.senderResolved)
 *   m.senderLid     LID pengirim ('' bila tidak diketahui)
 *   m.senderNumber  digit nomor pengirim ('' bila belum terpetakan)
 *   m.senderResolved true bila m.sender sudah berupa nomor asli
 *   m.isGroup / m.isPrivate / m.fromMe / m.id / m.pushName / m.mtype / m.kind
 *   m.text / m.body teks pesan • m.msg isi submessage • m.botJid / m.botLid
 *   m.timestamp detik epoch • m.expiration TTL pesan sementara (detik, 0 bila bukan)
 *   m.chatAlt / m.senderAlt  bentuk alamat alternatif (PN ↔ LID) dari key zapo-js
 *   m.senderDevice / m.senderUsername / m.recipient  metadata key zapo-js
 *   m.mentionedJid  daftar @mention dalam bentuk JID NOMOR (LID dipetakan; sisanya tetap LID) • m.mentionedLid versi mentah
 *   m.quoted        pesan yang dibalas: { id, key, chat, sender, senderLid, senderNumber, fromMe, text, mtype, kind, message, ... }
 *   m.reply(teks, opts) • m.react(emoji)
 */
'use strict';

const { jidNormalizedUser } = require('./waCompat');
const { isLid } = require('../core/jid');
const { numberOf } = require('../core/utils');

const hidden = (obj, name, value) => Object.defineProperty(obj, name, { value, enumerable: false, configurable: true, writable: true });

/** Lengkapi objek quoted (hasil extractQuotedInfo) dengan chat/sender/senderLid/key. */
function enrichQuoted(q, { from, botJid, botNumber }) {
    if (!q) return null;
    const senderLid = q.senderLid || (isLid(q.sender) ? q.sender : '');
    const sender = q.sender || '';
    const senderNumber = isLid(sender) ? '' : numberOf(sender);
    const fromMe = Boolean(senderNumber && senderNumber === botNumber);
    q.chat = from;
    q.sender = sender;
    q.senderLid = senderLid;
    q.senderNumber = senderNumber;
    q.fromMe = fromMe;
    q.isBot = fromMe;
    q.key = { remoteJid: from, fromMe, id: q.id, participant: from.endsWith('@g.us') ? (senderLid || sender) : undefined };
    return q;
}

/**
 * @param {object} sock
 * @param {object} m      WAMessage (dimodifikasi di tempat)
 * @param {object} o      { from, isGroup, botJid, identity, body, mtype, kind, quoted, mentions, toJid }
 */
async function smsg(sock, m, o) {
    const { from, isGroup, botJid, identity, body, mtype, kind, unwrapped, toJid } = o;
    const botNumber = numberOf(botJid);

    m.chat = from;
    m.isGroup = isGroup;
    m.isPrivate = !isGroup && !from.endsWith('@newsletter') && !from.endsWith('@broadcast');
    m.fromMe = Boolean(m.key?.fromMe);
    m.id = m.key?.id || '';
    m.pushName = m.pushName || '';
    // metadata key zapo-js (WaIncomingMessageKey) - tetap ada walau Baileys-style
    const tsVal = m.messageTimestamp?.toNumber ? m.messageTimestamp.toNumber() : m.messageTimestamp;
    m.timestamp = Number(tsVal) || 0;
    m.expiration = Number(m.expirationSeconds) || 0;
    m.chatAlt = m.key?.remoteJidAlt || '';
    m.senderAlt = m.key?.participantAlt || '';
    m.senderDevice = Number(m.key?.senderDevice) || 0;
    m.senderUsername = m.key?.senderUsername || '';
    m.recipient = m.key?.recipientJid || '';
    m.mtype = mtype;
    m.kind = kind;
    m.text = body;
    m.body = body;
    m.msg = unwrapped ? unwrapped[Object.keys(unwrapped).find((k) => k !== 'messageContextInfo') || ''] : undefined;
    m.botJid = botJid;
    m.botLid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : '';

    // pengirim
    m.sender = identity.jid;
    m.senderLid = identity.lid || '';
    m.senderResolved = identity.resolved !== false && !isLid(identity.jid);
    m.senderNumber = m.senderResolved ? identity.number : '';

    // chat pribadi: sediakan dua bentuknya (nomor & LID)
    if (!isGroup) {
        m.chatPn = isLid(from) ? (m.senderResolved && !m.fromMe ? identity.jid : '') : from;
        m.chatLid = isLid(from) ? from : (m.senderLid || '');
        if (m.fromMe) { m.chatPn = isLid(from) ? '' : from; }
    } else {
        m.chatPn = '';
        m.chatLid = '';
    }

    // mention → JID nomor
    const rawMentions = (o.mentions || []).filter(Boolean);
    m.mentionedLid = rawMentions.filter(isLid);
    m.mentionedJid = typeof toJid === 'function'
        ? await Promise.all(rawMentions.map((j) => toJid(j).catch(() => j)))
        : rawMentions;

    // pesan yang dibalas
    m.quoted = enrichQuoted(o.quoted, { from, botJid, botNumber }) || undefined;

    hidden(m, 'reply', (teks, opts = {}) => sock.reply(from, teks, m, opts));
    hidden(m, 'react', (emoji) => sock.sendMessage(from, { react: { text: emoji, key: m.key } }));
    return m;
}

module.exports = { smsg, enrichQuoted };
