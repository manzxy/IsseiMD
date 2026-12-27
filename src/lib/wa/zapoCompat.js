/**
 * ZAPO COMPAT — jembatan Baileys -> zapo-js.
 *
 * STATUS: lapisan transport aktif (zapo-js adalah engine utama).
 * Tujuan: index.js / handler / 100 plugin tetap memakai bentuk `sock` ala Baileys
 *         (sock.ev, sock.user, sock.sendMessage, sock.groupMetadata, ...),
 *         sementara koneksi, auth, dan pengiriman aktual dijalankan WaClient zapo-js.
 *
 * Catatan wire: proto Message zapo-js dan Baileys byte-identik (terverifikasi),
 * sehingga helper statis Baileys (proto, jid, generateWAMessageFromContent,
 * downloadContentFromMessage) tetap dipakai oleh rich.js / waWrapper.js / plugin.
 *
 * Modul ini hanya lapisan transport; perilaku bisnis tetap di handler/ dan plugin/.
 */
'use strict';

const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');
const path = require('node:path');
const config = require('../../config');
const { normalizeKey } = require('./identity');
const {
    createStore,
    WA_VERSION,
    isGroupJid,
    isNewsletterJid,
    isBroadcastJid,
    isStatusBroadcastJid,
    isBotJid,
    isUserJid,
    toUserJid,
    normalizeRecipientJid,
    downloadMediaMessage,
} = require('zapo-js');
const { createSqliteStore } = require('@zapo-js/store-sqlite');
const { logWarn } = require('../core/logger');
const { isAudioSticker, normalizeAudioSticker, uploadAudioSticker } = require('./audioSticker');

const digits = (v) => String(v ?? '').replace(/\D/g, '');
const idKey = (j) => String(j || '').split('@')[0].split(':')[0];
const STATUS_JID = 'status@broadcast';

/** zapo disconnect reasons yang tidak boleh di-reconnect (harus pairing ulang / berhenti). */
/** Event zapo yang belum punya padanan Baileys — diteruskan sebagai zapo.<nama>. */
const PASSTHROUGH_EVENTS = new Set([
    'newsletter', 'newsletter_message_update', 'business', 'privacy', 'blocklist',
    'mex_notification', 'message_unavailable', 'offline_resume', 'stream_failure',
]);
// Catatan: `stream_error_replaced` TIDAK fatal. Artinya ada koneksi lain yang
// memakai sesi yang sama (sering terjadi saat restart: proses lama belum benar-
// benar mati). Sesi tetap aman → cukup sambung ulang.
const FATAL_REASONS = new Set([
    'stream_error_device_removed', 'stream_error_force_logout',
    'failure_not_authorized', 'failure_banned', 'failure_locked',
    'failure_client_too_old', 'failure_bad_user_agent', 'primary_identity_key_change',
]);
/** '#1F2C34' -> 0xFF1F2C34 (field backgroundArgb di extendedTextMessage zapo). */
const hexToArgb = (hex) => {
    if (hex == null || hex === '') return undefined;
    const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex).trim());
    return m ? (0xff000000 | parseInt(m[1], 16)) >>> 0 : undefined;
};

/** Cache PN -> LID per session (status fanout butuh LID; PN bikin ack error=400). */
const lidCache = new Map();
const LID_CACHE_MAX = 5000;
const isLid = (j) => String(j || '').endsWith('@lid');
function rememberLid(key, lid) {
    lidCache.delete(key);
    lidCache.set(key, lid);
    while (lidCache.size > LID_CACHE_MAX) lidCache.delete(lidCache.keys().next().value);
}

/**
 * Ubah daftar penerima status ke LID. JID yang sudah @lid dipakai apa adanya.
 * PN (@s.whatsapp.net) di-resolve lewat client.profile.getLidsByPhoneNumbers
 * (USYNC). Jika gagal, JID PN tetap dipakai sebagai fallback (lebih baik coba
 * kirim daripada langsung gagal), tapi ini biasanya berujung nack 400.
 */
async function resolveStatusRecipients(client, jids) {
    const out = [];
    const pnToResolve = [];
    for (const j of jids) {
        if (isLid(j)) { out.push(j); continue; }
        const key = idKey(j);
        if (lidCache.has(key)) {
            const lid = lidCache.get(key);
            if (lid) out.push(lid);
            continue;
        }
        pnToResolve.push(j);
    }
    if (pnToResolve.length && client.profile?.getLidsByPhoneNumbers) {
        const byQuery = new Map();
        try {
            const results = await client.profile.getLidsByPhoneNumbers(pnToResolve);
            for (const r of results || []) {
                if (!r) continue;
                const qKey = idKey(r.queriedJid || r.phoneJid);
                if (r.lidJid) { byQuery.set(qKey, r.lidJid); rememberLid(qKey, r.lidJid); }
            }
        } catch {}
        // Fallback: JID yang gagal di-resolve tetap dikirim apa adanya, dan
        // tidak di-cache negatif supaya bisa dicoba lagi lain waktu.
        for (const j of pnToResolve) out.push(byQuery.get(idKey(j)) || j);
    } else {
        for (const j of pnToResolve) out.push(j);
    }
    return [...new Set(out)];
}
const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined));

/**
 * Opsi kirim yang dikenal zapo 1.12.0 (WaSendMessageOptions).
 * Apa pun di luar daftar ini dibuang supaya tidak ada properti asing yang
 * ikut terkirim ke publish dan membuat stanza ditolak.
 */
const WA_SEND_OPTION_KEYS = [
    'id', 'expectedIdentity', 'contextInfo', 'quote', 'forward', 'mentions',
    'expirationSeconds', 'ephemeralSettingTimestamp', 'disappearingModeTrigger',
    'disableGroupEphemeralAutoInject', 'disableDirectEphemeralAutoInject',
    'customNodes', 'viewOnce', 'editKey', 'messageSecret', 'additionalAttributes',
    'ackTimeoutMs', 'maxAttempts', 'retryDelayMs',
];

/**
 * Petakan opsi gaya Baileys → WaSendMessageOptions zapo.
 * Alias yang ditangani: quoted→quote, ephemeral→expirationSeconds,
 * additionalNodes→customNodes (Baileys memakai node biz manual; zapo
 * membangun addon sendiri, tapi customNodes tetap diteruskan bila ada).
 */
function mapSendOptions(options = {}) {
    const src = options || {};
    const out = {};
    for (const k of WA_SEND_OPTION_KEYS) {
        if (src[k] !== undefined) out[k] = src[k];
    }
    if (out.quote === undefined) out.quote = src.quoted;
    if (out.expirationSeconds === undefined) out.expirationSeconds = src.ephemeral;
    if (out.customNodes === undefined) out.customNodes = src.additionalNodes;
    if (out.id === undefined && src.messageId !== undefined) out.id = src.messageId;
    return clean(out);
}

/**
 * Chat pribadi (1:1) butuh node `<bot biz_bot="1"/>` di samping `<biz>` agar
 * tombol native-flow dirender juga di perangkat PENERIMA. Tanpa node ini
 * WhatsApp hanya menampilkan tombol di perangkat pengirim (local echo) —
 * gejalanya "tombol cuma kelihatan di bot sendiri, nomor lain tidak".
 * Grup/status/saluran tidak memakai node bot.
 */
