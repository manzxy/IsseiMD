/**
 * Welcome & Bye — sambutan member baru / perpisahan dengan gambar canvas.
 * Seluruh kode fitur ini (gambar, penangan event, perintah) ada di file ini.
 *
 * Gambar: @napi-rs/canvas (atau "canvas"/node-canvas), bergaya AURORA GLASS —
 * gradient lembut, panel kaca, avatar melingkar, tanpa border tebal/hard shadow.
 * Event : 'group-participants.update' didaftarkan lewat `events`.
 */
const fs = require('fs');
const path = require('path');
const config = require('../../config');
const db = require('../../lib/data/database');
const { button } = require('../../lib/wa/rich');
const { participantJid, resolveJid, isLid } = require('../../lib/core/jid');
const { numberOf, formatDateTime, truncate } = require('../../lib/core/utils');
const { logInfo, logWarn, logError, logDebug } = require('../../lib/core/logger');

const DEFAULT_WELCOME = 'Halo @user 👋\nSelamat datang di *@group*!\nKamu member ke-@count.\n\n@desc';
const DEFAULT_BYE = 'Selamat tinggal @user 👋\nSemoga kita bertemu lagi di *@group*.';
const MAX_TEXT = 1000;

/* ═══════════════════════════ CANVAS ═══════════════════════════ */
// Style bersama satu sumber palet & helper.
const A = require('../../lib/core/aurora');
const { FONT, loadCanvas, registerFonts, clean, fit, rounded, glass, glow } = A;
const ISSEI_THUMB_PATH = path.join(__dirname, '..', '..', '..', 'assets', 'issei-thumb.png');
let isseiThumbCache = null;

const PALETTES = {
    welcome: {
        bg1: '#070B1F', bg2: '#17113D',
        glow1: 'rgba(56,189,248,0.36)', glow2: 'rgba(244,114,182,0.26)', glow3: 'rgba(139,124,255,0.28)',
        accent1: '#67E8F9', accent2: '#F0ABFC',
        ring1: '#38BDF8', ring2: '#8B7CFF', ring3: '#F472B6',
        text: '#FFFFFF', muted: 'rgba(226,232,240,0.68)',
        line: 'rgba(255,255,255,0.14)', pill: 'rgba(56,189,248,0.12)', chip: 'rgba(255,255,255,0.085)',
        status: 'NEW MEMBER'
    },
    bye: {
        bg1: '#230B1D', bg2: '#3D1718',
        glow1: 'rgba(251,146,60,0.34)', glow2: 'rgba(244,114,182,0.28)', glow3: 'rgba(252,211,77,0.18)',
        accent1: '#FCD34D', accent2: '#FDA4AF',
        ring1: '#FCD34D', ring2: '#FB7185', ring3: '#FDBA74',
        text: '#FFFFFF', muted: 'rgba(255,241,230,0.68)',
        line: 'rgba(255,255,255,0.14)', pill: 'rgba(252,211,77,0.12)', chip: 'rgba(255,255,255,0.085)',
        status: 'MEMBER LEFT'
    }
};

