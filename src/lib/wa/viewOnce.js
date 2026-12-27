/**
 * VIEW-ONCE / RVO — satu tempat untuk membuka media "sekali lihat".
 *
 * WhatsApp membungkus media view-once dengan beberapa varian:
 *   viewOnceMessage, viewOnceMessageV2, viewOnceMessageV2Extension,
 *   futureProofMessage (serta flag `viewOnce` di sub-media).
 * zapo-js hanya membuka dua varian pertama; helper ini menutup sisanya agar
 * fitur RVO tetap jalan setelah update WhatsApp.
 */
'use strict';

const path = require('node:path');
const { unwrapMessage } = require('./waCompat');
const { downloadMessageBuffer } = require('./mediaDownload');
const { logInfo, logWarn } = require('../core/logger');

const FIELDS = {
    imageMessage: 'image',
    videoMessage: 'video',
    ptvMessage: 'ptv',
    audioMessage: 'audio',
    documentMessage: 'document',
    stickerMessage: 'sticker'
};

const WRAPPERS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'futureProofMessage'];

function isViewOnce(message) {
    if (!message || typeof message !== 'object') return false;
    if (WRAPPERS.some((key) => message[key])) return true;
    const inner = unwrapMessage(message);
    return Object.keys(FIELDS).some((field) => inner?.[field]?.viewOnce === true);
}

function mediaInfo(message) {
    const inner = unwrapMessage(message);
    for (const [field, kind] of Object.entries(FIELDS)) {
        const media = inner?.[field];
        if (!media) continue;
        return {
            message: inner,
            field,
            media,
            kind: field === 'audioMessage' ? (media.ptt ? 'voice' : 'audio') : kind,
            viewOnce: isViewOnce(message) || media.viewOnce === true
        };
    }
    return { message: inner, field: null, media: null, kind: null, viewOnce: isViewOnce(message) };
}

/**
 * Media hanya bisa diunduh bila directPath + mediaKey ada. Quoted view-once
 * dari WhatsApp sering berisi field media tanpa dua kunci ini (di-redact),
 * jadi pengecekan field saja tidak cukup.
 */
function isDownloadableMedia(source) {
    const info = mediaInfo(source?.message || source || null);
    const key = info.media?.mediaKey;
    return Boolean(
        info.field &&
        info.media?.directPath &&
        key &&
        (key instanceof Uint8Array || Buffer.isBuffer(key))
    );
}

/** Unduh media dari pesan penuh / WAMessage / hasil unwrap. */
async function downloadMedia(messageOrQuoted) {
    const source = messageOrQuoted?.message || messageOrQuoted;
    const info = mediaInfo(source);
    if (!info.field) {
        const e = new Error('Pesan yang dibalas bukan media view-once.');
        e.code = 'NO_VIEW_ONCE_MEDIA';
        throw e;
    }
    const buffer = await downloadMessageBuffer(info.message);
    return { ...info, buffer };
}

/** Kirim media hasil bukaan ke target dengan tipe yang sama. */
async function sendMedia(sock, target, info, { caption = '', quoted = null } = {}) {
    const options = quoted ? { quoted } : {};
    const media = info.media || {};
    const mimetype = media.mimetype || '';
    const cap = String(caption || '');

    if (info.kind === 'image') {
        return sock.sendMessage(target, { image: info.buffer, caption: cap, mimetype: mimetype || 'image/jpeg' }, options);
    }
    if (info.kind === 'video' || info.kind === 'ptv') {
        return sock.sendMessage(target, {
            video: info.buffer,
            caption: cap,
            mimetype: mimetype || 'video/mp4',
            ...(info.kind === 'ptv' ? { ptv: true } : {})
        }, options);
    }
    if (info.kind === 'voice' || info.kind === 'audio') {
        return sock.sendMessage(target, {
            audio: info.buffer,
            ptt: info.kind === 'voice',
            mimetype: mimetype || 'audio/ogg; codecs=opus'
        }, options);
    }
    if (info.kind === 'document') {
        return sock.sendMessage(target, {
            document: info.buffer,
            fileName: media.fileName || 'view-once',
            mimetype: mimetype || 'application/octet-stream',
            caption: cap
        }, options);
    }
    if (info.kind === 'sticker') {
        return sock.sendMessage(target, { sticker: info.buffer }, options);
    }
    throw new Error('Tipe media view-once tidak didukung.');
}

/* ───────── PATCH RESEND PLACEHOLDER VIEW-ONCE (zapo) ─────────
 * zapo sengaja melewati permintaan resend untuk placeholder
 * `view_once_unavailable_fanout`, sehingga media view-once di grup besar tidak
 * pernah sampai ke sesi bot. Kita paksa enqueue PLACEHOLDER_MESSAGE_RESEND
 * dengan menyamarkan subtype/kind sementara agar pengecekan skip tidak jalan,
 * lalu memulihkannya. Bila primary tidak bisa mengirim ulang, zapo hanya
 * mencatat kegagalan dan RVO tetap memberi placeholder seperti biasa.
 */
const RVO_PATCH_FLAG = '__manzxyViewOnceResend';

function loadRetryCoordinator() {
    try {
        const zapoRoot = path.dirname(require.resolve('zapo-js'));
        return require(path.join(zapoRoot, 'client', 'coordinators', 'WaRetryCoordinator.js')).WaRetryCoordinator || null;
    } catch (err) {
        logWarn('RVO', `patch resend tidak tersedia: ${err.message}`);
        return null;
    }
}

function findUnavailableNode(node) {
    if (!Array.isArray(node?.content)) return null;
    return node.content.find((c) => c && c.tag === 'unavailable') || null;
}

function applyViewOnceResendPatch() {
    const Coordinator = loadRetryCoordinator();
    if (!Coordinator?.prototype) return false;
    const protoRef = Coordinator.prototype;
    if (protoRef[RVO_PATCH_FLAG]) return true;
    const original = protoRef.enqueuePlaceholderResend;
    if (typeof original !== 'function') return false;

    protoRef[RVO_PATCH_FLAG] = true;
    protoRef.enqueuePlaceholderResend = function enqueuePlaceholderResend(context) {
        const root = context?.messageNode;
        const unavailable = findUnavailableNode(root);
        const rootSubtype = root?.attrs?.subtype;
        const nodeType = unavailable?.attrs?.type;
        const childSubtype = unavailable?.attrs?.subtype;
        const isViewOnce = nodeType === 'view_once'
            || (typeof rootSubtype === 'string' && rootSubtype.startsWith('view_once'));

        if (!isViewOnce) return original.call(this, context);

        try {
            if (root?.attrs && rootSubtype !== undefined) delete root.attrs.subtype;
            if (unavailable?.attrs) {
                unavailable.attrs.type = 'manzxy_retry';
                if (unavailable.attrs.subtype !== undefined) delete unavailable.attrs.subtype;
            }
            const queued = original.call(this, context);
            logInfo('RVO', `placeholder view-once ${context?.stanzaId || ''} diminta ulang ke primary (queued=${queued === true})`);
            return queued;
        } finally {
            if (root?.attrs && rootSubtype !== undefined) root.attrs.subtype = rootSubtype;
            if (unavailable?.attrs) {
                if (nodeType === undefined) delete unavailable.attrs.type;
                else unavailable.attrs.type = nodeType;
                if (childSubtype !== undefined) unavailable.attrs.subtype = childSubtype;
            }
        }
    };

    return true;
}

module.exports = { FIELDS, WRAPPERS, isViewOnce, mediaInfo, isDownloadableMedia, downloadMedia, sendMedia, applyViewOnceResendPatch };