const BUTTON_FIELDS = ['interactiveMessage', 'listMessage', 'buttonsMessage'];
const BUTTON_WRAPPERS = [
    'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension',
    'ephemeralMessage', 'deviceSentMessage', 'documentWithCaptionMessage',
    'groupMentionedMessage', 'botInvokeMessage',
];
function hasButtonContent(message) {
    if (!message || typeof message !== 'object') return false;
    if (BUTTON_FIELDS.some((k) => message[k])) return true;
    for (const wrap of BUTTON_WRAPPERS) {
        const inner = message[wrap]?.message;
        if (inner && hasButtonContent(inner)) return true;
    }
    return false;
}
function isDirectChat(jid) {
    const s = String(jid || '');
    return !s.endsWith('@g.us') && !s.endsWith('@broadcast') && !s.endsWith('@newsletter');
}
function withButtonBotNode(jid, message, options = {}) {
    // Node <bot biz_bot="1"/> membuat pesan tombol di chat PRIBADI tidak
    // terkirim/terlihat (gejala: menu kosong di PC, normal di grup) dan
    // menambah label "IA". Tombol native render tanpa node ini, jadi hanya
    // dipakai bila diminta eksplisit: config.button.botNode = 'force'.
    if (config.button?.botNode !== 'force') return options;
    if (!isDirectChat(jid) || !hasButtonContent(message)) return options;
    const existing = Array.isArray(options.additionalNodes)
        ? options.additionalNodes
        : (Array.isArray(options.customNodes) ? options.customNodes : []);
    if (existing.some((node) => node?.tag === 'bot')) return options;
    const next = { ...options, additionalNodes: [...existing, { tag: 'bot', attrs: { biz_bot: '1' } }] };
    delete next.customNodes;
    return next;
}

/**
 * Kirim lewat client.message.send; bila stanza ber-node `<bot biz_bot="1"/>`
 * ditolak server (nack/publish error), ulangi TANPA node itu supaya tombol
 * tetap terkirim, bukan jatuh ke teks biasa (zapo-interactive-examples,
 * gotcha 18). Node bot hanya memberi label "IA", bukan syarat render tombol.
 */
