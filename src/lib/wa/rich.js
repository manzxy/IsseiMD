/**
 * RICH — semua pesan "kaya" WhatsApp dalam satu modul (mantan richHelper.js + richHtml.js).
 *
 * BAGIAN 1 — Rich Response (AIRichResponse ala Meta AI): teks, tabel, kode, gambar,
 *            grid gambar, LaTeX, peta, dinamis, content items — dalam satu balon.
 *            Pemakaian: rich.send(sock, jid, [rich.text('hi'), rich.table(rows)], { quoted })
 *
 * BAGIAN 2 — Helper kirim kaya: button (quick/url/copy/list), kartu dokumen, externalAdReply,
 *            carousel, universal button, reply helper (attachRichHelpers dipasang ke sock).
 *            Pemakaian: const { button, attachRichHelpers } = require('./rich');
 */
const {
    generateMessageID,
    generateWAMessageFromContent,
    jidNormalizedUser,
    prepareWAMessageMedia,
    proto,
} = require('./waCompat');
const { randomUUID } = require('node:crypto');
const config = require('../../config');
const { logError, logInfo, logWarn } = require('../core/logger');
const axios = require('axios');
const fs = require('node:fs');
const path = require('node:path');
const messageStore = require('../core/messageStore');
const { attachGuard, hasMedia } = require('./connectionGuard');
const { splitMessage } = require('../core/utils');

/* ═══════════════════ BAGIAN 1: RICH RESPONSE (mantan richHtml.js) ═══════════════════ */

const SUB = proto.AIRichResponseSubMessageType;
const ROOT = proto.AIRichResponseMessageType;
const ALIGN = proto.AIRichResponseInlineImageMetadata?.AIRichResponseImageAlignment || {};
const HIGHLIGHT = proto.AIRichResponseCodeMetadata?.AIRichResponseCodeHighlightType || {};
const META_AI = (() => { try { return proto.ContextInfo.ForwardOrigin.META_AI; } catch { return undefined; } })() ?? 4;
const HTML_PRIMITIVE = 'GenAIaeacdsnwHtmlPrimitive'; // nama internal WA Web, bisa berubah antar versi

const isJid = (v) => typeof v === 'string' && /@(s\.whatsapp\.net|g\.us|lid|c\.us|newsletter|broadcast)$/.test(v);
const cleanJid = (v) => String(v ?? '').trim();

/* ───────────────────────── penyusun submessage ───────────────────────── */

/** Teks bebas. Baris baru dan penanda *tebal* / _miring_ / ```kode``` didukung klien. */
function text(content) {
    return { messageType: SUB.AI_RICH_RESPONSE_TEXT, messageText: String(content ?? '') };
}

/**
 * Tabel.
 * @param {Array<Array<string|number>>} rows
 * @param {{title?: string, headerRows?: number}} opts  headerRows bawaan 1 (baris pertama judul kolom)
 */
function table(rows, opts = {}) {
    const safe = (Array.isArray(rows) ? rows : [])
        .map((r) => (Array.isArray(r) ? r : [r]).map((c) => String(c ?? '')));
    const headerRows = Number.isInteger(opts.headerRows) ? opts.headerRows : 1;

    return {
        messageType: SUB.AI_RICH_RESPONSE_TABLE,
        tableMetadata: {
            ...(opts.title ? { title: String(opts.title) } : {}),
            rows: safe.map((items, i) => ({ items, isHeading: i < headerRows }))
        }
    };
}

/**
 * Blok kode.
 * @param {string|string[]} code  satu blok, atau beberapa blok berurutan
 * @param {{language?: string, highlight?: string}} opts  highlight: DEFAULT | KEYWORD | METHOD | STRING | NUMBER | COMMENT
 */
function code(code, opts = {}) {
    const blocks = (Array.isArray(code) ? code : [code]).map((c) => ({
        highlightType: HIGHLIGHT[`AI_RICH_RESPONSE_CODE_HIGHLIGHT_${String(opts.highlight || 'DEFAULT').toUpperCase()}`] ?? 0,
        codeContent: String(c ?? '')
    }));

    return {
        messageType: SUB.AI_RICH_RESPONSE_CODE,
        codeMetadata: {
            ...(opts.language ? { codeLanguage: String(opts.language) } : {}),
            codeBlocks: blocks
        }
    };
}

/**
 * Satu gambar sebaris.
 * @param {string} url
 * @param {{alignment?: 'left'|'right'|'center', caption?: string, tapUrl?: string}} opts
 */
function image(url, opts = {}) {
    const map = {
        left: 'AI_RICH_RESPONSE_IMAGE_LAYOUT_LEADING_ALIGNED',
        right: 'AI_RICH_RESPONSE_IMAGE_LAYOUT_TRAILING_ALIGNED',
        center: 'AI_RICH_RESPONSE_IMAGE_LAYOUT_CENTER_ALIGNED'
    };

    return {
        messageType: SUB.AI_RICH_RESPONSE_INLINE_IMAGE,
        imageMetadata: {
            imageUrl: {
                imagePreviewUrl: String(url),
                imageHighResUrl: String(url),
                ...(opts.sourceUrl ? { sourceUrl: String(opts.sourceUrl) } : {})
            },
            ...(opts.caption ? { imageText: String(opts.caption) } : {}),
            alignment: ALIGN[map[opts.alignment] || map.left] ?? 0,
            ...(opts.tapUrl ? { tapLinkUrl: String(opts.tapUrl) } : {})
        }
    };
}

/** Kisi gambar (beberapa gambar sekaligus). */
function gridImages(urls) {
    const list = (Array.isArray(urls) ? urls : [urls])
        .filter(Boolean)
        .map((u) => ({ imagePreviewUrl: String(u), imageHighResUrl: String(u) }));

    return {
        messageType: SUB.AI_RICH_RESPONSE_GRID_IMAGE,
        gridImageMetadata: {
            ...(list[0] ? { gridImageUrl: list[0] } : {}),
            imageUrls: list
        }
    };
}

/**
 * Ekspresi LaTeX — persis seperti Meta AI: teks konteks + ekspresi yang dirender
 * sebagai gambar (url + metrik layout supaya ukurannya pas di klien).
 * @param {string|string[]|Array<{expression: string, url?: string, width?: number, height?: number, fontHeight?: number}>} expressions
 * @param {{text?: string}} opts  teks konteks di sekitar rumus (opsional)
 */
function latex(expressions, opts = {}) {
    const list = (Array.isArray(expressions) ? expressions : [expressions]).map((e) => ({
        latexExpression: String(e?.expression ?? e ?? ''),
        ...(e?.url ? { url: String(e.url) } : {}),
        ...(e?.width ? { width: Number(e.width) } : {}),
        ...(e?.height ? { height: Number(e.height) } : {}),
        ...(e?.fontHeight ? { fontHeight: Number(e.fontHeight) } : {})
    }));

    return {
        messageType: SUB.AI_RICH_RESPONSE_LATEX,
        latexMetadata: {
            ...(opts.text ? { text: String(opts.text) } : {}),
            expressions: list
        }
    };
}

/**
 * Konten dinamis (gambar/GIF animasi) — AI_RICH_RESPONSE_DYNAMIC.
 * Dipakai Meta AI untuk hasil gambar yang beranimasi.
 * @param {string} url  URL gambar/GIF
 * @param {{type?: 'image'|'gif', loopCount?: number, version?: number}} opts
 */
function dynamic(url, opts = {}) {
    const typeMap = {
        image: 'AI_RICH_RESPONSE_DYNAMIC_METADATA_TYPE_IMAGE',
        gif: 'AI_RICH_RESPONSE_DYNAMIC_METADATA_TYPE_GIF'
    };

    return {
        messageType: SUB.AI_RICH_RESPONSE_DYNAMIC,
        dynamicMetadata: {
            type: typeMap[opts.type] ? typeMap[opts.type] : typeMap.image,
            ...(opts.loopCount ? { loopCount: Number(opts.loopCount) } : {}),
            ...(opts.version ? { version: Number(opts.version) } : {}),
            url: String(url)
        }
    };
}

/**
 * Carousel reel — AI_RICH_RESPONSE_CONTENT_ITEMS (tampilan "tonton reel" ala Meta AI).
 * @param {Array<{title?: string, profileIconUrl?: string, thumbnailUrl?: string, videoUrl?: string}>} items
 * @param {{contentType?: 'default'|'carousel'}} opts
 */
function contentItems(items, opts = {}) {
    const list = (Array.isArray(items) ? items : [items]).filter(Boolean).map((it) => ({
        ...(it.title ? { title: String(it.title) } : {}),
        ...(it.profileIconUrl ? { profileIconUrl: String(it.profileIconUrl) } : {}),
        ...(it.thumbnailUrl ? { thumbnailUrl: String(it.thumbnailUrl) } : {}),
        ...(it.videoUrl ? { videoUrl: String(it.videoUrl) } : {})
    }));

    return {
        messageType: SUB.AI_RICH_RESPONSE_CONTENT_ITEMS,
        contentItemsMetadata: {
            itemsMetadata: list.map((it) => ({ reelItem: it })),
            contentType: String(opts.contentType || 'carousel').toUpperCase() === 'CAROUSEL' ? 1 : 0
        }
    };
}