async function drawIsseiThumb(ctx, L, x, y, size, radius, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    rounded(ctx, x, y, size, size, radius);
    ctx.clip();
    let drawn = false;
    try {
        if (!isseiThumbCache && fs.existsSync(ISSEI_THUMB_PATH)) isseiThumbCache = await L.loadImage(ISSEI_THUMB_PATH);
        if (isseiThumbCache) {
            ctx.drawImage(isseiThumbCache, x, y, size, size);
            drawn = true;
        }
    } catch { drawn = false; }
    if (!drawn) {
        const g = ctx.createLinearGradient(x, y, x + size, y + size);
        g.addColorStop(0, '#38BDF8');
        g.addColorStop(0.5, '#8B7CFF');
        g.addColorStop(1, '#F472B6');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, size, size);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `900 ${Math.round(size * 0.28)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ISSEI', x + size / 2, y + size / 2);
    }
    ctx.restore();
}

/**
 * Gambar WELCOME / GOODBYE — AURORA GLASS.
 * Background Issei thumbnail, panel kaca transparan, avatar melingkar, tipografi ringan.
 */
async function render(o) {
    const L = loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang');
    registerFonts();

    const W = 1000, H = 460;
    const isW = o.type !== 'bye';
    const T = isW ? PALETTES.welcome : PALETTES.bye;
    const canvas = L.createCanvas(W, H);
    const ctx = canvas.getContext('2d');

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, T.bg1);
    bg.addColorStop(1, T.bg2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    glow(ctx, W - 90, 46, 350, T.glow1);
    glow(ctx, 70, H - 30, 360, T.glow2);
    glow(ctx, 440, 220, 280, T.glow3);

    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    for (let i = -H; i < W; i += 52) {
        ctx.beginPath();
        ctx.moveTo(i, H);
        ctx.lineTo(i + H, 0);
        ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(W - 250, H / 2 + 14);
    ctx.rotate(-0.14);
    await drawIsseiThumb(ctx, L, -200, -200, 400, 92, 0.16);
    ctx.restore();

    glass(ctx, 38, 38, 924, 384, 32, 'rgba(255,255,255,0.065)', T);

    ctx.save();
    ctx.shadowColor = isW ? 'rgba(139,124,255,0.55)' : 'rgba(251,113,133,0.45)';
    ctx.shadowBlur = 30;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    rounded(ctx, 784, 86, 138, 138, 34);
    ctx.fill();
    ctx.restore();
    await drawIsseiThumb(ctx, L, 784, 86, 138, 34, 0.97);

    const ax = 164, ay = 224, ar = 92;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ax, ay, ar + 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.shadowColor = isW ? 'rgba(103,232,249,0.45)' : 'rgba(252,211,77,0.42)';
    ctx.shadowBlur = 34;
    const ring = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
    ring.addColorStop(0, T.ring1);
    ring.addColorStop(0.55, T.ring2);
    ring.addColorStop(1, T.ring3);
    ctx.strokeStyle = ring;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(ax, ay, ar + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(ax, ay, ar, 0, Math.PI * 2);
    ctx.clip();
    let drawn = false;
    if (o.avatar) {
        try {
            const img = await L.loadImage(o.avatar);
            const sc = Math.max((ar * 2) / img.width, (ar * 2) / img.height);
            const dw = img.width * sc, dh = img.height * sc;
            ctx.drawImage(img, ax - dw / 2, ay - dh / 2, dw, dh);
            drawn = true;
        } catch { /* pakai inisial */ }
    }
    if (!drawn) {
        const gg = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
        gg.addColorStop(0, T.accent1);
        gg.addColorStop(1, T.accent2);
        ctx.fillStyle = gg;
        ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
        ctx.fillStyle = 'rgba(15,23,42,0.72)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 104px ${FONT}`;
        ctx.fillText((clean(o.username)[0] || '#').toUpperCase(), ax, ay + 6);
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(ax + ar * 0.72, ay + ar * 0.72, 14, 0, Math.PI * 2);
    ctx.fillStyle = isW ? '#4ADE80' : '#FBBF24';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = T.bg2;
    ctx.stroke();

    const tx = 292;
    const nameMaxW = 470;

    ctx.font = `700 14px ${FONT}`;
    const pillW = ctx.measureText(T.status).width + 46;
    ctx.fillStyle = T.pill;
    rounded(ctx, tx, 88, pillW, 36, 18);
    ctx.fill();
    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1;
    rounded(ctx, tx, 88, pillW, 36, 18);
    ctx.stroke();
    ctx.fillStyle = T.accent1;
    ctx.beginPath();
    ctx.arc(tx + 19, 106, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = T.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(T.status, tx + 33, 107);

    const name = clean(o.username) || `+${o.number}`;
    const nf = fit(ctx, name, nameMaxW, 58, '700', 26);
    ctx.font = `700 ${nf.size}px ${FONT}`;
    ctx.fillStyle = T.text;
    ctx.textBaseline = 'top';
    ctx.fillText(nf.text, tx, 144);

    const dg = ctx.createLinearGradient(tx, 0, W - 78, 0);
    dg.addColorStop(0, 'rgba(255,255,255,0.24)');
    dg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = dg;
    ctx.fillRect(tx, 232, W - 78 - tx, 1);

    ctx.font = `600 14px ${FONT}`;
    ctx.fillStyle = T.muted;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(isW ? 'BERGABUNG DI' : 'MENINGGALKAN', tx, 270);

    const grp = clean(o.groupName) || 'Group';
    const gf = fit(ctx, grp, W - tx - 78, 32, '600', 18);
    ctx.font = `600 ${gf.size}px ${FONT}`;
    ctx.fillStyle = T.text;
    ctx.fillText(gf.text, tx, 312);
    const uw = Math.max(80, Math.min(ctx.measureText(gf.text).width * 0.55, 280));
    const ug = ctx.createLinearGradient(tx, 0, tx + uw, 0);
    ug.addColorStop(0, T.accent1);
    ug.addColorStop(1, T.accent2);
    ctx.fillStyle = ug;
    rounded(ctx, tx, 326, uw, 3, 2);
    ctx.fill();

    const countTxt = isW ? `MEMBER KE-${o.memberCount}` : `SISA ${o.memberCount} MEMBER`;
    ctx.font = `600 14px ${FONT}`;
    const cw = ctx.measureText(countTxt).width + 38;
    ctx.fillStyle = T.chip;
    rounded(ctx, tx, 352, cw, 36, 18);
    ctx.fill();
    ctx.strokeStyle = T.line;
    ctx.lineWidth = 1;
    rounded(ctx, tx, 352, cw, 36, 18);
    ctx.stroke();
    ctx.fillStyle = T.accent2;
    ctx.textBaseline = 'middle';
    ctx.fillText(countTxt, tx + 19, 371);

    const brand = `${o.brand || config.botName}  •  ${o.time || ''}`.toUpperCase();
    ctx.font = `600 12px ${FONT}`;
    ctx.fillStyle = T.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(brand, W - 78, 402);

    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);

    return canvas.toBuffer('image/png');
}