const hasBotNode = (opts) => Array.isArray(opts?.customNodes) && opts.customNodes.some((n) => n?.tag === 'bot');
async function sendWithBotFallback(client, jid, content, options) {
    try {
        return await client.message.send(jid, content, options);
    } catch (err) {
        if (!hasBotNode(options)) throw err;
        const msg = String(err?.message || err);
        if (!/nack|publish|ack|rejected|4\d\d/i.test(msg)) throw err;
        const rest = options.customNodes.filter((n) => n?.tag !== 'bot');
        const next = { ...options };
        if (rest.length) next.customNodes = rest; else delete next.customNodes;
        return await client.message.send(jid, content, next);
    }
}
const toJid = (x) => {
    if (!x) throw new Error('jid kosong');
    const s = String(x);
    if (s.includes('@')) return s;
    const d = digits(s);
    if (!d) throw new Error('jid tidak valid: ' + s);
    return d + '@s.whatsapp.net';
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const newMsgId = () => '3EB0' + require('node:crypto').randomBytes(8).toString('hex').toUpperCase();

/* ───────────────────────────── STORE ───────────────────────────── */

/**
 * Store zapo berbasis sqlite, satu file per sessionId.
 * providers messages/threads dimatikan supaya hemat RAM (multi-session). contacts WAJIB aktif: dari sinilah
 * pasangan LID→nomor untuk chat pribadi dibaca (sock.signalRepository.lidMapping.getPNForLID).
 */
function createZapoStore(dbPath) {
    return createStore({
        backends: { sqlite: createSqliteStore({ path: dbPath, driver: 'auto' }) },
        providers: {
            auth: 'sqlite', signal: 'sqlite', preKey: 'sqlite', session: 'sqlite',
            identity: 'sqlite', senderKey: 'sqlite', appState: 'sqlite', privacyToken: 'sqlite',
            messages: 'none', threads: 'none', contacts: 'sqlite', messageSecret: 'sqlite',
        },
    });
}

/* ───────────────────────────── EVENT TRANSLATION ───────────────────────────── */

/**
 * Terjemahkan event zapo menjadi bentuk event Baileys yang dikonsumsi handler/.
 * - message            -> messages.upsert { messages:[m], type:'notify' }
 * - connection         -> connection.update { connection, lastDisconnect, qr }
 * - group              -> groups.update | group-participants.update | group.join-request
 * - call               -> call [ ... ]
 * - message_addon      -> messages.update (poll vote) bila relevan
 *
 * Fungsi ini murni (tanpa efek samping) supaya bisa di-unit-test offline.
 */
function translateEvent(name, payload, ctx = {}) {
    const out = [];
    if (name === 'message') {
        const ev = payload && payload.event ? payload.event : payload;
        if (!ev || !ev.message) return out;
        const m = Object.assign({}, ev, {
            messageTimestamp: ev.messageTimestamp ?? longLike(ev.timestampSeconds),
        });
        // Pastikan pasangan LID↔PN pengirim selalu ada di key (participantAlt / remoteJidAlt),
        // apa pun nama field yang dipakai zapo-js pada versi ini.
        try { if (m.key) m.key = normalizeKey(m); } catch { /* key tetap apa adanya */ }
        out.push(['messages.upsert', { messages: [m], type: 'notify' }]);

        // ProtocolMessage REVOKE (type 0) juga harus sampai ke plugin yang
        // mendengarkan `messages.delete`, bukan cuma jadi messages.upsert.
        const pm = ev.message?.protocolMessage;
        if (pm && (pm.type === 0 || pm.type === 'REVOKE') && pm.key) {
            out.push(['messages.delete', { keys: [pm.key] }]);
        }
        return out;
    }

    // Edit pesan (protocolMessage MESSAGE_EDIT) tidak lewat message_addon.
    if (name === 'message_protocol') {
        const ev = payload?.event ?? payload;
        const pm = ev?.protocolMessage || ev?.message?.protocolMessage || ev?.decrypted?.protocolMessage;
        if (pm && (pm.type === 14 || pm.type === 'MESSAGE_EDIT')) {
            const k = ev.key || pm.key || {};
            const target = pm.key || k;
            const jid = k.remoteJid || k.chatJid || target.remoteJid;
            if (jid && target.id) {
                const edited = pm.message || {};
                const innerType = Object.keys(edited).find((x) => x !== 'messageContextInfo') || 'conversation';
                const inner = edited[innerType];
                const stanzaId = target.id || k.id;
                const participant = target.participant || target.sender || k.participant;
                out.push(['messages.update', [{
                    key: { remoteJid: jid, id: stanzaId, fromMe: !!target.fromMe, participant },
                    update: {
                        message: {
                            ...edited,
                            [innerType]: {
                                ...(inner && typeof inner === 'object' ? inner : { text: String(inner ?? '') }),
                                contextInfo: { ...(inner?.contextInfo || {}), stanzaId, participant },
                            },
                        },
                    },
                }]]);
            }
        }
        return out;
    }

    if (name === 'connection') {
        const ev = payload || {};
        const status = ev.status || ev.connection;
        if (status === 'open' || status === 'connecting') {
            out.push(['connection.update', { connection: status === 'open' ? 'open' : 'connecting' }]);
        } else if (status === 'close') {
            const code = typeof ev.code === 'number' ? ev.code : undefined;
            out.push(['connection.update', {
                connection: 'close',
                reason: ev.reason,
                isLogout: !!ev.isLogout,
                lastDisconnect: {
                    error: {
                        output: { statusCode: ev.isLogout && code !== 401 ? 401 : code },
                        data: { attrs: { code: ev.code } },
                        message: String(ev.reason || 'closed'),
                    },
                },
            }]);
        }
        return out;
    }

    if (name === 'auth_qr') {
        out.push(['connection.update', { qr: payload?.qr }]);
        return out;
    }

    if (name === 'group') {
        const ev = payload?.event ?? payload;
        if (!ev) return out;
        const action = String(ev.action || ev.type || '').toLowerCase();
        const gid = ev.groupJid || ev.chatJid || ev.id || ev.jid;
        const JOIN_REQUEST_ACTIONS = new Set([
            'created_membership_requests', 'revoked_membership_requests', 'membership_approval_request'
        ]);
        if (JOIN_REQUEST_ACTIONS.has(action)) {
            // zapo: membershipRequests[] berisi { jid, phoneJid, username }.
            // handler/groupDetect.js mengerti action: created/revoked/rejected.
            const normalizedAction = action === 'revoked_membership_requests' ? 'revoked'
                : action === 'membership_approval_request' ? 'created' : 'created';
            const reqs = ev.membershipRequests?.length
                ? ev.membershipRequests
                : [ev.participant || ev.membershipRequest || ev];
            for (const req of reqs) {
                const jid = typeof req === 'string' ? req : (req.jid || req.phoneJid || req.lidJid);
                out.push(['group.join-request', {
                    ...ev,
                    id: gid,
                    action: normalizedAction,
                    participant: jid,
                    participantPn: typeof req === 'string' ? jid : (req.phoneJid || req.jid || jid),
                }]);
            }
        } else if (/^(add|remove|promote|demote|linked_group_promote|linked_group_demote)$/.test(action)) {
            out.push(['group-participants.update', normalizeParticipants(ev)]);
        } else {
            out.push(['groups.update', [normalizeGroup(ev)]]);
        }
        return out;
    }

    if (name === 'call') {
        const ev = payload?.event ?? payload;
        const list = Array.isArray(ev) ? ev : [ev];
        out.push(['call', list.map((c) => {
            // zapo: callCreatorJid (isi stanza) / callerPnJid / senderLidJid.
            // `from` disiapkan untuk handler/antiCall.js (c.from, rejectCall).
            const from = c.callCreatorJid ?? c.callerPnJid ?? c.senderLidJid
                ?? c.from ?? c.fromJid ?? c.peerJid ?? '';
            const groupJid = c.groupJid || '';
            return {
                id: c.callId ?? c.id,
                from,
                groupJid,
                // chat = tempat balasan dikirim: grup untuk panggilan grup, pribadi untuk 1:1
                chat: groupJid || from,
                callerPn: c.callerPnJid ?? c.callerPn ?? from,
                isVideo: !!c.isVideo,
                status: c.type ?? c.status ?? 'offer',
                type: c.type ?? 'offer',
            };
        })]);
        return out;
    }

    if (name === 'message_addon') {
        const ev = payload?.event ?? payload;
        if (!ev) return out;

        // Reaksi juga datang sebagai message_addon, bukan messages.upsert.
        // Terjemahkan ke event Baileys messages.reaction untuk plugin.
        if (ev.kind === 'reaction' || ev.decrypted?.kind === 'reaction') {
            const k = ev.key || {};
            const r = ev.decrypted?.reaction || {};
            const jid = k.remoteJid || k.chatJid;
            if (jid && k.id) {
                const key = clean({
                    remoteJid: jid,
                    id: k.id,
                    fromMe: !!k.fromMe,
                    participant: k.participant,
                });
                out.push(['messages.reaction', {
                    key,
                    reaction: clean({
                        key: { ...key, id: ev.targetMessageId || r.key?.id || k.id },
                        text: r.text ?? '',
                        fromMe: !!k.fromMe,
                        id: k.id,
                        senderTimestampMs: ev.timestampSeconds ? ev.timestampSeconds * 1000 : undefined,
                    }),
                }]);
            }
            return out;
        }

        // zapo 1.12: message_addon = { key, kind:'poll_vote', targetMessageId,
        // decrypted:{ pollVote:{ selectedOptions:[Uint8Array] }, selectedOptionNames } }.
        // Terjemahkan ke bentuk Baileys messages.update yang dipakai handler/poll.js.
        if (ev.kind === 'poll_vote' || ev.decrypted?.kind === 'poll_vote') {
            const k = ev.key || {};
            const vote = ev.decrypted?.pollVote || ev.pollVote || ev.vote || {};
            const names = ev.decrypted?.selectedOptionNames || [];
            const selectedOptions = vote.selectedOptions?.length
                ? vote.selectedOptions
                : names.map((n) => crypto.createHash('sha256').update(String(n)).digest());
            const jid = k.remoteJid || k.chatJid;
            const targetId = ev.targetMessageId || vote.pollUpdateMessageKey?.id;
            if (jid && targetId) {
                const key = {
                    remoteJid: jid,
                    id: targetId,
                    fromMe: !!k.fromMe,
                    ...(k.participant ? { participant: k.participant } : {}),
                };
                const pollUpdateMessageKey = {
                    remoteJid: jid,
                    id: k.id || k.stanzaId || targetId,
                    fromMe: !!k.fromMe,
                    ...(k.participant ? { participant: k.participant } : {}),
                };
                out.push(['messages.update', [{
                    key,
                    update: { pollUpdates: [{ pollUpdateMessageKey, vote: { selectedOptions } }] },
                }]]);
            }
            return out;
        }

        // Edit terenkripsi (secretEncryptedMessage) hadir sebagai message_addon
        // dengan kind message_edit — jangan dibuang (persistAllSecrets aktif).
        if (ev.kind === 'message_edit' || ev.decrypted?.kind === 'message_edit') {
            const k = ev.key || {};
            const jid = k.remoteJid || k.chatJid;
            const targetId = ev.targetMessageId || ev.decrypted?.message?.messageContextInfo?.stanzaId;
            if (jid && targetId) {
                out.push(['messages.update', [{
                    key: { remoteJid: jid, id: targetId, fromMe: !!k.fromMe, participant: k.participant },
                    update: { message: ev.decrypted?.message || ev.decrypted?.raw || {} },
                }]]);
            }
            return out;
        }

        // Payload bentuk lama (Baileys) — dipertahankan agar tidak merusak caller lama.
        if (ev.pollUpdate || ev.vote) {
            out.push(['messages.update', [{
                key: ev.key || ev.target,
                update: { pollUpdates: ev.pollUpdates || [ev.pollUpdate || ev.vote] },
            }]]);
        }
        return out;
    }

    // Perubahan foto grup/contact tidak datang sebagai messageStub di zapo.
    if (name === 'picture') {
        const ev = payload?.event ?? payload;
        const jid = ev?.targetJid || ev?.jid;
        if (jid && isGroupJid(jid) && (ev.action === 'set' || ev.action === 'delete' || ev.action === 'set_avatar')) {
            out.push(['groups.update', [{
                id: jid,
                author: ev.authorJid,
                authorPn: ev.authorPn,
                pictureChanged: true,
            }]]);
        }
        return out;
    }

    if (name === 'receipt') {
        const ev = payload?.event ?? payload;
        const k = ev?.key || {};
        const jid = k.remoteJid || ev?.chatJid || ev?.jid;
        const ids = ev?.messageIds || (ev?.messageId ? [ev.messageId] : []);
        if (jid && ids.length) {
            out.push(['message-receipt.update', [{
                id: jid,
                remoteJid: jid,
                participant: k.participant || k.sender || ev?.participant,
                statuses: ids.map((id) => ({ id, status: ev.status || 'delivered' })),
            }]]);
        }
        return out;
    }

    if (name === 'presence' || name === 'chatstate') {
        const ev = payload?.event ?? payload;
        out.push(['presence.update', ev]);
        return out;
    }

    if (PASSTHROUGH_EVENTS.has(name)) {
        out.push([`zapo.${name}`, payload?.event ?? payload]);
    }
    return out;
}

function longLike(seconds) {
    if (seconds == null) return undefined;
    return { toNumber: () => Number(seconds), toString: () => String(seconds) };
}

/**
 * Satu peserta grup zapo → bentuk Baileys { id, jid, lid, phoneNumber, admin }.
 * Menerima dua versi bentuk zapo: { jid, lidJid, phoneJid, role } dan { jid, lid, phoneNumber, isAdmin, isSuperAdmin }.
 * `jid` SELALU nomor telepon bila diketahui (handler/plugin membandingkan nomor); `id` = bentuk pengalamatan asli.
 */
function normalizeParticipant(p) {
    if (!p || typeof p !== 'object') return p;
    const all = [p.jid, p.lidJid, p.lid, p.phoneJid, p.phoneNumber, p.id].filter((v) => typeof v === 'string' && v.includes('@'));
    const lid = p.lid || p.lidJid || all.find((v) => isLid(v)) || undefined;
    const phoneNumber = p.phoneNumber || p.phoneJid || all.find((v) => /@s\.whatsapp\.net$/.test(v)) || undefined;
    const original = p.id || p.jid || lid || phoneNumber || '';
    const role = String(p.role || p.admin || '').toLowerCase();
    const admin = (p.isSuperAdmin || role === 'superadmin') ? 'superadmin' : ((p.isAdmin || role === 'admin') ? 'admin' : undefined);
    return { ...p, id: original, jid: phoneNumber || original, lid, phoneNumber, admin };
}

function normalizeParticipants(ev) {
    const author = ev.authorJid ?? ev.author ?? ev.authorPn;
    return {
        id: ev.groupJid ?? ev.chatJid ?? ev.id ?? ev.jid,
        action: ev.action || ev.type,
        author,
        authorPn: ev.authorPn ?? author,
        participants: (ev.participants || []).map((p) => {
            if (typeof p === 'string') return p;
            // zapo: { jid, lidJid, phoneJid, role } — jadikan satu jid + alt untuk
            // handler/access.js participantMatches (butuh phoneNumber & lid).
            return { ...normalizeParticipant(p), role: p.role };
        }),
    };
}

function normalizeGroup(ev) {
    const author = ev.authorJid ?? ev.author;
    const action = String(ev.action || ev.type || '').toLowerCase();
    const mode = String(ev.mode || '').toLowerCase();
    return {
        id: ev.groupJid ?? ev.chatJid ?? ev.id ?? ev.jid,
        subject: ev.subject ?? ev.name,
        desc: ev.desc ?? ev.description,
        // zapo menyimpan nilai setting di action + enabled/mode/code/expirationSeconds.
        announce: action === 'announce' ? (ev.enabled ?? true) : ev.announce,
        restrict: action === 'restrict' ? (ev.enabled ?? true) : ev.restrict,
        ephemeralDuration: action === 'ephemeral' ? (ev.expirationSeconds ?? ev.ephemeralDuration) : ev.ephemeralDuration,
        inviteCode: (action === 'invite' || action === 'revoke_invite') ? (ev.code ?? ev.inviteCode) : ev.inviteCode,
        joinApprovalMode: action === 'membership_approval_mode'
            ? (mode === 'on' || ev.enabled === true)
            : ev.joinApprovalMode,
        memberAddMode: action === 'member_add_mode'
            ? (mode === 'all_member_add' || ev.enabled === true)
            : ev.memberAddMode,
        author,
        authorPn: ev.authorPn ?? author,
    };
}

/* ───────────────────────────── CONTENT TRANSLATION ───────────────────────────── */

/**
 * Terjemahkan content object ala Baileys (sock.sendMessage) menjadi
 * typed-content zapo (client.message.send). Mengembalikan { content, options }.
 *
 * Yang tidak dikenal dilewatkan apa adanya sebagai Proto.IMessage — zapo
 * menerima Proto.IMessage langsung, dan wire-nya kompatibel.
 */
function translateContent(content, options = {}) {
    const opts = mapSendOptions(options);

    // Baileys menaruh contextInfo (externalAdReply, forward, mentions, reply)
    // di dalam content. zapo 1.12 memakai field options.contextInfo.* yang
    // eksplisit; raw hanya untuk field proto tambahan.
    if (content && typeof content === 'object') {
        const contentMentions = content.mentions || content.mentionedJid;
        if (!opts.mentions && contentMentions?.length) opts.mentions = contentMentions;
        const ci = content.contextInfo;
        if (ci && typeof ci === 'object') {
            if (!opts.mentions && ci.mentionedJid?.length) opts.mentions = ci.mentionedJid;
            if (ci.stanzaId && !opts.quote) {
                opts.quote = clean({
                    id: ci.stanzaId,
                    participant: ci.participant,
                    message: ci.quotedMessage,
                });
            }
            const raw = { ...ci };
            for (const k of ['stanzaId', 'participant', 'quotedMessage', 'mentionedJid', 'forwardingScore', 'isForwarded']) delete raw[k];
            opts.contextInfo = clean({
                ...(opts.contextInfo || {}),
                ...(ci.stanzaId ? { quotedMessageId: ci.stanzaId } : {}),
                ...(ci.participant ? { quotedParticipant: ci.participant } : {}),
                ...(ci.quotedMessage ? { quotedMessage: ci.quotedMessage } : {}),
                ...(ci.mentionedJid?.length ? { mentionedJids: ci.mentionedJid } : {}),
                ...(ci.isForwarded !== undefined ? { isForwarded: !!ci.isForwarded } : {}),
                ...(ci.forwardingScore !== undefined ? { forwardingScore: ci.forwardingScore } : {}),
                raw: { ...(opts.contextInfo?.raw || {}), ...raw },
            });
            if (ci.forwardingScore && opts.forward === undefined) opts.forward = { score: ci.forwardingScore };
        }
    }

    if (typeof content === 'string') return { content, options: opts };

    // Pesan "aksi" ala Baileys
    if (content.react) {
        return { content: { type: 'reaction', emoji: content.react.text, target: content.react.key }, options: opts };
    }
    if (content.delete) {
        return { content: { type: 'revoke', target: content.delete }, options: opts };
    }
    if (content.edit) {
        return { content: String(content.text ?? ''), options: { ...opts, editKey: content.edit } };
    }
    if (content.pin) {
        // Terima dua bentuk: { pin: { key, type, time } } (waWrapper baru) dan
        // { pin: key, type, time } (bentuk lama / Proto.PinInChat.Type angka).
        const nested = content.pin && typeof content.pin === 'object' && (content.pin.key || content.pin.id || content.pin.remoteJid);
        const target = nested ? (content.pin.key || content.pin) : content.pin;
        const raw = nested ? (content.pin.type ?? content.type) : content.type;
        const time = nested ? (content.pin.time ?? content.time) : content.time;
        const unpin = raw === 'unpin' || raw === 2 || raw === 'UNPIN_FOR_ALL';
        return { content: clean({ type: unpin ? 'unpin' : 'pin', target, durationSecs: time }), options: opts };
    }
    if (content.forward) {
        const forwarded = { ...opts, forward: content.force !== false };
        const score = content.forwardingScore ?? content.forward?.contextInfo?.forwardingScore;
        if (score != null) forwarded.forward = { score };
        return { content: content.forward, options: forwarded };
    }
    if (content.poll) {
        const p = content.poll;
        return {
            content: clean({
                type: 'poll', name: p.name,
                options: (p.values || p.options || []).map((v) => (typeof v === 'string' ? v : v.optionName)),
                selectableCount: p.selectableCount || 1,
                ...(p.allowAddOption !== undefined ? { allowAddOption: !!p.allowAddOption } : {}),
                ...(p.hideParticipantName !== undefined ? { hideParticipantName: !!p.hideParticipantName } : {}),
            }),
            options: opts,
        };
    }
    if (content.location) {
        const l = content.location;
        const lat = l.degreesLatitude ?? l.lat;
        const lng = l.degreesLongitude ?? l.lng;
        if (l.isLive || l.live) {
            return { content: { liveLocationMessage: clean({
                degreesLatitude: lat, degreesLongitude: lng,
                name: l.name, address: l.address, caption: l.caption,
                accuracyInMeters: l.accuracyInMeters, speedInMps: l.speedInMps,
                sequenceNumber: l.sequenceNumber ?? 1,
            }) }, options: opts };
        }
        return { content: { locationMessage: clean({
            degreesLatitude: lat, degreesLongitude: lng, name: l.name, address: l.address,
        }) }, options: opts };
    }
    if (content.contacts) {
        // Baileys: { contacts: { displayName, contacts:[ContactMessage] } }.
        // zapo: contactMessage / contactsArrayMessage (field `contacts` tidak ada).
        const src = content.contacts;
        const list = Array.isArray(src) ? src : (src.contacts || [src]);
        const normalized = list.map((c) => c?.contactMessage || c).filter(Boolean);
        if (!normalized.length) return { content: content, options: opts };
        const result = normalized.length === 1
            ? { contactMessage: normalized[0] }
            : { contactsArrayMessage: { contacts: normalized } };
        return { content: result, options: opts };
    }

    // Audio sticker (WhatsApp sound sticker) — dinormalisasi di audioSticker.js
    // dan dikirim khusus oleh sendMessage (bukan lewat client.message.send biasa).
    if (isAudioSticker(content)) {
        return { content: normalizeAudioSticker(content), options: opts };
    }

    // Media
    const mediaMap = { image: 'image', video: 'video', audio: 'audio', document: 'document', sticker: 'sticker' };
    for (const key of Object.keys(mediaMap)) {
        if (!content[key]) continue;
        const src = content[key];
        // URL remote di-fetch dulu di resolveMediaUrls() (sebelum translateContent),
        // karena zapo menerima string sebagai path file, bukan URL.
        const media = (src && typeof src === 'object' && src.url) ? src.url : src;
        const typed = clean({
            type: (key === 'video' && (content.ptv || src.ptv)) ? 'ptv' : mediaMap[key],
            media,
            mimetype: content.mimetype || src.mimetype,
            caption: content.caption,
            fileName: content.fileName,
            jpegThumbnail: content.jpegThumbnail || src.jpegThumbnail,
            width: content.width || src.width,
            height: content.height || src.height,
            seconds: content.seconds || src.seconds,
            waveform: content.waveform || src.waveform,
            title: content.title || src.title,
            pageCount: content.pageCount || src.pageCount,
        });
        // zapo voice note = { type:'audio', ptt:true } → audioMessage dengan
        // flag ptt. Memakai 'ptv' salah: itu video note, bukan pesan suara.
        if (key === 'audio' && content.ptt) { typed.type = 'audio'; typed.ptt = true; }
        if (content.gifPlayback) typed.gifPlayback = true;
        if (content.viewOnce) opts.viewOnce = true;
        return { content: typed, options: opts };
    }

    // Teks / extendedText — linkPreview adalah content-level option zapo.
    if (content.text != null) {
        if (options.linkPreview !== undefined) {
            return { content: clean({ type: 'text', text: String(content.text), linkPreview: options.linkPreview }), options: opts };
        }
        return { content: String(content.text), options: opts };
    }

    // Proto.IMessage mentah (rich.js, tombol, kartu) — zapo menerima langsung
    return { content, options: opts };
}

/**
 * zapo mengira string media = path file lokal. Plugin Baileys sering mengirim
 * { image: { url: 'https://...' } }, jadi fetch dulu jadi Buffer sebelum
 * diterjemahkan. Konten tanpa URL remote dikembalikan apa adanya.
 */
async function resolveMediaUrls(content) {
    if (!content || typeof content !== 'object') return content;
    const out = { ...content };
    const fetchOne = async (url) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return Buffer.from(await res.arrayBuffer());
    };
    for (const k of ['image', 'video', 'audio', 'document', 'sticker']) {
        const u = out[k]?.url;
        if (typeof u === 'string' && /^https?:\/\//i.test(u)) {
            try { out[k] = await fetchOne(u); }
            catch (err) { throw new Error(`Gagal mengunduh media ${u}: ${err.message}`); }
        }
    }
    return out;
}