/**
 * Peta dengan penanda titik.
 * @param {number} latitude  titik tengah
 * @param {number} longitude
 * @param {Array<{latitude:number, longitude:number, title?:string, body?:string}>} annotations
 */
function map(latitude, longitude, annotations = [], opts = {}) {
    return {
        messageType: SUB.AI_RICH_RESPONSE_MAP,
        mapMetadata: {
            centerLatitude: Number(latitude),
            centerLongitude: Number(longitude),
            ...(opts.latitudeDelta ? { latitudeDelta: Number(opts.latitudeDelta) } : {}),
            ...(opts.longitudeDelta ? { longitudeDelta: Number(opts.longitudeDelta) } : {}),
            ...(opts.showInfoList !== undefined ? { showInfoList: Boolean(opts.showInfoList) } : {}),
            annotations: annotations.map((a, i) => ({
                annotationNumber: i + 1,
                latitude: Number(a.latitude),
                longitude: Number(a.longitude),
                ...(a.title ? { title: String(a.title) } : {}),
                ...(a.body ? { body: String(a.body) } : {})
            }))
        }
    };
}

/* ───────────────────────── pengiriman ───────────────────────── */

/**
 * Susun objek message untuk `richResponseMessage`.
 * @param {Array|object} parts
 * @param {{contextInfo?: object}} opts
 */
function build(parts, opts = {}) {
    const submessages = (Array.isArray(parts) ? parts : [parts]).filter(Boolean);

    return {
        richResponseMessage: {
            messageType: ROOT.AI_RICH_RESPONSE_TYPE_STANDARD,
            submessages,
            ...(opts.contextInfo ? { contextInfo: opts.contextInfo } : {})
        }
    };
}

/**
 * Kirim pesan rich response.
 * @param {object} sock  socket Baileys
 * @param {string} jid   tujuan
 * @param {Array|object} parts
 * @param {{quoted?: object, contextInfo?: object}} opts
 * @returns {Promise<object>} pesan yang dikirim
 */
async function send(sock, jid, parts, opts = {}) {
    // JID wajib valid: relayMessage memanggil jidDecode(jid) dan akan melempar
    // "Cannot destructure property 'user' of 'jidDecode(...)'" bila jid kosong.
    const target = cleanJid(jid);
    if (!isJid(target)) {
        const err = new Error(`JID tujuan tidak valid: ${JSON.stringify(jid)}. Gunakan from atau m.key.remoteJid.`);
        err.code = 'RICH_BAD_JID';
        throw err;
    }

    const fullMessage = proto.Message.fromObject(build(parts, opts));

    const waMessage = generateWAMessageFromContent(target, fullMessage, {
        userJid: sock.user?.id,
        messageId: generateMessageID(),
        quoted: opts.quoted
    });

    // Pengaman: sebagian versi Baileys membuang tipe pesan yang belum dikenal,
    // sehingga relay berakhir dengan payload kosong tanpa error. Deteksi di sini
    // agar pemanggil bisa jatuh ke teks biasa.
    if (!waMessage.message || !waMessage.message.richResponseMessage) {
        const err = new Error('richResponseMessage tidak didukung versi Baileys ini');
        err.code = 'RICH_UNSUPPORTED';
        throw err;
    }

    await sock.relayMessage(target, waMessage.message, { messageId: waMessage.key.id });
    return waMessage;
}

/**
 * Ubah rich response menjadi teks biasa.
 * Dipakai sebagai cadangan bila perangkat penerima tidak mendukung blok kaya.
 */
function toPlainText(parts) {
    const list = Array.isArray(parts) ? parts : [parts];
    const out = [];

    for (const p of list) {
        if (!p) continue;

        switch (p.messageType) {
            case SUB.AI_RICH_RESPONSE_TEXT:
                out.push(p.messageText || '');
                break;

            case SUB.AI_RICH_RESPONSE_TABLE: {
                const meta = p.tableMetadata || {};
                if (meta.title) out.push(`*${meta.title}*`);
                for (const r of meta.rows || []) {
                    out.push((r.items || []).join(' | '));
                }
                break;
            }

            case SUB.AI_RICH_RESPONSE_CODE:
                for (const b of p.codeMetadata?.codeBlocks || []) {
                    out.push('```\n' + (b.codeContent || '') + '\n```');
                }
                break;

            case SUB.AI_RICH_RESPONSE_INLINE_IMAGE:
                if (p.imageMetadata?.imageUrl?.imagePreviewUrl) out.push(p.imageMetadata.imageUrl.imagePreviewUrl);
                break;

            case SUB.AI_RICH_RESPONSE_GRID_IMAGE:
                for (const u of p.gridImageMetadata?.imageUrls || []) {
                    if (u.imagePreviewUrl) out.push(u.imagePreviewUrl);
                }
                break;

            case SUB.AI_RICH_RESPONSE_LATEX:
                for (const e of p.latexMetadata?.expressions || []) {
                    if (e.latexExpression) out.push(e.latexExpression);
                }
                break;

            case SUB.AI_RICH_RESPONSE_MAP: {
                const m = p.mapMetadata || {};
                if (Number.isFinite(m.centerLatitude)) {
                    out.push(`https://maps.google.com/?q=${m.centerLatitude},${m.centerLongitude}`);
                }
                for (const a of m.annotations || []) {
                    out.push(`📍 ${a.title || 'Titik'}: ${a.latitude},${a.longitude}`);
                }
                break;
            }

            case SUB.AI_RICH_RESPONSE_DYNAMIC:
                if (p.dynamicMetadata?.url) out.push(p.dynamicMetadata.url);
                break;

            case SUB.AI_RICH_RESPONSE_CONTENT_ITEMS:
                for (const it of p.contentItemsMetadata?.itemsMetadata || []) {
                    const reel = it.reelItem || {};
                    out.push(`🎬 ${reel.title || 'Reel'}: ${reel.videoUrl || reel.thumbnailUrl || ''}`);
                }
                break;

            default:
                break;
        }
    }

    return out.filter(Boolean).join('\n\n');
}

/* ─────────────────── richHtml: HTML/CSS/JS di WebView WhatsApp ───────────────────
 * Format internal WhatsApp (GenAI HTML primitive). Tidak terdokumentasi dan bisa
 * berubah: kalau pesan terkirim tapi tidak muncul, format primitive-nya berubah.
 * Selalu siapkan fallback (lihat plugin game/mario.js).
 */

/** HTML penuh (boleh <style> & <script>) -> pesan botForwardedMessage mentah. */
function buildRichHtml(html, { id, url = '', trustedSources = [], botJid = '0@bot', disclaimer } = {}) {
    if (!html || typeof html !== 'string') throw new Error('html wajib string');
    const responseId = id || randomUUID();
    const unified = {
        response_id: responseId,
        sections: [{
            view_model: {
                primitive: { payload: html, url, trusted_sources: trustedSources, __typename: HTML_PRIMITIVE },
                __typename: 'GenAISingleLayoutViewModel'
            }
        }]
    };
    const rich = {
        messageType: 1,
        submessages: [],
        unifiedResponse: { data: Buffer.from(JSON.stringify(unified), 'utf8') },
        contextInfo: {
            isForwarded: true,
            forwardedAiBotMessageInfo: { botJid: String(botJid || '0@bot') },
            forwardOrigin: META_AI
        }
    };
    const out = { botForwardedMessage: { message: { richResponseMessage: rich } } };
    if (disclaimer) out.messageContextInfo = { botMetadata: { messageDisclaimerText: String(disclaimer) } };
    return out;
}

/** Kirim HTML sebagai pesan rich WebView. */
async function sendHtml(sock, jid, html, opts = {}, quoted = null) {
    const target = cleanJid(jid);
    if (!isJid(target)) {
        const err = new Error(`JID tujuan tidak valid: ${JSON.stringify(jid)}. Gunakan m.chat / from.`);
        err.code = 'RICH_BAD_JID';
        throw err;
    }
    const message = buildRichHtml(html, opts);
    const id = generateMessageID();
    await sock.relayMessage(target, message, { messageId: id, ...(quoted ? { quoted } : {}) });
    return { key: { remoteJid: target, fromMe: true, id } };
}




/* ═══════════════════ BAGIAN 2: HELPER KIRIM KAYA (mantan richHelper.js) ═══════════════════ */

const sentIds = new Map();
function rememberSent(id) {
    if (!id) return;
    sentIds.delete(id);
    sentIds.set(id, Date.now() + 120000);
    while (sentIds.size > 3000) sentIds.delete(sentIds.keys().next().value);
}