/* ═══════════════════════════ SAMBUTAN ═══════════════════════════ */
const sentRecently = new Map();
let warnedNoCanvas = false;

function fill(template, v) {
    return String(template || '').replace(/@user/gi, v.user).replace(/@group/gi, v.group).replace(/@desc/gi, v.desc)
        .replace(/@count/gi, String(v.count)).replace(/@time/gi, v.time).replace(/@date/gi, v.date).trim();
}

async function fetchAvatar(sock, jid) {
    try {
        const url = await sock.profilePictureUrl(jid, 'image');
        if (!url) return null;
        const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 8000);
        try { const res = await fetch(url, { signal: ctrl.signal }); return res.ok ? Buffer.from(await res.arrayBuffer()) : null; }
        finally { clearTimeout(t); }
    } catch { return null; }
}

async function toParticipant(sock, p, gid) {
    let jid = participantJid(p);
    if (isLid(jid)) jid = await resolveJid(sock, jid, { groupJid: gid });
    return { jid, number: numberOf(jid), lid: typeof p === 'object' ? (p.lid || '') : '' };
}

async function sendOne(sock, gid, p, action, meta, group, { quoted = null } = {}) {
    const isWelcome = action === 'add';
    const s = group.settings;
    const count = meta.participants?.length || meta.size || 0;
    const now = new Date();
    const caption = fill(isWelcome ? (s.welcomeText || DEFAULT_WELCOME) : (s.byeText || DEFAULT_BYE), {
        user: `@${p.number}`, group: meta.subject || group.name || 'grup',
        desc: truncate(meta.desc || group.description || '', 400) || '-', count,
        time: now.toLocaleTimeString('id-ID', { timeZone: config.timezone, hour12: false, hour: '2-digit', minute: '2-digit' }).replace('.', ':'),
        date: now.toLocaleDateString('id-ID', { timeZone: config.timezone, dateStyle: 'long' })
    });

    let image = null;
    if (loadCanvas()) {
        try {
            image = await render({
                type: isWelcome ? 'welcome' : 'bye', username: db.data.users[p.number]?.name || '', number: p.number,
                groupName: meta.subject || group.name, memberCount: count, avatar: await fetchAvatar(sock, p.jid), time: formatDateTime(now)
            });
        } catch (err) { logError('WELCOME', `Render canvas gagal: ${err.message}`); }
    } else if (!warnedNoCanvas) {
        warnedNoCanvas = true;
        logWarn('WELCOME', 'Modul canvas belum terpasang → sambutan dikirim teks saja. Pasang: npm i @napi-rs/canvas');
    }

    const opts = quoted ? { quoted } : undefined;
    if (image) await sock.sendMessage(gid, { image, caption, mentions: [p.jid] }, opts);
    else await sock.sendMessage(gid, { text: caption, mentions: [p.jid] }, opts);
}