/**
 * Kirim sound sticker. Penyusunan proto + upload ada di audioSticker.js;
 * fungsi ini hanya memetakan opsi dan mengirim lewat client zapo.
 */
async function sendAudioSticker(client, jid, content, options = {}) {
    if (!client?.message?.send) throw new Error('Engine tidak mendukung pengiriman audio sticker');
    const message = await uploadAudioSticker(client, content);
    const opts = mapSendOptions(options);
    const dest = toJid(jid);
    const res = await client.message.send(dest, message, opts);
    return { ...res, key: { remoteJid: dest, fromMe: true, id: res?.id || opts.id } };
}

/* ───────────────────────────── SOCK FACADE ───────────────────────────── */

/**
 * Bangun objek `sock` ala Baileys di atas WaClient.
 * @param {object} o { client, store, sessionId, logger, getMessage }
 */
function buildSock(o) {
    const { client, store, sessionId } = o;
    const ev = new EventEmitter();
    const outgoing = new Map();         // id -> proto pesan keluar (dipakai messageStore/poll)
    const rememberOutgoing = (id, message) => {
        if (!id || !message) return;
        outgoing.set(id, { message, at: Date.now() });
        while (outgoing.size > 500) outgoing.delete(outgoing.keys().next().value);
    };
    const onOutgoing = (ev) => rememberOutgoing(ev?.id, ev?.message);
    try { client.on('message_send', onOutgoing); } catch {}
    const sentIds = new Map();          // id -> expiry; dibatasi supaya tidak tumbuh terus di RAM
    const SENT_TTL_MS = 2 * 60 * 1000;
    const SENT_MAX = 3000;
    function rememberSent(id) {
        if (!id) return;
        sentIds.delete(id);
        sentIds.set(id, Date.now() + SENT_TTL_MS);
        while (sentIds.size > SENT_MAX) sentIds.delete(sentIds.keys().next().value);
    }
    function isOwnSent(id) {
        const exp = sentIds.get(id);
        if (!exp) return false;
        if (exp <= Date.now()) { sentIds.delete(id); return false; }
        return true;
    }

    const sock = {
        client,
        store,
        sessionId,
        ev,

        get user() {
            const c = client.getCredentials() || {};
            return {
                id: c.meJid || c.jid,
                lid: c.meLid,
                name: c.pushName || c.meDisplayName || c.name || '',
            };
        },
        get authState() {
            const c = client.getCredentials() || {};
            return { creds: { registered: !!c.meJid, ...c } };
        },
        get ws() {
            const st = client.getState ? client.getState() : {};
            return { isClosed: !st.connected, isClosing: false, close: () => client.disconnect() };
        },

        async sendMessage(jid, content, options = {}) {
            /* ── Status WhatsApp ──────────────────────────────────────────────
             * Plugin (upsw) memakai API Baileys: kirim ke `status@broadcast`
             * dengan `statusJidList` di options, hapus lewat `content.delete`.
             * zapo punya coordinator khusus (client.status) yang melakukan
             * sender-key fanout ke tiap penerima. Kirim via client.message.send
             * ke status@broadcast tidak akan mendistribusikan status sama sekali.
             */
            if (isStatusBroadcastJid(jid)) {
                const rawRecipients = [...new Set((options.statusJidList || []).map(toJid))];
                if (!rawRecipients.length) throw new Error('statusJidList kosong: tidak ada penerima status');

                /* Status zapo WAJIB pakai LID (@lid), bukan PN (@s.whatsapp.net).
                 * Kirim PN bikin server balas negative ack error=400. Plugin
                 * (upsw) memberi PN dari DB, jadi konversi dulu lewat USYNC.
                 * Cache hasilnya agar tidak query berulang tiap upload status. */
                const recipients = await resolveStatusRecipients(client, rawRecipients);
                if (!recipients.length) throw new Error('tidak ada penerima status yang valid setelah resolusi LID');

                if (content?.delete) {
                    const id = content.delete.id || content.delete.key?.id;
                    if (!id) throw new Error('id status tidak ditemukan');
                    if (!client.status?.revokeStatus) throw new Error('hapus status tidak didukung engine');
                    const res = await client.status.revokeStatus({ messageId: id, recipients });
                    return { key: { remoteJid: STATUS_JID, fromMe: true, id: res?.id || id } };
                }

                if (!client.status?.send) throw new Error('kirim status tidak didukung engine');
                const t = translateContent(await resolveMediaUrls(content), options);
                let message = t.content;

                // Warna latar & font di zapo ada di extendedTextMessage
                // (backgroundArgb / font), bukan di options ala Baileys.
                if (typeof message === 'string' || (message && message.text != null && !message.type)) {
                    const text = typeof message === 'string' ? message : String(message.text);
                    message = {
                        extendedTextMessage: clean({
                            text,
                            backgroundArgb: hexToArgb(options.backgroundColor),
                            font: options.font,
                        }),
                    };
                }

                const res = await client.status.send({
                    content: message,
                    recipients,
                    options: clean({ ...t.options, id: t.options.id || options.messageId }),
                });
                if (t.options.id) rememberSent(t.options.id);
                return { key: { remoteJid: STATUS_JID, fromMe: true, id: res?.id || t.options.id } };
            }

            const prepared = await resolveMediaUrls(content);
            if (isAudioSticker(prepared)) {
                return await sendAudioSticker(client, jid, prepared, options);
            }
            const t = translateContent(prepared, withButtonBotNode(jid, prepared, options));
            if (t.options.id) rememberSent(t.options.id);
            const res = await sendWithBotFallback(client, toJid(jid), t.content, t.options);
            const sentId = res?.id || t.options.id;
            if (t.content?.type === 'poll' || t.content?.pollCreationMessage) {
                await new Promise((r) => setImmediate(r));
            }
            const outgoingMsg = outgoing.get(sentId)?.message;
            return {
                ...res,
                key: { remoteJid: toJid(jid), fromMe: true, id: sentId },
                ...(outgoingMsg ? { message: outgoingMsg } : {}),
            };
        },

        async relayMessage(jid, message, opts = {}) {
            // zapo otomatis menyisipkan button-addon / biz node dari isi
            // interactiveMessage (lihat resolveOutboundMessageAttrs). customNodes
            // tetap diteruskan bila ada (dipakai node <bot biz_bot="1"/> untuk
            // chat pribadi, lihat withButtonBotNode).
            // Yang diteruskan: id, quote, mentions, dan opsi kirim lain yang dikenal zapo.
            //
            // Tempelkan field media dari cache upload hasil waUploadToServer supaya
            // dokumen/gambar kartu bisa didekripsi penerima. Cache dicari lebih dulu
            // berdasarkan directPath, lalu fallback ke entri terakhir (kartu dokumen
            // sering dibuat sekali lalu dipakai berulang dengan directPath identik).
            const msg = message && typeof message === 'object' ? { ...message } : message;
            const mediaKey = ['documentMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'stickerMessage']
                .find((k) => msg?.[k]);
            if (mediaKey && sock._uploadCache.size) {
                const desc = msg[mediaKey];
                const all = [...sock._uploadCache.values()];
                const cached = all.find((u) => u.directPath && desc?.directPath && u.directPath === desc.directPath)
                    || all[all.length - 1];
                if (cached && !desc?.mediaKey) {
                    msg[mediaKey] = {
                        ...desc,
                        mediaKey: cached.mediaKey,
                        mediaKeyTimestamp: cached.mediaKeyTimestamp,
                        fileEncSha256: cached.fileEncSha256 || desc.fileEncSha256,
                        fileSha256: cached.fileSha256 || desc.fileSha256,
                    };
                }
            }
            // Teruskan seluruh opsi kirim yang dikenal zapo (viewOnce, forward,
            // editKey, messageSecret, customNodes, expirationSeconds, ack tuning,
            // additionalAttributes), bukan hanya id/quote/mentions.
            let relayOpts = withButtonBotNode(jid, msg, opts);
            // Cadangan: bila patch resolver carousel gagal dipasang, sisipkan
            // sendiri <biz> native_flow mixed (zapo-interactive-examples, gotcha 4).
            try {
                const bn = require('./zapoButtonNode');
                if (!bn.isPatched() && bn.isCarouselMessage(msg)) {
                    const prev = Array.isArray(relayOpts.additionalNodes) ? relayOpts.additionalNodes
                        : (Array.isArray(relayOpts.customNodes) ? relayOpts.customNodes : []);
                    if (!prev.some((n) => n?.tag === 'biz')) {
                        relayOpts = { ...relayOpts, additionalNodes: [...prev, {
                            tag: 'biz', attrs: {},
                            content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' },
                                content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }],
                        }] };
                        delete relayOpts.customNodes;
                    }
                }
            } catch {}
            const sendOpts = mapSendOptions(relayOpts);
            const relayId = opts.messageId || opts.id;
            if (relayId !== undefined) sendOpts.id = relayId;
            const res = await sendWithBotFallback(client, toJid(jid), msg, sendOpts);
            return { ...res, key: { remoteJid: toJid(jid), fromMe: true, id: res?.id || relayId } };
        },

        readMessages(keys) {
            const list = (Array.isArray(keys) ? keys : [keys])
                .map((k) => k?.key || k)
                .filter((k) => k?.remoteJid && k?.id)
                .map((k) => ({ key: k }));
            if (!list.length) return Promise.resolve();
            // sendReceipt(event[]) menerima event dengan .key, bukan key datar.
            return client.message.sendReceipt(list, { type: 'read' })
                .catch((err) => logWarn('RECEIPT', `Gagal tandai dibaca: ${err.message}`));
        },

        sendPresenceUpdate(type, jid) {
            if (jid && (type === 'composing' || type === 'paused' || type === 'recording')) {
                const state = type === 'recording' ? 'composing' : type;
                return client.presence.sendChatstate(toJid(jid), clean({
                    state, ...(type === 'recording' ? { media: 'audio' } : {}),
                }));
            }
            return client.presence.send(type === 'available' ? 'available' : 'unavailable');
        },
        presenceSubscribe(jid) { return client.presence.subscribe(toJid(jid)); },

        async groupMetadata(jid) {
            const meta = await client.group.queryGroupMetadata(toJid(jid));
            if (!meta) return meta;
            // zapo: participant { jid, isAdmin, isSuperAdmin, lid, phoneNumber }
            // plugin/handler mengharapkan bentuk Baileys { id, admin, jid, lid }.
            const participants = (meta.participants || []).map(normalizeParticipant);
            return { ...meta, participants };
        },
        groupFetchAllParticipating() { return client.group.queryAllGroups(); },
        groupInviteCode(jid) { return client.group.queryInviteCode(toJid(jid)); },
        groupLeave(jid) { return client.group.leaveGroup([].concat(jid).map(toJid)); },
        groupParticipantsUpdate(jid, jids, action) {
            const fn = {
                add: 'addParticipants', remove: 'removeParticipants',
                promote: 'promoteParticipants', demote: 'demoteParticipants',
            }[action];
            if (!fn || !client.group[fn]) return Promise.resolve();
            return client.group[fn](toJid(jid), [].concat(jids).map(toJid));
        },
        groupSettingUpdate(jid, setting, value) {
            // Baileys memakai string 'announcement'/'not_announcement'/'locked'/'unlocked';
            // zapo memakai setting name + boolean (setSetting) atau setEphemeralDuration.
            const g = toJid(jid);
            switch (String(setting).toLowerCase()) {
                case 'announcement': return client.group.setSetting(g, 'announcement', true);
                case 'not_announcement': return client.group.setSetting(g, 'announcement', false);
                case 'locked': return client.group.setSetting(g, 'restrict', true);
                case 'unlocked': return client.group.setSetting(g, 'restrict', false);
                case 'ephemeral':
                    if (Number(value) > 0) return client.group.setEphemeralDuration(g, Number(value));
                    return client.group.setSetting(g, 'ephemeral', false);
                default:
                    return client.group.setSetting(g, setting, value !== false && value !== 0);
            }
        },
        groupUpdateSubject(jid, subject) { return client.group.setSubject(toJid(jid), subject); },
        groupUpdateDescription(jid, desc) { return client.group.setDescription(toJid(jid), desc); },
        groupGetInviteInfo(code) { return client.group.queryGroupInviteInfo(String(code).replace(/^.*chat\.whatsapp\.com\//i, '').trim()); },
        groupAcceptInvite(code) { return client.group.joinGroupViaInvite(String(code).replace(/^.*chat\.whatsapp\.com\//i, '').trim()); },

        async profilePictureUrl(jid, type = 'image') {
            const r = await client.profile.getProfilePicture(toJid(jid), type);
            return r?.url || r?.directPath || null;
        },
        updateProfilePicture(jid, buffer) { return client.profile.setProfilePicture(buffer, jid ? toJid(jid) : undefined); },
        deleteProfilePicture(jid) { return client.profile.deleteProfilePicture(jid ? toJid(jid) : undefined); },
        // getLidsByPhoneNumbers = usync 'lid' query: hasilnya mengandung exists/jid/lid
        // (sama dengan onWhatsApp Baileys). Map ke bentuk Baileys agar pemanggil
        // (jadibotManager, waWrapper.onWa) tidak perlu tahu detail zapo.
        async onWhatsApp(jids) {
            const list = [].concat(jids).map(digits);
            const res = await client.profile.getLidsByPhoneNumbers(list);
            return (Array.isArray(res) ? res : []).map((r) => ({
                jid: r.phoneJid || r.queriedJid,
                lid: r.lidJid || undefined,
                exists: r.status ? (r.status === 'in') : !!r.exists,
                status: r.status,
                invalid: !!r.invalid,
                error: r.error,
                name: undefined,
            }));
        },
        updateBlockStatus(jid, action) {
            return action === 'block' ? client.privacy.blockUser(toJid(jid)) : client.privacy.unblockUser(toJid(jid));
        },
        // fetchStatus ala Baileys dipakai waWrapper.fetchStatusOf (belum ada plugin
        // yang memanggil). zapo: profile.getStatus(jid) -> { status }. Kembalikan
        // array dari satu objek agar bentuknya tetap kompatibel.
        async fetchStatus(jid) {
            const target = toJid(jid);
            const out = [];
            try {
                const r = await client.profile.getStatus(target);
                if (r?.status) out.push({ jid: target, status: r.status, setAt: null });
            } catch {}
            try {
                const list = await client.profile.getTextStatuses?.([target]);
                for (const s of list || []) {
                    out.push({ jid: target, id: s.id, status: s.text || '', setAt: s.timestampSeconds ? s.timestampSeconds * 1000 : null });
                }
            } catch {}
            return out;
        },
        // zapo tidak punya coordinator panggilan; tolak dengan node call/reject
        // lewat lowlevel sendNode (protokol WA standar, WA_CALL_PAYLOAD_TAGS.REJECT).
        async rejectCall(callId, from) {
            if (!callId || !from) return;
            const node = {
                tag: 'call',
                attrs: { id: callId, to: toJid(from) },
                content: [{ tag: 'reject', attrs: { 'call-id': callId, 'call-creator': toJid(from) }, content: null }],
            };
            return client.lowlevel.sendNode(node);
        },
        // chatModify dipakai waWrapper.setPushName. zapo menangani lewat
        // profile.setPushName / appState mutations. Terjemahkan varian yang dipakai.
        async chatModify(modification, jid) {
            if (modification?.pushNameSetting !== undefined) {
                return client.profile.setPushName(String(modification.pushNameSetting));
            }
            const m = client.chat;
            const j = jid ? toJid(jid) : null;
            if (modification?.mute !== undefined && j) return m.setChatMute(j, modification.mute.action === 'mute', modification.mute.endTime);
            if (modification?.pin !== undefined && j) return m.setChatPin(j, !!modification.pin);
            if (modification?.archive !== undefined && j) return m.setChatArchive(j, !!modification.archive);
            if (modification?.read !== undefined && j) return m.setChatRead(j, !!modification.read);
            return Promise.resolve();
        },
        requestPairingCode(phone, custom) {
            // zapo 1.12: (phoneNumber, shouldShowPushNotification?, customCode?).
            // Argumen ke-2 dulu salah diisi custom code → kode branded selalu diabaikan.
            return client.auth.requestPairingCode(digits(phone), true, custom || undefined);
        },
        async newsletterMetadata(source, value) {
            const meta = source === 'jid'
                ? await client.newsletter.fetch(value)
                : await client.newsletter.fetchByInvite(value);
            if (!meta) return meta;
            return { ...meta, id: meta.id || meta.jid, subscribers: meta.subscribers ?? meta.subscribersCount ?? 0 };
        },

        // connectionGuard / ping.js: queryWithContext(context, node, ...).
        // Sebelumnya argumen tertukar (node dilewatkan sebagai context), sehingga
        // ping & health check selalu gagal di mode zapo.
        query(node, timeoutMs) {
            return client.lowlevel.query(node, timeoutMs);
        },
        end() { return client.disconnect(); },
        mediaOk() { return !!(client.getState && client.getState().connected); },
        reportMediaFailure() {},
        getBotJid() { return sock.user?.id; },
        isOwnSent,
        // LID -> PN: baca dari contact store zapo. Fallback identitas bila
        // mapping belum tersimpan (lib/jid.js sudah punya cache + fallback grup).
        signalRepository: {
            lidMapping: {
                getPNForLID: async (lid) => {
                    const l = String(lid).replace(/:\d+(?=@)/, '');
                    // 1) cache hasil resolveStatusRecipients (PN → LID)
                    for (const [pn, mapped] of lidCache) {
                        if (mapped === l) return pn + '@s.whatsapp.net';
                    }
                    // 2) contact store zapo (butuh providers.contacts = 'sqlite')
                    try {
                        const s = store.session(sessionId);
                        const rec = await s.contacts.getByJid(l);
                        const pn = rec?.phoneNumber || rec?.phoneJid || rec?.pnJid || rec?.phone;
                        if (pn) return String(pn).includes('@') ? pn : String(pn).replace(/\D/g, '') + '@s.whatsapp.net';
                    } catch { /* store tanpa contacts */ }
                    return null;            // belum terpetakan — pemanggil (core/jid.js) lanjut ke metadata grup
                },
            },
        },

        async downloadMediaMessage(msg, type, options) {
            if (type === 'buffer') {
                const stream = await downloadMediaMessage(msg, options);
                const chunks = [];
                for await (const chunk of stream) chunks.push(Buffer.from(chunk));
                return Buffer.concat(chunks);
            }
            return downloadMediaMessage(msg, options);
        },

        /**
         * Shim upload ala Baileys: prepareWAMessageMedia() memanggil
         *   upload(filePath, { fileEncSha256B64, mediaType, timeoutMs })
         * dan mengharapkan { mediaUrl, directPath }.
         * Zapo: client.message.upload(bytes, { type, mimetype }) ->
         *   { url, directPath, mediaKey, fileSha256, fileEncSha256, fileLength, mediaKeyTimestamp }.
         * Kita simpan hasil lengkap di WeakMap agar relayMessage bisa memakai
         * field media yang benar (bukan cuma URL).
         */
        waUploadToServer: async (filePath, opts = {}) => {
            const fs = require('node:fs/promises');
            const bytes = Buffer.isBuffer(filePath) || filePath instanceof Uint8Array
                ? filePath
                : await fs.readFile(filePath);
            const type = opts.mediaType || 'document';
            const mimeByType = {
                image: 'image/jpeg', video: 'video/mp4', audio: 'audio/ogg',
                document: 'application/octet-stream', sticker: 'image/webp',
            };
            const result = await client.message.upload(bytes, {
                type,
                mimetype: opts.mimetype || mimeByType[type] || 'application/octet-stream',
            });
            // Simpan descriptor untuk dipakai relayMessage (lihat _uploadCache)
            sock._uploadCache.set(String(opts.fileEncSha256B64 || ''), result);
            while (sock._uploadCache.size > 200) sock._uploadCache.delete(sock._uploadCache.keys().next().value);
            return {
                mediaUrl: result.url,
                directPath: result.directPath,
                mediaKey: result.mediaKey,
                fileSha256: result.fileSha256,
                fileEncSha256: result.fileEncSha256,
                fileLength: result.fileLength,
                mediaKeyTimestamp: result.mediaKeyTimestamp,
                mimetype: result.mimetype || opts.mimetype,
            };
        },
        _uploadCache: new Map(),
    };

    // Teruskan event zapo -> event Baileys
    const FORWARD = ['message', 'connection', 'auth_qr', 'group', 'call', 'message_addon', 'message_protocol', 'presence', 'chatstate', 'picture', 'receipt',
        ...PASSTHROUGH_EVENTS];
    const bound = [];
    for (const name of FORWARD) {
        const fn = (payload) => {
            for (const [evt, data] of translateEvent(name, payload, { sessionId })) {
                ev.emit(evt, data);
            }
        };
        client.on(name, fn);
        bound.push([name, fn]);
    }
    sock._unbind = () => {
        try { client.off('message_send', onOutgoing); } catch {}
        for (const [n, f] of bound) { try { client.off(n, f); } catch {} }
    };

    /** API langsung untuk plugin: kirim stiker bersuara tanpa magic content type. */
    sock.sendAudioSticker = async (jid, content, quoted = null) => {
        const prepared = await resolveMediaUrls(content);
        return await sendAudioSticker(client, jid, prepared, { ...(quoted ? { quoted } : {}) });
    };

    return sock;
}

/* ───────────────────────────── SESSION MIGRATION ───────────────────────────── */

/**
 * Migrasi auth Baileys (folder multi-file) -> sqlite zapo tanpa pairing ulang.
 * Memakai wa-store-migrate. Ditulis ke file dbPath yang dipakai createZapoStore.
 *
 * CATATAN: ini hanya konversi auth/signal. Perlu dijalankan sekali, dengan bot
 *         dalam keadaan STOP, sebelum start/restart bot.
 */
async function migrateBaileysSessionToZapo({ authDir, dbPath, sessionId = 'main' }) {
    const fs = require('node:fs/promises');
    const { createStore } = require('zapo-js');
    const { createSqliteStore } = require('@zapo-js/store-sqlite');
    const { migrate, bufferJsonReviver } = require('wa-store-migrate');

    const readJson = async (p) => {
        try { return JSON.parse(await fs.readFile(p, 'utf8'), bufferJsonReviver); }
        catch { return null; }
    };

    const creds = await readJson(path.join(authDir, 'creds.json'));
    if (!creds) throw new Error('creds.json tidak ditemukan di ' + authDir);

    // Pola nama file multi-file Baileys: <type>-<id>.json
    // fixFileName: ':' -> '-', '/' -> '__'  (dibalik di sini)
    const keys = {};
    for (const f of await fs.readdir(authDir)) {
        if (f === 'creds.json') continue;
        const m = /^([a-z-]+)-(.+)\.json$/i.exec(f);
        if (!m) continue;
        const id = m[2].replace(/__/g, '/').replace(/-/g, ':');
        const value = await readJson(path.join(authDir, f));
        if (value == null) continue;
        (keys[m[1]] ??= {})[id] = value;
    }

    const { data: zapoData, losses } = migrate({ from: 'baileys', to: 'zapo', data: { creds, keys } });

    // Tulis ke store sqlite zapo (resep resmi wa-store-migrate)
    const store = createStore({
        backends: { sqlite: createSqliteStore({ path: dbPath, driver: 'auto' }) },
        providers: {
            auth: 'sqlite', signal: 'sqlite', preKey: 'sqlite', session: 'sqlite',
            identity: 'sqlite', senderKey: 'sqlite', appState: 'sqlite',
            messages: 'sqlite', threads: 'sqlite', contacts: 'sqlite', privacyToken: 'sqlite',
        },
    });
    const s = store.session(sessionId);
    if (zapoData.credentials) await s.auth.save(zapoData.credentials);
    for (const k of zapoData.preKeys ?? []) await s.preKey.putPreKey(k);
    if (zapoData.identities?.length) {
        await s.identity.setRemoteIdentities(zapoData.identities.map((i) => ({
            address: i.address, identityKey: i.identityKey,
        })));
    }
    if (zapoData.sessions) {
        await s.session.setSessionsBatch(zapoData.sessions.map((x) => ({
            address: x.address, session: x.record,
        })));
    }
    for (const sk of zapoData.senderKeys ?? []) await s.senderKey.upsertSenderKey(sk.record);
    if (zapoData.appState?.keys?.length) await s.appState.upsertSyncKeys(zapoData.appState.keys);
    if (zapoData.privacyTokens?.length) await s.privacyToken.upsertBatch(zapoData.privacyTokens);
    if (typeof store.destroy === 'function') await store.destroy();

    return { authDir, dbPath, sessionId, losses, keyTypes: Object.keys(keys) };
}

module.exports = {
    createZapoStore,
    translateEvent,
    translateContent,
    buildSock,
    sendAudioSticker,
    migrateBaileysSessionToZapo,
    toJid,
    withButtonBotNode,
    WA_VERSION,
    FATAL_REASONS,
};
