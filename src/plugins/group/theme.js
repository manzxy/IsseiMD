/**
 * THEME GRUP - ganti tema / wallpaper chat grup.
 *
 *   .theme <warna/preset>          tema warna solid
 *   .theme reset                   balik ke tema bawaan
 *   .theme <url gambar>            wallpaper dari URL
 *   reply gambar + .theme          wallpaper dari gambar yang dibalas
 *
 * Diadaptasi dari gist Baileys ke proyek ini (zapo-js, CommonJS):
 *  - proto memakai lib/wa/waCompat (zapo), bukan @whiskeysockets/baileys
 *  - sub-message ChatThemeSetting di-encode sendiri (proto zapo belum lengkap),
 *    lalu ditempel sebagai field 30 pada ProtocolMessage lewat patch encode
 *  - tidak ada patch ke node_modules
 *  - upload wallpaper memakai media_conn lewat sock.query
 *
 * Butuh admin grup & bot admin. Hanya di grup.
 */
'use strict';

const { createCipheriv, createHash, createHmac, hkdfSync, randomBytes } = require('crypto');
const { proto } = require('../../lib/wa/waCompat');
const { downloadContentFromMessage } = require('../../lib/wa/mediaDownload');
const { unwrapMessage } = require('../../handler/parser');
const { logInfo, logWarn } = require('../../lib/core/logger');

/* ─────────────── ChatThemeSetting: encoder protobuf sendiri ─────────────── */

const varint = (value) => {
    let v = BigInt(value);
    const out = [];
    while (v > 0x7fn) { out.push(Number(v & 0x7fn) | 0x80); v >>= 7n; }
    out.push(Number(v));
    return Buffer.from(out);
};
const tag = (field, wire) => varint((field << 3) | wire);
const fVarint = (field, value) => Buffer.concat([tag(field, 0), varint(value)]);
const fBytes = (field, buf) => Buffer.concat([tag(field, 2), varint(buf.length), buf]);
const fString = (field, s) => fBytes(field, Buffer.from(String(s), 'utf8'));

function encodeChatTheme(t = {}) {
    const parts = [];
    if (t.settingTimestampMs) parts.push(fVarint(1, t.settingTimestampMs));
    if (t.clearTheme) parts.push(fVarint(2, 1));
    if (t.colorSchemeId) parts.push(fString(3, t.colorSchemeId));

    if (t.solidColor) {
        const s = t.solidColor;
        const inner = [];
        if (s.colorLight) inner.push(fString(1, s.colorLight));
        if (s.colorDark) inner.push(fString(2, s.colorDark));
        if (s.isDoodleEnabled) inner.push(fVarint(3, 1));
        parts.push(fBytes(11, Buffer.concat(inner)));
    }

    if (t.customImage) {
        const c = t.customImage;
        const inner = [];
        if (c.directPath) inner.push(fString(1, c.directPath));
        if (c.mediaKey) inner.push(fBytes(2, Buffer.from(c.mediaKey)));
        if (c.fileEncSha256) inner.push(fBytes(3, Buffer.from(c.fileEncSha256)));
        if (c.fileSha256) inner.push(fBytes(4, Buffer.from(c.fileSha256)));
        if (c.dimLevel) inner.push(fVarint(5, c.dimLevel));
        parts.push(fBytes(13, Buffer.concat(inner)));
    }

    return Buffer.concat(parts);
}

// Tempel field 30 (tag 242) ke ProtocolMessage setelah encode bawaan zapo.
// Proto zapo belum lengkap untuk sub-field warna/wallpaper, jadi kita encode sendiri.
const ProtocolMessage = proto.Message && proto.Message.ProtocolMessage;
if (ProtocolMessage && typeof ProtocolMessage.encode === 'function' && !ProtocolMessage.__chatThemePatched) {
    const original = ProtocolMessage.encode;
    ProtocolMessage.encode = function (m, w) {
        const writer = original.call(this, m, w);
        if (m && m.__chatThemeRaw) {
            writer.uint32(242).bytes(m.__chatThemeRaw);
        }
        return writer;
    };
    ProtocolMessage.__chatThemePatched = true;
}

/* ─────────────── warna ─────────────── */