async function onParticipantsUpdate(sock, ev) {
    const { id: gid, action } = ev || {};
    if ((action !== 'add' && action !== 'remove') || !gid || !config.welcome?.enabled) return;
    const group = db.getGroup(gid);
    if (!group) return;
    const s = group.settings;
    if (action === 'add' ? !s.welcome : !s.bye) return;
    if (group.banned.active || s.mute) return;

    let meta = {};
    try { meta = (await sock.groupMetadata(gid)) || {}; } catch (err) { logDebug('WELCOME', `groupMetadata: ${err.message}`); }
    if (meta.subject) db.getGroup(gid, { name: meta.subject, description: meta.desc, size: meta.participants?.length });

    const botNumber = numberOf(sock.user?.id), botLid = numberOf(sock.user?.lid);
    const list = [];
    for (const raw of ev.participants || []) {
        const p = await toParticipant(sock, raw, gid);
        if (!p.number || p.number === botNumber || (botLid && (p.number === botLid || numberOf(p.lid) === botLid))) continue;
        list.push(p);
    }
    const now = Date.now();
    for (const [k, t] of sentRecently) if (now - t > 60000) sentRecently.delete(k);
    const fresh = list.filter((p) => { const k = `${gid}:${p.number}:${action}`; if (sentRecently.has(k)) return false; sentRecently.set(k, now); return true; });
    if (!fresh.length) return;

    const max = Math.max(1, config.welcome.maxIndividual || 5);
    for (const p of fresh.slice(0, max)) {
        try { await sendOne(sock, gid, p, action, meta, group); }
        catch (err) { logError('WELCOME', `Gagal kirim ${action} untuk +${p.number}: ${err.message}`); }
    }
    const rest = fresh.slice(max);
    if (rest.length) {
        const text = `${action === 'add' ? '👋 Selamat datang' : '👋 Sampai jumpa'} ${rest.map((p) => '@' + p.number).join(' ')}${action === 'add' ? `\nSelamat bergabung di *${meta.subject || 'grup'}*!` : ''}`;
        try { await sock.sendMessage(gid, { text, mentions: rest.map((p) => p.jid) }); } catch { /* abaikan */ }
    }
    logInfo('WELCOME', `${action === 'add' ? 'Welcome' : 'Bye'} → ${meta.subject || gid}: ${fresh.length} orang`);
}