/* ───────────────────────── HELPER TOMBOL (NATIVE FLOW zapo) ─────────────────────────
 * Semua tombol native-flow yang dikenal WhatsApp / zapo-js. Tiap helper menghasilkan
 * { name, buttonParamsJson } yang siap dimasukkan ke nativeFlowMessage.buttons[].
 *
 *   const { button } = require('../../lib/wa/rich');
 *   button.quick('Menu', '.menu')
 *   button.url('Web', 'https://..')
 *   button.copy('Salin', 'KODE')
 *   button.list('Pilih', [{ title:'Menu', rows:[{ title:'Home', id:'.menu' }] }])
 *
 * CATATAN addon (zapo resolveNativeFlowAddonKind): tombol PERTAMA menentukan node biz:
 *   payment_info → 'payment_info', review_and_pay → 'order_details',
 *   form_message → 'form_message', selainnya → 'interactive'.
 * Jadi jangan campur payment/form dengan tombol biasa dalam satu pesan.
 */
const btn = (name, params) => ({ name, buttonParamsJson: JSON.stringify(params && typeof params === 'object' ? params : {}) });
/** WhatsApp membatasi teks tombol ±25 karakter; lebihan membuat native-flow ditolak. */
const clip = (s, n = 25) => { const v = String(s ?? ''); return v.length > n ? `${v.slice(0, n - 1)}…` : v; };
const MAX_BUTTONS = 3;                  // batas aman native-flow WhatsApp (WPPConnect: 1–3)
const MAX_BUTTONS_MEDIA = 2;            // WA-JS: pesan dengan media header maksimal 2 tombol native
const ACTION_BUTTONS = new Set(['cta_url', 'cta_call']);   // tidak boleh dicampur tombol balasan
const REPLY_BUTTONS = new Set(['quick_reply']);
const money = (n) => ({ value: Math.round((Number(n) || 0) * 100), offset: 100 });
const pixSettings = (pix) => pix?.key ? [{
    type: 'pix_static_code',
    pix_static_code: {
        merchant_name: String(pix.merchantName || 'Merchant'),
        key: String(pix.key),
        key_type: String(pix.keyType || 'EMAIL')
    }
}] : undefined;
const ADDON_FIRST = new Set(['payment_info', 'review_and_pay', 'form_message']);

/** Batasi tombol native per kartu/pesan: keluarga tombol pertama dipertahankan
 *  (WA menolak campuran tombol aksi dengan balasan), lalu dipotong sesuai batas. */
function capNativeButtons(list, limit) {
    let out = list;
    const hasAction = out.some((b) => ACTION_BUTTONS.has(b.name));
    const hasReply = out.some((b) => REPLY_BUTTONS.has(b.name));
    if (hasAction && hasReply) {
        const firstIsAction = ACTION_BUTTONS.has(out[0]?.name);
        out = out.filter((b) => ACTION_BUTTONS.has(b.name) === firstIsAction);
    }
    return out.slice(0, limit);
}

/** Normalisasi section native-flow (single_select / multi_select). */
function buildSections(sections) {
    return (Array.isArray(sections) ? sections : []).flatMap((s) => {
        const rows = (Array.isArray(s?.rows) ? s.rows : []).map((r) => ({
            ...(r?.header ? { header: clip(r.header, 24) } : {}),
            title: clip(r?.title ?? r?.text ?? r?.id ?? 'Menu', 24),
            description: clip(r?.description ?? '', 72),
            id: String(r?.id ?? r?.title ?? 'menu'),
        }));
        // WhatsApp membatasi ±10 baris per section dan bisa menolak SELURUH
        // pesan bila terlampaui → pecah otomatis, judul section diberi nomor.
        const out = [];
        for (let i = 0; i < rows.length; i += 10) {
            out.push({
                title: clip(i ? `${s?.title || 'Pilihan'} ${i / 10 + 1}` : (s?.title || ' '), 24),
                ...(i === 0 && s?.highlight_label ? { highlight_label: clip(s.highlight_label, 24) } : {}),
                rows: rows.slice(i, i + 10),
            });
        }
        return out;
    });
}