const COLOR_PRESETS = {
    pink: { hex: 'ff69b4', scheme: 'Pink@Tonal' },
    biru: { hex: '1e90ff', scheme: 'Royal-Blue@Tonal' },
    blue: { hex: '1e90ff', scheme: 'Royal-Blue@Tonal' },
    ungu: { hex: '9b59b6', scheme: 'Amethyst@Tonal' },
    purple: { hex: '9b59b6', scheme: 'Amethyst@Tonal' },
    hitam: { hex: '121212', scheme: 'Dark@Tonal' },
    black: { hex: '121212', scheme: 'Dark@Tonal' },
    hijau: { hex: '2ecc71', scheme: 'Emerald@Tonal' },
    green: { hex: '2ecc71', scheme: 'Emerald@Tonal' },
    merah: { hex: 'e74c3c', scheme: 'Crimson@Tonal' },
    red: { hex: 'e74c3c', scheme: 'Crimson@Tonal' },
    kuning: { hex: 'f1c40f', scheme: 'Amber@Tonal' },
    yellow: { hex: 'f1c40f', scheme: 'Amber@Tonal' },
    oren: { hex: 'e67e22', scheme: 'Amber@Tonal' },
    orange: { hex: 'e67e22', scheme: 'Amber@Tonal' },
    putih: { hex: 'f5f6fa', scheme: 'Light@Tonal' },
    white: { hex: 'f5f6fa', scheme: 'Light@Tonal' }
};

function resolveColor(input) {
    const q = String(input || '').trim().toLowerCase();
    if (COLOR_PRESETS[q]) return COLOR_PRESETS[q];
    const m = /^#?([0-9a-f]{6})$/i.exec(q);
    if (!m) throw new Error('Warna tidak dikenal. Pakai nama preset (pink, biru, hijau...) atau hex (#ff69b4).');
    return { hex: m[1].toLowerCase(), scheme: undefined };
}

/* ─────────────── upload wallpaper ─────────────── */

const WALLPAPER_HKDF_INFO = 'WhatsApp Chat Wallpaper Keys';
const WALLPAPER_UPLOAD_PATH = '/mms/chat-wallpaper-image';
const FALLBACK_MEDIA_HOST = 'mmg.whatsapp.net';

function encryptWallpaper(image) {
    const mediaKey = randomBytes(32);
    const expanded = Buffer.from(hkdfSync('sha256', mediaKey, Buffer.alloc(32), Buffer.from(WALLPAPER_HKDF_INFO), 112));
    const iv = expanded.subarray(0, 16);
    const cipherKey = expanded.subarray(16, 48);
    const macKey = expanded.subarray(48, 80);

    const cipher = createCipheriv('aes-256-cbc', cipherKey, iv);
    const encrypted = Buffer.concat([cipher.update(image), cipher.final()]);
    const mac = createHmac('sha256', macKey).update(Buffer.concat([iv, encrypted])).digest().subarray(0, 10);
    const body = Buffer.concat([encrypted, mac]);

    return {
        body,
        mediaKey,
        fileSha256: createHash('sha256').update(image).digest(),
        fileEncSha256: createHash('sha256').update(body).digest()
    };
}

async function queryMediaConn(sock) {
    const node = {
        tag: 'iq',
        attrs: { to: 's.whatsapp.net', type: 'set', xmlns: 'w:m' },
        content: [{ tag: 'media_conn', attrs: {} }]
    };

    const response = await sock.query(node);
    const content = response?.content ?? response?.node?.content;
    const conn = Array.isArray(content) ? content.find((c) => c.tag === 'media_conn') : undefined;
    const auth = conn?.attrs?.auth;
    if (!conn || !auth) throw new Error('media_conn tidak mengembalikan auth');

    const hosts = Array.isArray(conn.content)
        ? conn.content.filter((c) => c.tag === 'host' && c.attrs?.hostname).map((c) => c.attrs.hostname)
        : [];

    return { auth, hosts: hosts.length ? hosts : [FALLBACK_MEDIA_HOST] };
}

async function uploadWallpaper(sock, image) {
    const { body, mediaKey, fileSha256, fileEncSha256 } = encryptWallpaper(image);
    const { auth, hosts } = await queryMediaConn(sock);
    const token = fileEncSha256.toString('base64url');

    for (const host of hosts) {
        const url = `https://${host}${WALLPAPER_UPLOAD_PATH}/${encodeURIComponent(token)}?auth=${encodeURIComponent(auth)}&token=${encodeURIComponent(token)}`;
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/octet-stream', Origin: 'https://web.whatsapp.com' },
                body
            });
            if (!res.ok) continue;
            const json = await res.json().catch(() => null);
            const directPath = json?.direct_path ?? json?.directPath;
            if (directPath) return { directPath, mediaKey, fileSha256, fileEncSha256 };
        } catch {
            continue;
        }
    }
    throw new Error('Unggah wallpaper gagal di semua host');
}

/* ─────────────── bangun setting ─────────────── */