/* ═══════════════════════════ PERINTAH ═══════════════════════════ */
module.exports = {
    name: 'Welcome & Bye',
    command: ['welcome', 'bye', 'setwelcome', 'setbye', 'testwelcome', 'testbye'],
    category: 'group',
    description: 'Atur sambutan member baru & perpisahan dengan gambar Aurora Glass & thumbnail Issei',
    usage: '.welcome [on|off]',
    group: true,
    admin: true,
    limit: 0,
    events: { 'group-participants.update': onParticipantsUpdate },

    async execute(sock, m, ctx) {
        const { from, command, args, text, group, db: dbx, prefix, reply, groupMetadata, sender, senderNumber, pushname } = ctx;
        const s = group.settings;
        const isBye = command === 'bye' || command === 'setbye' || command === 'testbye';
        const key = isBye ? 'bye' : 'welcome';
        const label = isBye ? 'Bye' : 'Welcome';

        if ((command === 'welcome' || command === 'bye') && /^(on|off)$/i.test(args[0] || '')) {
            s[key] = args[0].toLowerCase() === 'on';
            dbx.markDirty();
            return await reply(`${s[key] ? '🟢' : '🔴'} *${label}* ${s[key] ? 'diaktifkan' : 'dimatikan'} di grup ini.` +
                (s[key] && !loadCanvas() ? '\n\n⚠️ Modul canvas belum terpasang di server, jadi sambutan dikirim sebagai teks. Pasang: `npm i @napi-rs/canvas`' : ''));
        }

        if (command === 'setwelcome' || command === 'setbye') {
            if (!text) return await reply(`*✏️ UBAH TEKS ${label.toUpperCase()}*\nFormat: *${prefix}${command} <teks>*\n\nVariabel:\n• *@user* — mention member\n• *@group* — nama grup\n• *@count* — jumlah member\n• *@desc* — deskripsi grup\n• *@time* / *@date* — jam / tanggal\n\nContoh:\n${prefix}${command} Halo @user! Selamat datang di *@group* 🎉\n\nKembalikan bawaan: *${prefix}${command} reset*`);
            if (text.toLowerCase() === 'reset') s[isBye ? 'byeText' : 'welcomeText'] = isBye ? DEFAULT_BYE : DEFAULT_WELCOME;
            else {
                if (text.length > MAX_TEXT) return await reply(`❌ Teks terlalu panjang (maks ${MAX_TEXT} karakter).`);
                s[isBye ? 'byeText' : 'welcomeText'] = text;
            }
            dbx.markDirty();
            return await reply(`✅ Teks *${label}* diperbarui.\nCoba: *${prefix}test${key}*`);
        }

        if (command === 'testwelcome' || command === 'testbye') {
            try {
                const meta = groupMetadata || (await sock.groupMetadata(from));
                dbx.getUser(senderNumber, { name: pushname });
                await sendOne(sock, from, { jid: sender, number: senderNumber }, isBye ? 'remove' : 'add', meta, group, { quoted: m });
            } catch (err) { await reply(`❌ Gagal membuat contoh: ${err.message}`); }
            return;
        }

        const state = (v) => (v ? '🟢 ON' : '🔴 OFF');
        const rows = [
            { header: 'WELCOME', title: '🟢 Welcome ON', description: 'Sambut member baru', id: `${prefix}welcome on` },
            { header: 'WELCOME', title: '🔴 Welcome OFF', description: 'Matikan sambutan', id: `${prefix}welcome off` },
            { header: 'BYE', title: '🟢 Bye ON', description: 'Pamit saat member keluar', id: `${prefix}bye on` },
            { header: 'BYE', title: '🔴 Bye OFF', description: 'Matikan perpisahan', id: `${prefix}bye off` },
            { header: 'TES', title: '🖼️ Tes Welcome', description: 'Lihat contoh gambar', id: `${prefix}testwelcome` },
            { header: 'TES', title: '🖼️ Tes Bye', description: 'Lihat contoh gambar', id: `${prefix}testbye` },
            { header: 'TEKS', title: '✏️ Ubah Teks Welcome', description: 'Cara mengubah teks', id: `${prefix}setwelcome` },
            { header: 'TEKS', title: '✏️ Ubah Teks Bye', description: 'Cara mengubah teks', id: `${prefix}setbye` }
        ];
        await sock.sendUniversalButton(from, {
            title: '🖼️ WELCOME & BYE (AURORA GLASS)',
            body: `*Grup:* ${ctx.groupName}\n\n*Welcome:* ${state(s.welcome)}\n_${truncate(s.welcomeText, 90)}_\n\n*Bye:* ${state(s.bye)}\n_${truncate(s.byeText, 90)}_\n\nGambar dibuat otomatis dengan gaya Aurora Glass dan latar thumbnail Issei.${loadCanvas() ? '' : '\n⚠️ Modul canvas belum terpasang → teks saja.'}`,
            footer: config.footerText
        }, [button.list('⚙️ Pengaturan', [{ title: 'Pengaturan Sambutan', rows }]), button.quick('🖼️ Tes Welcome', `${prefix}testwelcome`)], m);
    },

    // Hook untuk pengujian
    _setCanvas: (v) => A.setCanvas(v),
    _render: render,
    _defaults: { DEFAULT_WELCOME, DEFAULT_BYE }
};