/** Normalisasi tombol native-flow sebelum dikirim ke zapo. */
function normalizeButtons(list = []) {
    const out = [];
    const seen = new Set();
    for (const b of (Array.isArray(list) ? list : [])) {
        if (!b || typeof b !== 'object') continue;
        const name = String(b.name || '').trim();
        if (!name) continue;
        let params = b.buttonParamsJson;
        if (typeof params !== 'string') {
            try { params = JSON.stringify(params && typeof params === 'object' ? params : {}); } catch { continue; }
        }
        if (!params) params = '{}';
        let parsed;
        try { parsed = JSON.parse(params); } catch { continue; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
        const key = `${name}|${params}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ name, buttonParamsJson: params });
    }
    const special = out.filter((b) => ADDON_FIRST.has(b.name));
    const normal = out.filter((b) => !ADDON_FIRST.has(b.name));
    return [...special, ...normal];
}

const button = {
    /** Balas cepat: kirim `id` sebagai perintah saat diklik. */
    quick: (text, id) => btn('quick_reply', { display_text: clip(text), id: String(id) }),
    /** Buka URL (merchant_url + opsional webview). */
    url: (text, url, webview = false) => btn('cta_url', {
        display_text: clip(text), url: String(url), merchant_url: String(url),
        ...(webview ? { webview_interaction: true } : {})
    }),
    /** Salin kode ke clipboard. */
    copy: (text, code) => btn('cta_copy', { display_text: clip(text), copy_code: String(code) }),
    /** Dropdown pilihan (single_select). sections = [{ title, rows:[{header,title,description,id}] }]. */
    list: (title, sections) => btn('single_select', {
        title: clip(title),
        sections: buildSections(sections),
    }),
    /** Ajakan telepon. */
    call: (text, phone) => btn('cta_call', { display_text: clip(text), phone_number: String(phone) }),
    /** Simpan kontak (vCard). */
    contact: (text, name, phone) => btn('cta_save_contact', {
        display_text: clip(text), name: String(name), phone_number: String(phone)
    }),
    /** Bagikan nomor telepon pengguna (butuh akun Bisnis). */
    sharePhone: (text = 'Bagikan Nomor') => btn('share_phone_number', { display_text: clip(text) }),
    /** Buka katalog bisnis. businessPhone opsional → business_phone_number. */
    catalog: (text = 'Lihat Katalog', businessPhone) => btn('cta_catalog', {
        display_text: clip(text),
        ...(businessPhone ? { business_phone_number: String(businessPhone) } : {})
    }),
    /** Ingatkan (CTA reminder). */
    reminder: (text, id) => btn('cta_reminder', { display_text: clip(text), ...(id ? { id: String(id) } : {}) }),
    /** Batalkan pengingat. */
    cancelReminder: (text, id) => btn('cta_cancel_reminder', { display_text: clip(text), ...(id ? { id: String(id) } : {}) }),
    /** Minta lokasi pengguna. */
    location: (text = 'Kirim Lokasi') => btn('send_location', { display_text: clip(text) }),
    /** Form alamat/lokasi. */
    address: (text = 'Isi Alamat') => btn('address_message', { display_text: clip(text), id: 'address' }),
    /** Buka webview di dalam WhatsApp: cta_url dengan webview_interaction. */
    webview: (text, url) => btn('cta_url', {
        display_text: clip(text), url: String(url), merchant_url: String(url), webview_interaction: true
    }),
    /** Kartu PIX statis (addon payment_info — wajib tombol pertama). */
    paymentInfo: (currency = 'IDR', amount = 0, opts = {}) => btn('payment_info', {
        currency: String(currency),
        total_amount: money(amount),
        reference_id: String(opts.referenceId || `PAY${Date.now()}`),
        type: String(opts.type || 'physical-goods'),
        order: {
            status: 'pending',
            subtotal: money(amount),
            order_type: 'ORDER',
            items: [{ name: String(opts.itemName || 'Pembayaran'), amount: money(amount), quantity: 1, sale_amount: money(amount) }]
        },
        ...(pixSettings(opts.pix) ? { payment_settings: pixSettings(opts.pix) } : {}),
        share_payment_status: false,
        is_soft_deleted: false,
        referral: 'chat_attachment',
        ...(opts.displayText ? { display_text: String(opts.displayText) } : {})
    }),
    /** Kartu cobrança / order checkout (addon order_details — wajib tombol pertama). */
    reviewAndPay: (currency = 'IDR', amount = 0, orderId = '', opts = {}) => btn('review_and_pay', {
        currency: String(currency),
        reference_id: String(orderId || `ORDER-${Date.now()}`),
        type: String(opts.type || 'physical-goods'),
        total_amount: money(amount),
        ...(pixSettings(opts.pix) ? { payment_settings: pixSettings(opts.pix) } : {}),
        order: {
            status: 'payment_requested',
            subtotal: money(amount),
            order_type: 'ORDER',
            items: [{ name: String(opts.itemName || 'Pembayaran'), amount: money(amount), quantity: 1, isCustomItem: true, isQuantitySet: true }]
        },
        ...(opts.note ? { additional_note: String(opts.note) } : {})
    }),
    /** Form input (addon form_message — jadikan tombol pertama). */
    form: (name, title, fields) => btn('form_message', {
        name: String(name), title: String(title),
        fields: fields || [],
        submit_text: 'Kirim'
    }),
    /** WhatsApp Flow. flowId = ID flow dari Flow Manager; extra boleh override field lain. */
    flow: (text, flowId, extra = {}) => btn('flow', {
        flow_message_version: '3',
        flow_token: String(extra.flow_token || `FLOW-${Date.now()}`),
        flow_id: String(flowId),
        flow_cta: clip(text),
        flow_action: String(extra.flow_action || 'navigate'),
        flow_action_payload: extra.flow_action_payload || {
            screen: String(extra.screen || 'WELCOME'),
            data: extra.data || {},
        },
        display_text: clip(text),
        ...extra,
    }),
    /** Detail pesanan (addon order_details). */
    orderDetails: (orderId, extra = {}) => btn('order_details', {
        order_id: String(orderId), ...extra
    }),
    /** Minta pembayaran. */
    requestPayment: (text, amount, currency = 'IDR') => btn('request_payment', {
        display_text: clip(text), amount: Number(amount) || 0, currency: String(currency)
    }),
    /** Kirim pembayaran. */
    sendPayment: (text, amount, currency = 'IDR') => btn('send_payment', {
        display_text: clip(text), amount: Number(amount) || 0, currency: String(currency)
    }),
    /** Pengingat pembayaran. */
    paymentReminder: (text, id) => btn('payment_reminder', {
        display_text: clip(text), ...(id ? { id: String(id) } : {})
    }),
    /** Lihat/detail produk. */
    product: (text, productId) => btn('product', {
        display_text: clip(text), product_id: String(productId)
    }),
    /** Pilih beberapa opsi (multi select). */
    multiSelect: (title, sections) => btn('multi_select', { title: clip(title), sections: buildSections(sections) }),
    /** Undang ke grup. */
    groupInvite: (text = 'Undang ke Grup') => btn('group_invite', { display_text: clip(text) }),
    /** Tombol native-flow mentah (escape hatch untuk nama baru). */
    raw: btn,
};

/** Ubah daftar tombol menjadi teks biasa (cadangan jika tombol gagal dikirim). */
function buttonsToText(buttons = []) {
    const lines = [];
    buttons.forEach((btn) => {
        let p = {};
        try { p = JSON.parse(btn.buttonParamsJson || '{}'); } catch {}
        if (btn.name === 'single_select') {
            (p.sections || []).forEach((s) => (s.rows || []).forEach((r) => lines.push(`▫️ ${r.title}${r.id ? `  ➜  ${r.id}` : ''}`)));
        } else if (btn.name === 'quick_reply') lines.push(`▫️ ${p.display_text}  ➜  ${p.id}`);
        else if (btn.name === 'cta_url') lines.push(`🔗 ${p.display_text}: ${p.url}`);
        else if (btn.name === 'cta_copy') lines.push(`📋 ${p.display_text}: ${p.copy_code}`);
        else if (btn.name === 'cta_call') lines.push(`📞 ${p.display_text}: ${p.phone_number}`);
        else if (btn.name === 'cta_save_contact') lines.push(`👤 ${p.display_text}: ${p.name} (${p.phone_number})`);
        else if (btn.name === 'share_phone_number') lines.push(`📱 ${p.display_text || 'Bagikan Nomor'}`);
        else if (btn.name === 'cta_catalog') lines.push(`🛍️ ${p.display_text || 'Lihat Katalog'}`);
        else if (btn.name === 'cta_reminder') lines.push(`⏰ ${p.display_text}${p.id ? `  ➜  ${p.id}` : ''}`);
        else if (btn.name === 'cta_cancel_reminder') lines.push(`⏰ ${p.display_text || 'Batalkan pengingat'}`);
        else if (btn.name === 'send_location') lines.push(`📍 ${p.display_text || 'Kirim Lokasi'}`);
        else if (btn.name === 'address_message') lines.push(`📍 ${p.display_text || 'Isi Alamat'}`);
        else if (btn.name === 'open_webview') lines.push(`🌐 ${p.title || p.link?.url || 'Buka'}`);
        else if (btn.name === 'payment_info') lines.push(`💳 Bayar ${p.currency} ${((p.total_amount?.value || 0) / (p.total_amount?.offset || 100)).toLocaleString('id-ID')}`);
        else if (btn.name === 'review_and_pay') lines.push(`💳 Review & Bayar ${p.currency} ${((p.total_amount?.value || 0) / (p.total_amount?.offset || 100)).toLocaleString('id-ID')}`);
        else if (btn.name === 'form_message') lines.push(`📝 ${p.title || 'Form'}`);
        else if (btn.name === 'flow') lines.push(`🔀 ${p.display_text || 'Buka Flow'}`);
        else if (btn.name === 'order_details') lines.push(`🧾 Detail pesanan ${p.order_id || ''}`.trim());
        else if (btn.name === 'request_payment') lines.push(`💰 Minta bayar ${p.currency} ${p.amount}`);
        else if (btn.name === 'send_payment') lines.push(`💸 Kirim bayar ${p.currency} ${p.amount}`);
        else if (btn.name === 'payment_reminder') lines.push(`⏰ ${p.display_text || 'Pengingat bayar'}`);
        else if (btn.name === 'product') lines.push(`🛍️ ${p.display_text || 'Lihat produk'}`);
        else if (btn.name === 'multi_select') {
            (p.sections || []).forEach((s) => (s.rows || []).forEach((r) => lines.push(`▫️ ${r.title}${r.id ? `  ➜  ${r.id}` : ''}`)));
        } else if (btn.name === 'group_invite') lines.push(`👥 ${p.display_text || 'Undang ke Grup'}`);
        else if (p.display_text) lines.push(`▫️ ${p.display_text}`);
    });
    return lines.join('\n');
}

/**
 * Teks pengganti saat tombol gagal dikirim / tidak tampil. Susunan tetap:
 *   judul → isi → "Pilih salah satu" (satu pilihan per baris) → cara pakai → footer
 */
function composeButtonFallback(content = {}, buttons = []) {
    const parts = [];
    if (content.title) parts.push(`*${content.title}*`);
    if (content.body && String(content.body).trim()) parts.push(String(content.body).trim());
    const pilihan = buttonsToText(buttons);
    if (pilihan) {
        parts.push(`*Pilih salah satu:*\n${pilihan}`);
        parts.push('_Tombol tidak tampil di WhatsApp kamu. Ketik perintah di sebelah kanan tanda ➜ untuk memilih._');
    }
    parts.push(`_${content.footer || config.footerText}_`);
    return parts.join('\n\n').trim();
}

/** Upload media dengan aman: gagal upload TIDAK menggagalkan seluruh pesan. */
async function safeMedia(sock, content) {
    if (sock.mediaOk && !sock.mediaOk() && (content.image || content.video)) return { media: {}, has: false };     // media sedang pulih → jangan coba upload
    try {
        if (content.image) return { media: await prepareWAMessageMedia({ image: content.image }, { upload: sock.waUploadToServer }), has: true };
        if (content.video) return { media: await prepareWAMessageMedia({ video: content.video }, { upload: sock.waUploadToServer }), has: true };
    } catch (err) {
        logWarn('MEDIA', `Upload header gagal, kirim tanpa gambar: ${err.message}`);
        sock.reportMediaFailure?.(err);          // upload "keracunan" → socket disambung ulang otomatis
    }
    return { media: {}, has: false };
}

/* ───────────── externalAdReply (kartu kecil di atas pesan) ─────────────
 * Dikirim sebagai contextInfo.externalAdReply pada pesan teks biasa → tampil di WhatsApp biasa,
 * WhatsApp Bisnis, dan clone (tanpa node khusus). Thumbnail diunduh sekali lalu disimpan sebagai
 * buffer (`thumbnail`) supaya tetap muncul di klien yang tidak mau memuat `thumbnailUrl`.
 */
const thumbCache = new Map();        // url -> { buf, until }
const THUMB_OK_MS = 6 * 3600 * 1000, THUMB_FAIL_MS = 5 * 60 * 1000;
const BUILTIN_THUMB_URL = 'https://lunara.softbotz.my.id/f/IoiSOS6jIVV4.jpeg';

/**
 * Thumbnail KECIL untuk disematkan di pesan (maks ±300px, JPEG ≤ 40 KB).
 * Penting: thumbnail besar (mis. 800x450 ratusan KB) membuat kartu TIDAK tampil di WhatsApp orang lain;
 * karena itu gambar selalu diperkecil dulu, dan bila gagal diperkecil buffer dibuang (hanya thumbnailUrl yang dikirim).
 */
const MAX_THUMB_BYTES = 40 * 1024;

async function shrink(buf) {
    let sharp = null;
    try { sharp = require('sharp'); } catch { return buf.length <= MAX_THUMB_BYTES ? buf : null; }
    for (const [size, quality] of [[300, 70], [240, 55], [160, 45]]) {
        try {
            const out = await sharp(buf).resize({ width: size, height: size, fit: 'cover' }).jpeg({ quality, mozjpeg: true }).toBuffer();
            if (out.length <= MAX_THUMB_BYTES) return out;
        } catch (err) { logWarn('ADREPLY', `Gagal memperkecil thumbnail: ${err.message}`); return null; }
    }
    return null;
}

const LOCAL_THUMB_READY = path.join(__dirname, '..', '..', '..', 'assets', 'issei-thumb-ad.jpg');
let localThumbCache;
try { localThumbCache = fs.readFileSync(LOCAL_THUMB_READY); } catch { localThumbCache = undefined; }
if (localThumbCache) {
    const until = Date.now() + THUMB_OK_MS;
    thumbCache.set(BUILTIN_THUMB_URL, { buf: localThumbCache, until });
    thumbCache.set('', { buf: localThumbCache, until });
}
let localThumbPromise = null;
async function getLocalThumb() {
    if (localThumbCache !== undefined) return localThumbCache;
    if (localThumbPromise) return localThumbPromise;
    localThumbPromise = (async () => {
        try {
            const buf = await fs.promises.readFile(path.join(__dirname, '..', '..', '..', 'assets', 'issei-thumb.png'));
            localThumbCache = await shrink(buf);
        } catch (err) {
            logWarn('ADREPLY', `Thumbnail lokal gagal dimuat: ${err.message}`);
            localThumbCache = null;
        }
        return localThumbCache;
    })().finally(() => { localThumbPromise = null; });
    return localThumbPromise;
}

async function fetchThumb(url) {
    if (config.adReply?.inlineThumbnail === false) return null;
    const cacheKey = String(url || '');
    const hit = thumbCache.get(cacheKey);
    if (hit && hit.until > Date.now()) return hit.buf;

    let buf = null;
    const isBuiltin = !cacheKey || cacheKey === BUILTIN_THUMB_URL;
    if (isBuiltin) {
        buf = await getLocalThumb();
    } else {
        try {
            const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 2500, maxContentLength: 3 * 1024 * 1024, maxRedirects: 3 });
            buf = await shrink(Buffer.from(res.data));
        } catch (err) { logWarn('ADREPLY', `Thumbnail gagal diunduh (${err.message}), pakai thumbnail lokal`); }
    }
    if (!buf) buf = await getLocalThumb();
    if (thumbCache.size > 50) thumbCache.delete(thumbCache.keys().next().value);
    thumbCache.set(cacheKey, { buf, until: Date.now() + (buf ? THUMB_OK_MS : THUMB_FAIL_MS) });
    return buf;
}

/** Susun objek externalAdReply dari config.adReply + opsi per-panggilan. */
async function buildAdReply(info = {}) {
    const ad = config.adReply || {};
    const thumbnailUrl = info.thumbnailUrl || ad.thumbnailUrl || config.thumbnailUrl;
    let thumbnail = info.thumbnail ? await shrink(Buffer.from(info.thumbnail)) : await fetchThumb(thumbnailUrl);
    return {
        title: String(info.title || ad.title || config.botName).slice(0, 100),
        body: String(info.body || ad.body || config.footerText).slice(0, 150),
        thumbnailUrl,
        ...(thumbnail ? { thumbnail } : {}),
        sourceUrl: info.sourceUrl || ad.sourceUrl || config.sourceUrl,
        mediaType: 1,
        renderLargerThumbnail: info.renderLargerThumbnail ?? ad.largeThumbnail ?? false,
        showAdAttribution: false
    };
}


/* ───────────── KARTU BALASAN "FORWARD + SALURAN" ─────────────
 * Tampilan: dokumen kecil bergambar (thumbnail, "777 TB • PNG") + teks sebagai caption, ditandai
 * "Diteruskan berkali-kali" + nama saluran (tombol "Lihat saluran") lewat forwardedNewsletterMessageInfo.
 * Dokumen diunggah SEKALI lalu dipakai ulang tiap balasan → balasan cepat dan tidak bergantung pada upload.
 * Isi saluran di config.channel (jid bisa dicek dengan .cekidch).
 */
const MAX_CAPTION = 2800;
const isNewsletter = (jid) => String(jid).endsWith('@newsletter');
const isStatus = (jid) => String(jid) === 'status@broadcast';
const docCache = new WeakMap();      // sock -> { promise, until }

function channelInfo() {
    let saved = null;
    try { saved = require('../data/database').data?.settings?.channel; } catch {}
    const ch = saved?.jid ? saved : (config.channel || {});      // .setch (tersimpan di database) lebih utama dari config.channel
    if (!ch.jid || !String(ch.jid).endsWith('@newsletter')) return null;
    return { newsletterJid: ch.jid, newsletterName: String(ch.name || config.botName).slice(0, 100), serverMessageId: Number(ch.serverMessageId ?? -1) };
}

async function cardContext(extra = {}) {
    const ctx = { forwardingScore: 999, isForwarded: true, ...extra };
    const ch = channelInfo();
    if (ch) ctx.forwardedNewsletterMessageInfo = ch;
    if (config.card?.externalAd) ctx.externalAdReply = await buildAdReply({});
    return ctx;
}

function getFakeDoc(sock) {
    const hit = docCache.get(sock);
    if (hit && hit.until > Date.now()) return hit.promise;
    const card = config.card || {};
    const fileName = card.fileName || config.botName;
    const promise = prepareWAMessageMedia(
        { document: Buffer.from(fileName), mimetype: card.mimetype || 'image/png', fileName },
        { upload: sock.waUploadToServer }
    ).then((r) => r.documentMessage);
    docCache.set(sock, { promise, until: Date.now() + 6 * 3600 * 1000 });
    promise.catch((err) => { docCache.delete(sock); sock.reportMediaFailure?.(err); });
    return promise;
}

function attachRichHelpers(sock) {
    attachGuard(sock);
    sock.getBotJid = () => (sock.user?.id ? jidNormalizedUser(sock.user.id) : '');

    // Catat ID setiap pesan keluar (lihat catatan "sentIds" di atas)
    const origSend = sock.sendMessage.bind(sock);
    const origRelay = sock.relayMessage.bind(sock);
    sock.sendMessage = async (jid, content, options = {}) => {
        const opts = { ...(options || {}) };
        if (!opts.messageId && typeof generateMessageID === 'function') { try { opts.messageId = generateMessageID(); } catch {} }
        rememberSent(opts.messageId);
        let res;
        try { res = await origSend(jid, content, opts); }
        catch (err) { if (hasMedia(content)) sock.reportMediaFailure?.(err); throw err; }
        rememberSent(res?.key?.id);
        if (content?.poll) { messageStore.remember(res); messageStore.markBotPoll(res?.key?.id); }     // agar suara polling bisa didekripsi
        return res;
    };
    sock.relayMessage = async (jid, message, opts = {}) => {
        rememberSent(opts?.messageId);
        return await origRelay(jid, message, opts);
    };
    sock.isOwnSent = (id) => { const e = sentIds.get(id); return Boolean(e && e > Date.now()); };

    /**
     * externalAdReply: teks + kartu kecil (judul, deskripsi, thumbnail, link).
     *   sock.externalAdReply(jid, text, { title, body, thumbnailUrl, sourceUrl, renderLargerThumbnail, mentions }, quoted)
     * Alias: externalAddReply, externallAddReply, sendExternalAdReply.
     */
    sock.externalAdReply = async (jid, text, adInfo = {}, quoted = null) => {
        const { mentions, contextInfo, ...ad } = adInfo || {};
        try {
            return await sock.sendMessage(jid, {
                text: String(text),
                ...(mentions?.length ? { mentions } : {}),
                contextInfo: { ...(contextInfo || {}), externalAdReply: await buildAdReply(ad) }
            }, { quoted });
        } catch (err) {
            logError('ADREPLY', err);
            return await sock.sendMessage(jid, { text: String(text), ...(mentions?.length ? { mentions } : {}) }, { quoted });
        }
    };
    sock.externalAddReply = sock.externalAdReply;
    sock.externallAddReply = sock.externalAdReply;
    sock.sendExternalAdReply = sock.externalAdReply;

    /** Balasan teks polos (tanpa kartu). */
    sock.replyPlain = async (jid, text, quoted = null, options = {}) => await sock.sendMessage(jid, { text: String(text), ...options }, { quoted });

    /**
     * richHtml(jid, html, opts, quoted) — HTML/CSS/JS penuh dirender di WebView WhatsApp.
     *   opts: { id, url, trustedSources, botJid, disclaimer }
     * Contoh: await sock.richHtml(m.chat, '<h1>Halo</h1>', {}, m)
     */
    sock.richHtml = async (jid, html, opts = {}, quoted = null) => {
        const target = cleanJid(jid);
        if (!isJid(target)) {
            const err = new Error(`JID tujuan tidak valid: ${JSON.stringify(jid)}`);
            err.code = 'RICH_BAD_JID';
            throw err;
        }
        const message = buildRichHtml(html, {
            ...(opts || {}),
            botJid: opts?.botJid || sock.getBotJid?.() || '0@bot'
        });
        const id = generateMessageID();
        await sock.relayMessage(target, message, { messageId: id, ...(quoted ? { quoted } : {}) });
        return { key: { remoteJid: target, fromMe: true, id } };
    };

    /**
     * Kartu "forward + saluran" (lihat catatan di atas). Satu pesan; teks ≤ ±2800 karakter.
     *   sock.sendCard(jid, text, { mentions, fileName, thumbnailUrl, contextInfo }, quoted)
     */
    sock.sendCard = async (jid, text, info = {}, quoted = null) => {
        const { mentions, contextInfo, fileName, thumbnailUrl } = info || {};
        const card = config.card || {};
        const [base, thumb] = await Promise.all([
            getFakeDoc(sock),
            fetchThumb(thumbnailUrl || card.thumbnailUrl || config.thumbnailUrl)
        ]);
        const doc = proto.Message.DocumentMessage.create({
            ...base,
            fileName: fileName || card.fileName || config.botName,
            mimetype: card.mimetype || 'image/png',
            fileLength: Math.round(Number(card.sizeTB ?? 777) * 1000 ** 4),
            pageCount: Number(card.pageCount ?? 0),
            ...(thumb ? { jpegThumbnail: thumb } : {}),
            caption: String(text).slice(0, MAX_CAPTION),
            contextInfo: await cardContext({ ...(mentions?.length ? { mentionedJid: mentions } : {}), ...(contextInfo || {}) })
        });
        const msg = generateWAMessageFromContent(jid, { documentMessage: doc }, { quoted: quoted || undefined, userJid: sock.user?.id });
        await sock.relayMessage(jid, msg.message, { messageId: msg.key.id });
        return msg;
    };

    /**
     * Balasan standar bot (config.replyStyle):
     *   'forward' (bawaan) → kartu dokumen + forward + saluran  •  'ad' → externalAdReply  •  'plain' → teks polos
     * Aman untuk chat pribadi, grup, SALURAN (@newsletter → teks polos) dan STATUS (dialihkan ke chat bot sendiri).
     * Teks panjang dipecah: bagian pertama berupa kartu, sisanya teks biasa. Opsi: `noAd: true`, `ad: {...}`.
     */
    sock.reply = async (jid, text, quoted = null, options = {}) => {
        const { noAd, ad, ...rest } = options || {};
        if (isStatus(jid)) { jid = sock.getBotJid(); quoted = null; }
        const style = noAd ? 'plain' : (config.replyStyle || 'forward');
        if (style === 'plain' || isNewsletter(jid) || config.adReply?.enabled === false && style === 'ad') {
            return await sock.replyPlain(jid, text, isNewsletter(jid) ? null : quoted, rest);
        }
        if (style === 'forward') {
            const chunks = splitMessage(String(text), MAX_CAPTION);
            try {
                const first = await sock.sendCard(jid, chunks[0], { ...(ad || {}), mentions: rest.mentions, contextInfo: rest.contextInfo }, quoted);
                for (const extra of chunks.slice(1)) await sock.sendMessage(jid, { text: extra, ...(rest.mentions?.length ? { mentions: rest.mentions } : {}) });
                return first;
            } catch (err) { logWarn('CARD', `Kartu gagal (${err.message}), kirim externalAdReply`); }
        }
        return await sock.externalAdReply(jid, text, { ...(ad || {}), mentions: rest.mentions, contextInfo: rest.contextInfo }, quoted);
    };

    /** POLLING: sock.sendPoll(jid, 'Judul', ['A', 'B'], { selectableCount: 1 }, quoted) */
    sock.sendPoll = async (jid, name, values = [], opts = {}, quoted = null) => {
        const list = [...new Set(values.map((v) => String(v).trim()).filter(Boolean))].slice(0, 12);
        if (list.length < 2) throw new Error('Polling butuh minimal 2 pilihan');
        return await sock.sendMessage(jid, { poll: { name: String(name).slice(0, 200), values: list, selectableCount: opts.selectableCount ?? 1 } }, { quoted });
    };

    /**
     * UNIVERSAL NATIVE FLOW BUTTON (WA biasa, bisnis, clone).
     * content: { title, subtitle, body, footer, image, video, mentionedJid, fallback }
     */
    /** Fallback kompatibel: 3 quick-reply (buttonsMessage), tanpa tumpukan teks. */
    const COMPAT_LABEL = {
        cta_url: 'Buka Link', cta_copy: 'Salin', cta_call: 'Telepon', cta_save_contact: 'Simpan Kontak',
        cta_catalog: 'Katalog', cta_reminder: 'Ingatkan', cta_cancel_reminder: 'Batalkan',
        share_phone_number: 'Bagikan Nomor', send_location: 'Kirim Lokasi', address_message: 'Isi Alamat',
        open_webview: 'Buka Website', payment_info: 'Bayar', review_and_pay: 'Lihat Order',
        form_message: 'Isi Form', flow: 'Buka Form', order_details: 'Detail Order', request_payment: 'Minta Bayar',
        send_payment: 'Kirim Bayar', payment_reminder: 'Pengingat', product: 'Lihat Produk',
        multi_select: 'Pilih', group_invite: 'Undang Grup',
    };
    /** Isi quick-reply fallback: tombol bisnis dipetakan ke data yang berguna
     *  (URL/kode/telepon) supaya klik tetap berguna di klien WA biasa. */
    const compatPayload = (name, p, label) => {
        if (name === 'cta_url') return String(p.url || p.merchant_url || label);
        if (name === 'cta_copy') return String(p.copy_code || label);
        if (name === 'cta_call' || name === 'cta_save_contact') return String(p.phone_number || label);
        if (name === 'cta_reminder' || name === 'cta_cancel_reminder') return String(p.id || label);
        return String(p.id || label);
    };
    const sendCompatList = async (jid, content, list, quoted) => {
        const sections = [];
        const extras = [];
        for (const b of list) {
            let p = {};
            try { p = JSON.parse(b.buttonParamsJson || '{}'); } catch {}
            if (b.name === 'single_select' || b.name === 'multi_select') {
                for (const s of (Array.isArray(p.sections) ? p.sections : [])) {
                    const rows = (Array.isArray(s?.rows) ? s.rows : []).map((r) => ({
                        rowId: String(r.id ?? r.rowId ?? r.title ?? ''),
                        title: String(r.title ?? r.text ?? r.id ?? '').slice(0, 24),
                        ...(r.description ? { description: String(r.description).slice(0, 72) } : {}),
                    })).filter((r) => r.rowId);
                    if (rows.length) sections.push({ title: String(s.title || '').slice(0, 24), rows });
                }
            } else {
                const label = String(p.display_text || p.title || COMPAT_LABEL[b.name] || b.name).slice(0, 24);
                const payload = compatPayload(b.name, p, label);
                const hint = b.name === 'cta_url' || b.name === 'cta_copy' || b.name === 'cta_call' || b.name === 'cta_save_contact'
                    ? payload : '';
                extras.push({ rowId: payload, title: label, ...(hint ? { description: hint.slice(0, 72) } : {}) });
            }
        }
        const seen = new Set(sections.flatMap((s) => s.rows.map((r) => r.rowId)));
        const extraRows = extras.filter((r) => {
            if (!r.rowId || seen.has(r.rowId)) return false;
            seen.add(r.rowId);
            return true;
        });
        for (let i = 0; i < extraRows.length; i += 10) {
            sections.push({ title: i ? `Aksi ${i / 10 + 1}` : 'Aksi', rows: extraRows.slice(i, i + 10) });
        }
        // WA membatasi 10 baris per section.
        const chunked = [];
        for (const s of sections) {
            for (let i = 0; i < s.rows.length; i += 10) {
                const rows = s.rows.slice(i, i + 10);
                chunked.push({ title: i ? '' : s.title, rows });
            }
        }
        const body = `${content.title ? `*${content.title}*\n\n` : ''}${content.body || ''}`.trim();
        if (!chunked.length) return sock.sendMessage(jid, { text: body }, { quoted });
        return await sendLegacyList(jid, content, {
            title: String(content.buttonText || 'Pilih').slice(0, 20),
            sections: chunked,
        }, quoted);
    };

    /**
     * Daftar pilihan memakai `listMessage` lama. Live-test komunitas
     * (WPPConnect/zapo #355) menunjukkan bentuk ini tampil di Android, iOS,
     * dan WhatsApp Web, sedangkan native-flow `single_select` hanya di
     * sebagian klien.
     */
    const sendLegacyList = async (jid, content, params, quoted) => {
        const sections = (Array.isArray(params.sections) ? params.sections : []).map((s) => ({
            title: String(s?.title || '').slice(0, 24),
            rows: (Array.isArray(s?.rows) ? s.rows : []).map((r) => ({
                rowId: String(r.id ?? r.rowId ?? r.title ?? ''),
                title: String(r.title ?? r.text ?? r.id ?? '').slice(0, 24),
                ...(r.description ? { description: String(r.description).slice(0, 72) } : {})
            }))
        })).filter((s) => s.rows.length);
        if (!sections.length) throw new Error('List butuh minimal 1 baris');
        // listMessage polos tidak dirender WhatsApp Web ("Use your phone");
        // dibungkus documentWithCaptionMessage tampil di Android/iOS/Web
        // (zapo-interactive-examples, gotcha 6 — tes device nyata).
        return sock.sendMessage(jid, {
            documentWithCaptionMessage: {
                message: {
                    listMessage: {
                        title: String(content.title || params.title || '').slice(0, 60),
                        description: String(content.body || ' ').slice(0, 1024),
                        buttonText: String(params.title || content.buttonText || 'Pilih').slice(0, 20),
                        footerText: String(content.footer || config.footerText || '').slice(0, 60),
                        listType: proto.Message.ListMessage.ListType.SINGLE_SELECT,
                        sections
                    }
                }
            }
        }, {
            ...(quoted ? { quoted } : {}),
            ...(content.mentionedJid?.length ? { mentions: content.mentionedJid } : {}),
        });
    };

    sock.sendUniversalButton = async (jid, content = {}, buttons = [], quoted = null) => {
        const normalized = normalizeButtons(buttons);
        if (!normalized.length) throw new Error('Tidak ada tombol yang valid');

        // Bawaan: native-flow (jalur modern zapo-js). listMessage lama hanya
        // dipakai bila diminta eksplisit lewat `config.button.listMode = 'legacy'`.
        // Native-flow juga dipaksa saat ada media/addon atau `content.native`.
        const isListBtn = (b) => b.name === 'single_select' || b.name === 'multi_select';
        const canCompatList = !content.native
            && config.button?.listMode === 'legacy'
            && !normalized.some((b) => ADDON_FIRST.has(b.name))
            && normalized.some(isListBtn);
        if (canCompatList) {
            try {
                // Daftar pilihan → listMessage klasik (tampil di semua klien).
                // Tombol lain (quick_reply / URL) tetap native-flow sungguhan di
                // pesan kedua, bukan dilebur jadi baris list.
                const lists = normalized.filter(isListBtn);
                const others = normalized.filter((b) => !isListBtn(b));
                const res = await sendCompatList(jid, content, lists, quoted);
                if (others.length) {
                    await sock.sendUniversalButton(jid, {
                        ...content, title: '', subtitle: '', body: 'Atau pilih aksi cepat:',
                        image: undefined, video: undefined, params: undefined, native: true,
                    }, others, quoted);
                }
                return res;
            } catch (err) {
                logWarn('BUTTON', `listMessage gagal (${err.message}); coba native-flow`);
            }
        }

        // Native-flow aman maksimal 3 tombol (batas WPPConnect/WhatsApp).
        // Addon (payment_info / review_and_pay / form_message) HANYA boleh jadi
        // tombol pertama dan tidak bisa dicampur dengan tombol lain: zapo
        // membangun satu node addon dari tombol pertama. Kirim addon terpisah,
        // lalu tombol sisanya di pesan berikutnya supaya tidak ada yang hilang.
        const addonFirst = ADDON_FIRST.has(normalized[0]?.name) ? normalized[0] : null;
        if (addonFirst && normalized.length > 1) {
            await sock.sendUniversalButton(jid, { ...content, native: true }, [addonFirst], quoted);
            return await sock.sendUniversalButton(jid, { ...content, title: '', params: undefined, image: undefined, video: undefined, native: true }, normalized.slice(1), quoted);
        }

        // WhatsApp menolak native-flow yang mencampur tombol aksi (URL/telepon)
        // dengan tombol balasan (quick_reply) dalam satu pesan → kirim terpisah.
        const hasAction = normalized.some((b) => ACTION_BUTTONS.has(b.name));
        const hasReply = normalized.some((b) => REPLY_BUTTONS.has(b.name));
        if (hasAction && hasReply) {
            const balasan = normalized.filter((b) => !ACTION_BUTTONS.has(b.name));
            const aksi = normalized.filter((b) => ACTION_BUTTONS.has(b.name));
            await sock.sendUniversalButton(jid, { ...content, native: true }, balasan, quoted);
            return await sock.sendUniversalButton(jid, { ...content, title: '', body: '', params: undefined, image: undefined, video: undefined, native: true }, aksi, quoted);
        }

        // Reply HARUS memakai pesan asli (m). Reply palsu (0@s.whatsapp.net /
        // status@broadcast) tidak dikenali WA biasa/Bisnis/clone dan membuat
        // pesan tombol ditolak dengan "versi wa ga mendukung".
        const quotedMsg = quoted || null;
        let rest = [];
        try {
            const { media, has } = await safeMedia(sock, content);
            // Batas tombol per pesan native-flow: 3, atau 2 bila ada media header.
            const maxButtons = has ? MAX_BUTTONS_MEDIA : MAX_BUTTONS;
            const nativeButtons = normalized.slice(0, maxButtons);
            rest = normalized.slice(maxButtons);
            // messageParamsJson HANYA boleh diisi JSON valid. String kosong ('') membuat
            // klien WA menganggap native-flow tidak dikenal → fallback "versi wa ga mendukung".
            const msgParams = content.params ? JSON.stringify(content.params) : undefined;

            if (content.requireMedia && !has) throw new Error('Upload gambar gagal');
            const bodyText = String(content.body || ' ');
            const headerTitle = content.title || '';
            const headerSubtitle = content.subtitle || '';

            const interactiveMessage = proto.Message.InteractiveMessage.create({
                // Header kosong membuat kartu tombol tidak dirender WhatsApp — kirim hanya bila ada isi.
                ...((headerTitle || headerSubtitle || has) ? {
                    header: proto.Message.InteractiveMessage.Header.create({
                        title: headerTitle,
                        subtitle: headerSubtitle,
                        hasMediaAttachment: has,
                        ...media
                    })
                } : {}),
                body: proto.Message.InteractiveMessage.Body.create({ text: bodyText }),
                footer: proto.Message.InteractiveMessage.Footer.create({ text: content.footer || config.footerText }),
                contextInfo: content.mentionedJid?.length ? { mentionedJid: content.mentionedJid } : undefined,
                nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                    // WA Web mengirim field ini hanya saat ada params. String '{}'
                    // pada beberapa versi membuat native-flow dianggap bisnis.
                    ...(msgParams ? { messageParamsJson: msgParams } : {}),
                    buttons: nativeButtons,
                    messageVersion: 1
                })
            });

            // Kirim sebagai interactiveMessage mentah. Jangan bungkus dengan
            // viewOnceMessage: zapo akan menandai stanza view_once="true" dan
            // WhatsApp menyembunyikan tombolnya (WA biasa/bisnis/clone).
            // button-addon node dibangun otomatis oleh zapo dari nativeFlowMessage.
            const generated = generateWAMessageFromContent(jid, { interactiveMessage }, { ...(quotedMsg ? { quoted: quotedMsg } : {}), userJid: sock.user?.id });

            // Node <bot biz_bot="1"/> hanya diterima server untuk chat pribadi; di grup
            // stanza ditolak (nack 479). Dipakai opt-in lewat content.botNode karena
            // sebagian perangkat baru merender/mengaktifkan tombol native-flow di
            // perangkat PENERIMA bila node ini ada (tanpa node = local echo di pengirim).
            const botNode = content.botNode && !String(jid).endsWith('@g.us');
            await sock.relayMessage(jid, generated.message, {
                messageId: generated.key.id,
                ...(content.mentionedJid?.length ? { mentions: content.mentionedJid } : {}),
                ...(botNode ? { additionalNodes: [{ tag: 'bot', attrs: { biz_bot: '1' } }] } : {}),
            });
            // Sisa tombol di luar batas per pesan dikirim sebagai pesan lanjutan
            // (tanpa header/media/params) supaya tidak ada tombol yang hilang.
            if (rest.length) {
                try {
                    await sock.sendUniversalButton(jid, {
                        ...content, title: '', subtitle: '', body: '',
                        image: undefined, video: undefined, params: undefined, native: true,
                    }, rest, quoted);
                } catch (err) {
                    logWarn('BUTTON', `Sisa ${rest.length} tombol gagal dikirim: ${err.message}`);
                }
            }
            return generated;
        } catch (err) {
            logError('BUTTON', err);
            if (content.fallback === false || config.button?.fallbackText === false) throw err;
            return await sock.sendMessage(jid, { text: composeButtonFallback(content, normalized) }, { quoted });
        }
    };
    sock.sendInteractiveButton = sock.sendUniversalButton;

    /**
     * BUTTON — dipertahankan sebagai alias kompatibel. WhatsApp modern tidak
     * lagi merender `buttonsMessage`, jadi dikirim sebagai quick_reply
     * native-flow (maks 3) dengan fallback teks dari sendUniversalButton.
     */
    sock.sendLegacyButtons = async (jid, content = {}, buttons = [], quoted = null) => {
        const list = normalizeButtons(buttons).slice(0, 3);
        if (!list.length) throw new Error('Tidak ada tombol yang valid');
        return await sock.sendUniversalButton(jid, { ...content, native: true }, list, quoted);
    };

    /**
     * LIST — dropdown pilihan. Default memakai `listMessage` lama karena
     * tampil di Android/iOS/Web (native-flow `single_select` hanya di sebagian
     * klien); set `config.button.listMode = 'native'` bila ingin native-flow.
     * sections: [{ title, rows: [{ title, description, id }] }]
     */
    sock.sendListMenu = async (jid, content = {}, sections = [], quoted = null) => {
        if (!sections.some((s) => (s.rows || []).length)) throw new Error('List butuh minimal 1 baris');
        if (config.button?.listMode === 'legacy') {
            return await sendLegacyList(jid, content, { title: content.buttonText || content.title || 'Menu', sections }, quoted);
        }
        return await sock.sendUniversalButton(jid, { ...content, native: true }, [
            button.list(content.buttonText || content.title || 'Pilih', sections)
        ], quoted);
    };

    /** Minta nomor telepon penerima (raw Proto.IMessage). */
    sock.sendRequestPhone = async (jid, quoted = null) => {
        const generated = generateWAMessageFromContent(jid, { requestPhoneNumberMessage: {} }, { ...(quoted ? { quoted } : {}), userJid: sock.user?.id });
        await sock.relayMessage(jid, generated.message, { messageId: generated.key.id });
        return generated;
    };

    /** Undang ke grup lewat kode undangan (raw Proto.IMessage). */
    sock.sendGroupInvite = async (jid, invite = {}, quoted = null) => {
        if (!invite.groupJid || !invite.inviteCode) throw new Error('groupJid & inviteCode wajib');
        const generated = generateWAMessageFromContent(jid, {
            groupInviteMessage: {
                groupJid: String(invite.groupJid),
                inviteCode: String(invite.inviteCode),
                inviteExpiration: Number(invite.inviteExpiration) || Math.floor(Date.now() / 1000) + 86400,
                groupName: String(invite.groupName || ''),
                caption: String(invite.caption || '')
            }
        }, { ...(quoted ? { quoted } : {}), userJid: sock.user?.id });
        await sock.relayMessage(jid, generated.message, { messageId: generated.key.id });
        return generated;
    };

    /** Kartu produk katalog (raw Proto.IMessage productMessage). price = harga satuan. */
    sock.sendProduct = async (jid, product = {}, quoted = null) => {
        if (!product.productId || !product.businessOwnerJid) throw new Error('productId & businessOwnerJid wajib');
        const generated = generateWAMessageFromContent(jid, {
            productMessage: {
                businessOwnerJid: String(product.businessOwnerJid),
                body: String(product.body || ''),
                footer: String(product.footer || ''),
                product: {
                    productId: String(product.productId),
                    title: String(product.title || 'Produk'),
                    description: String(product.description || ''),
                    currencyCode: String(product.currencyCode || 'IDR'),
                    priceAmount1000: Math.round((Number(product.price) || 0) * 1000),
                    retailerId: String(product.retailerId || product.productId),
                    url: String(product.url || ''),
                    ...(product.productImage ? { productImage: product.productImage } : {})
                }
            }
        }, { ...(quoted ? { quoted } : {}), userJid: sock.user?.id });
        await sock.relayMessage(jid, generated.message, { messageId: generated.key.id });
        return generated;
    };

    /** Order / inquiry (raw Proto.IMessage orderMessage). total = rupiah. */
    sock.sendOrder = async (jid, order = {}, quoted = null) => {
        const statusEnum = proto.Message.OrderMessage?.OrderStatus;
        const surfaceEnum = proto.Message.OrderMessage?.OrderSurface;
        const generated = generateWAMessageFromContent(jid, {
            orderMessage: {
                orderId: String(order.orderId || `ORD-${Date.now()}`),
                orderTitle: String(order.orderTitle || 'Pesanan'),
                itemCount: Number(order.itemCount) || 1,
                status: order.status ?? statusEnum?.INQUIRY ?? 1,
                surface: surfaceEnum?.CATALOG ?? 1,
                sellerJid: String(order.sellerJid || ''),
                totalAmount1000: Math.round((Number(order.total) || 0) * 1000),
                totalCurrencyCode: String(order.currency || 'IDR'),
                message: String(order.message || '')
            }
        }, { ...(quoted ? { quoted } : {}), userJid: sock.user?.id });
        await sock.relayMessage(jid, generated.message, { messageId: generated.key.id });
        return generated;
    };

    /**
     * CAROUSEL — kartu geser dengan gambar + tombol.
     * cardsData: [{ title, body, footer, image: {url}, buttons: [...] }]  (1–10 kartu)
     */
    sock.sendCarousel = async (jid, mainContent = {}, cardsData = [], quoted = null) => {
        const quotedMsg = quoted || null;
        try {
            if (!cardsData.length) throw new Error('Carousel butuh minimal 1 kartu');
            const cards = [];
            for (const item of cardsData.slice(0, 10)) {
                const { media, has } = await safeMedia(sock, item);
                const allButtons = normalizeButtons(item.buttons?.length ? item.buttons : [button.quick('Menu', `${config.prefix}menu`)]);
                // Batas tombol per kartu sama dengan pesan native-flow: 3, atau 2 bila ada media.
                const limit = has ? MAX_BUTTONS_MEDIA : MAX_BUTTONS;
                // cta_catalog tanpa cta_url di kartu → carousel dibuang HP (gotcha 5).
                if (allButtons.some((b) => b.name === 'cta_catalog') && !allButtons.some((b) => b.name === 'cta_url')) {
                    allButtons.unshift(...normalizeButtons([button.url('Buka Link', config.sourceUrl || 'https://zapo.to')]));
                }
                const buttons = capNativeButtons(allButtons, limit);
                if (buttons.length < allButtons.length) {
                    logWarn('CAROUSEL', `Kartu "${item.title || '-'}": ${allButtons.length} tombol, hanya ${buttons.length} valid dikirim`);
                }
                const cardTitle = item.title || '', cardSubtitle = item.subtitle || '';
                cards.push(proto.Message.InteractiveMessage.create({
                    ...((cardTitle || cardSubtitle || has) ? {
                        header: proto.Message.InteractiveMessage.Header.create({
                            title: cardTitle,
                            subtitle: cardSubtitle,
                            hasMediaAttachment: has,
                            ...media
                        })
                    } : {}),
                    body: proto.Message.InteractiveMessage.Body.create({ text: String(item.body || ' ') }),
                    footer: proto.Message.InteractiveMessage.Footer.create({ text: item.footer || config.footerText }),
                    nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                        buttons, messageVersion: 1
                    })
                }));
            }

            // Node <biz> untuk carousel disisipkan oleh patch di zapoButtonNode
            // (carousel tidak punya nativeFlowMessage di level atas; WA tetap
            // butuh <biz> mixed agar kartu geser dirender).
            const generated = generateWAMessageFromContent(jid, {
                interactiveMessage: proto.Message.InteractiveMessage.create({
                    body: proto.Message.InteractiveMessage.Body.create({ text: mainContent.body || 'Geser kartu di bawah ini:' }),
                    footer: proto.Message.InteractiveMessage.Footer.create({ text: mainContent.footer || config.footerText }),
                    ...(mainContent.title ? {
                        header: proto.Message.InteractiveMessage.Header.create({ title: mainContent.title, hasMediaAttachment: false })
                    } : {}),
                    carouselMessage: proto.Message.InteractiveMessage.CarouselMessage.create({
                        cards,
                        messageVersion: 1,
                        carouselCardType: proto.Message.InteractiveMessage.CarouselMessage.CarouselCardType.HSCROLL_CARDS
                    })
                })
            }, { ...(quotedMsg ? { quoted: quotedMsg } : {}), userJid: sock.user?.id });

            await sock.relayMessage(jid, generated.message, {
                messageId: generated.key.id,
                ...(mainContent.mentionedJid?.length ? { mentions: mainContent.mentionedJid } : {}),
            });
            return generated;
        } catch (err) {
            logError('CAROUSEL', err);
            if (config.button?.fallbackText === false) throw err;
            const text = `${mainContent.body || 'Carousel'}\n\n` + cardsData.map((c, i) => `*${i + 1}. ${c.title || 'Kartu'}*\n${c.body || ''}\n${buttonsToText(c.buttons)}`).join('\n\n');
            return await sock.sendMessage(jid, { text: text.trim() }, { quoted });
        }
    };

    /** Teks + kartu kecil externalAdReply (kartu forward + saluran HANYA untuk sock.reply). */
    sock.sendAdText = async (jid, text, adInfo = {}, quoted = null) =>
        await sock.externalAdReply(jid, text, { ...adInfo, renderLargerThumbnail: false }, quoted);

    /** Teks + kartu BESAR (thumbnail lebar), ditandai diteruskan. */
    sock.sendRichText = async (jid, text, adInfo = {}, quoted = null) =>
        await sock.externalAdReply(jid, text, {
            ...adInfo,
            renderLargerThumbnail: adInfo.renderLargerThumbnail !== false,
            contextInfo: { forwardingScore: 999, isForwarded: true }
        }, quoted || null);
}

module.exports = {
    // penyusun blok (9 tipe submessage, sama seperti Meta AI)
    text, table, code, image, gridImages, latex, map, dynamic, contentItems,
    // pengiriman
    build, send, toPlainText,
    // richHtml (HTML/CSS/JS di WebView)
    buildRichHtml, sendHtml,
    // konstanta enum
    SUB, ROOT,
    // helper kirim kaya
    attachRichHelpers, button, buttonsToText, composeButtonFallback, normalizeButtons, buildAdReply, fetchThumb, channelInfo
};