async function buildThemeSetting(sock, input) {
    const settingTimestampMs = Date.now();

    if (input.type === 'reset') {
        return { setting: { settingTimestampMs, clearTheme: true }, label: 'reset' };
    }

    if (input.type === 'color') {
        const { hex, scheme } = resolveColor(input.color);
        const color = `#${hex}`;
        return {
            setting: {
                settingTimestampMs,
                ...(scheme ? { colorSchemeId: scheme } : {}),
                solidColor: { colorLight: color, colorDark: color, isDoodleEnabled: true }
            },
            label: `warna ${color}`
        };
    }

    let image = input.image;
    if (input.type === 'url') {
        const res = await fetch(input.url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const ct = res.headers.get('content-type') || '';
        if (!/^image\//i.test(ct)) throw new Error('URL bukan gambar');
        image = Buffer.from(await res.arrayBuffer());
    }
    if (!image || !image.byteLength) throw new Error('Gambar kosong');

    const up = await uploadWallpaper(sock, image);
    return {
        setting: {
            settingTimestampMs,
            customImage: {
                directPath: up.directPath,
                mediaKey: up.mediaKey,
                fileEncSha256: up.fileEncSha256,
                fileSha256: up.fileSha256,
                dimLevel: input.dimLevel ?? 0
            }
        },
        label: 'wallpaper gambar'
    };
}

async function setGroupTheme(sock, groupJid, input) {
    if (!String(groupJid).endsWith('@g.us')) throw new Error('Hanya bisa dipakai di grup');
    const { setting, label } = await buildThemeSetting(sock, input);

    const raw = encodeChatTheme(setting);
    const id = '3EB0' + randomBytes(8).toString('hex').toUpperCase();

    const result = await sock.relayMessage(
        groupJid,
        { protocolMessage: { type: 34, __chatThemeRaw: raw } },
        { messageId: id, additionalAttributes: { type: 'media' } }
    );

    return { id: result?.key?.id || id, label };
}

/* ─────────────── parse argumen ─────────────── */

function parseThemeArgs(text = '', image = null) {
    const q = String(text || '').trim();
    if (/^(reset|hapus|clear|default|restore)$/i.test(q)) return { type: 'reset' };
    if (image && image.byteLength > 0 && !q) return { type: 'image', image };
    if (/^https?:\/\/\S+$/i.test(q)) return { type: 'url', url: q };
    if (COLOR_PRESETS[q.toLowerCase()] || /^#?[0-9a-f]{6}$/i.test(q)) return { type: 'color', color: q };
    if (image && image.byteLength > 0) return { type: 'image', image };
    return null;
}

const HELP = [
    '*ᴛᴇᴍᴀ ɢʀᴜᴘ & ᴡᴀʟʟᴘᴀᴘᴇʀ*',
    '',
    '• .theme <warna/preset>   tema warna',
    '• .theme reset           kembali ke bawaan',
    '• reply gambar + .theme  pasang wallpaper',
    '• .theme <url gambar>    wallpaper dari URL',
    '',
    'Preset: pink, biru, ungu, hitam, hijau, merah, kuning, oren, putih',
    '(atau hex apa saja, mis. #ff69b4)'
].join('\n');

module.exports = {
    name: 'Theme Grup',
    command: ['theme', 'wallpaper', 'chattheme'],
    category: 'group',
    group: true,
    admin: true,
    botAdmin: true,
    description: 'Ganti tema atau wallpaper chat grup',
    usage: '.theme <warna> | .theme reset | reply gambar + .theme | .theme <url>',

    async execute(sock, m, { from, text, args, quoted, isOwner, isAdmin, isBotAdmin, reply }) {
        if (!isAdmin && !isOwner) return await reply('Hanya admin grup atau owner yang bisa memakai ini.');
        if (!isBotAdmin) return await reply('Aku harus jadi admin grup untuk mengganti tema.');

        let image = null;
        try {
            const q = quoted?.message;
            const qImg = q && q.imageMessage;
            const cur = unwrapMessage(m.message) || {};
            const curImg = cur.imageMessage;
            const node = qImg || curImg;
            if (node) {
                const stream = await downloadContentFromMessage(node, 'image');
                const chunks = [];
                for await (const c of stream) chunks.push(Buffer.from(c));
                image = Buffer.concat(chunks);
            }
        } catch (err) {
            logWarn('THEME', `gagal unduh gambar: ${err.message}`);
        }

        const input = parseThemeArgs(args.join(' ') || text || '', image);
        if (!input) return await reply(HELP);

        try {
            await reply('Mengganti tema grup...');
            const result = await setGroupTheme(sock, from, input);
            logInfo('THEME', `${from} -> ${result.label}`);
            return await reply(`Tema grup diperbarui: ${result.label}.`);
        } catch (err) {
            logWarn('THEME', err.message);
            return await reply(`Gagal mengganti tema grup: ${err.message}`);
        }
    }
};
