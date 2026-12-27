const { formatDateTime } = require('../../lib/core/utils');
const state = require('../../lib/roleplay/state');
const { button } = require('../../lib/wa/rich');
const { logWarn } = require('../../lib/core/logger');
const A = require('../../lib/core/aurora');

const FONT = '"SF Pro Display","SF Pro Text",-apple-system,"Helvetica Neue","Poppins","Inter","Segoe UI",Arial,sans-serif';
const C = {
    bg1: '#0A0F20', bg2: '#181132',
    ink: '#FFFFFF', inkSoft: '#E5E7EB', muted: 'rgba(226,232,240,0.62)',
    line: 'rgba(255,255,255,0.12)', lineSoft: 'rgba(255,255,255,0.07)',
    glass: 'rgba(255,255,255,0.07)', track: 'rgba(255,255,255,0.13)',
    blue: '#5AC8FA', indigo: '#6366F1', purple: '#A78BFA', pink: '#F472B6',
    green: '#34D399', yellow: '#FBBF24', orange: '#FB923C', red: '#F87171'
};

const clean = (s) => String(s || '').replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}\u{200D}\u{0000}-\u{001F}]/gu, '').replace(/\s+/g, ' ').trim();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function topCommands(user) {
    return Object.entries(user.commandUsage || {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([cmd, count]) => `${cmd} (${count}x)`)
        .join(', ') || '-';
}

function textProfile(user, { pushname, isOwner, isUnlimited, config }) {
    const name = user.registered ? user.regName : (pushname || user.name || 'User');
    const status = isOwner || user.role === 'owner'
        ? 'Owner'
        : user.banned?.active
            ? 'Banned'
            : user.premium?.active
                ? 'Premium'
                : 'User';
    const max = Number(user.limit?.max) || 0;
    const used = Number(user.limit?.used) || 0;
    const limit = isUnlimited ? '∞ Unlimited' : `${used}/${max}`;
    const top = topCommands(user);
    const slot = state.slotForUser(user);
    const partners = slot ? state.partnersOf(user, slot) : [];
    const partner = slot ? state.primaryPartner(user, slot) : null;
    const partnerLabel = slot === 'husbu' ? 'Husbu' : 'Waifu';
    const level = partner ? state.relationLevel(partner, config) : null;
    const mood = partner ? state.moodOf(partner) : null;
    const trust = (partner) => {
        const value = Number(partner?.trust);
        return Number.isFinite(value) ? value : 10;
    };

    return (
        `╭───「 👤 *PROFIL* 」\n` +
        `│ Nama      : ${name}\n` +
        `│ Nomor     : +${user.number}\n` +
        `│ Status    : ${status}\n` +
        (user.registered ? `│ Umur      : ${user.age}\n│ Gender    : ${state.genderLabel(user.gender)}\n│ SN        : ${user.sn}\n` : '│ Daftar    : ❌ belum (ketik .daftar nama.umur.L/P)\n') +
        `│ Level     : ${user.level || 1} (${user.exp || 0}/${(user.level || 1) * 100} EXP)\n` +
        `│ Saldo     : Rp${Number(user.money || 0).toLocaleString('id-ID')}\n` +
        `│ Limit     : ${limit}\n` +
        (slot && partner?.name ? `│ ${partnerLabel.padEnd(10)}: ${partner.name} (♥${trust(partner)}) • ${level.name} • ${mood.emoji} ${mood.label}${partners.length > 1 ? ` +${partners.length - 1} lainnya` : ''}\n` : '') +
        (user.dailyStreak ? `│ Streak    : ${user.dailyStreak} hari\n` : '') +
        `│ Pesan     : ${user.stats?.messages || 0}\n` +
        `│ Command   : ${user.stats?.commands || 0}\n` +
        `│ Favorit   : ${top}\n` +
        `│ Pertama   : ${formatDateTime(new Date(user.stats?.firstSeen || Date.now()))}\n` +
        `╰──────────────`
    );
}

/* ═══════════════════════════ CANVAS ═══════════════════════════ */
function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
}

function text(ctx, str, x, y, { size = 18, weight = 'normal', color = C.ink, align = 'left', base = 'alphabetic', max = 0 } = {}) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base;
    let s = clean(str);
    if (max) { while (s.length > 1 && ctx.measureText(s).width > max) s = s.slice(0, -2) + '…'; }
    ctx.fillText(s, x, y);
}

function fitText(ctx, str, maxW, size, weight = '800', min = 12) {
    const s = clean(str);
    let px = size;
    ctx.font = `${weight} ${px}px ${FONT}`;
    while (px > min && ctx.measureText(s).width > maxW) {
        px -= 1;
        ctx.font = `${weight} ${px}px ${FONT}`;
    }
    return { text: s, size: px };
}

function card(ctx, x, y, w, h, { fill = C.glass, radius = 24, stroke = C.line, shadow = true } = {}) {
    ctx.save();
    if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10; }
    roundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
    if (stroke) {
        roundRect(ctx, x, y, w, h, radius);
        ctx.lineWidth = 1;
        ctx.strokeStyle = stroke;
        ctx.stroke();
    }
}

function glow(ctx, W, H, x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
}

function drawTileIcon(ctx, type, x, y, size, color) {
    roundRect(ctx, x, y, size, size, 10);
    ctx.fillStyle = color;
    ctx.fill();

    const cx = x + size / 2, cy = y + size / 2, s = size;
    ctx.save();
    ctx.strokeStyle = '#FFFFFF'; ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    if (type === 'level') {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
            const ang = -Math.PI / 2 + (i * Math.PI) / 5;
            const rad = i % 2 === 0 ? s * 0.25 : s * 0.11;
            const px = cx + Math.cos(ang) * rad, py = cy + Math.sin(ang) * rad;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
    } else if (type === 'coin') {
        ctx.beginPath(); ctx.arc(cx, cy, s * 0.24, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, s * 0.07, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'limit') {
        ctx.beginPath(); ctx.arc(cx, cy + s * 0.04, s * 0.23, Math.PI, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx, cy + s * 0.04); ctx.lineTo(cx + s * 0.14, cy - s * 0.09); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - s * 0.24, cy + s * 0.1); ctx.lineTo(cx + s * 0.24, cy + s * 0.1); ctx.stroke();
    } else {
        roundRect(ctx, cx - s * 0.22, cy - s * 0.18, s * 0.44, s * 0.3, s * 0.1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx - s * 0.08, cy + s * 0.12); ctx.lineTo(cx - s * 0.13, cy + s * 0.23); ctx.lineTo(cx + s * 0.01, cy + s * 0.12); ctx.fill();
        for (const dx of [-0.09, 0.09]) { ctx.beginPath(); ctx.arc(cx + s * dx, cy - s * 0.03, s * 0.03, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
}

function badge(ctx, x, y, label, color, bg) {
    const str = clean(label);
    ctx.font = `700 10.5px ${FONT}`;
    const w = ctx.measureText(str).width + 28;
    roundRect(ctx, x, y, w, 28, 14);
    ctx.fillStyle = bg;
    ctx.fill();
    text(ctx, str, x + 14, y + 14 + 1, { size: 10.5, weight: '700', color, base: 'middle' });
    return x + w + 8;
}

function trustBar(ctx, x, y, w, pct, color, height = 6) {
    const p = clamp(Number(pct) || 0, 0, 100);
    const r = height / 2;
    roundRect(ctx, x, y, w, height, r);
    ctx.fillStyle = C.track; ctx.fill();
    if (p > 0) {
        roundRect(ctx, x, y, Math.max(height, (w * p) / 100), height, r);
        ctx.fillStyle = color; ctx.fill();
    }
}

function statTile(ctx, x, y, w, h, { label, value, sub, icon, color, pct = null }) {
    card(ctx, x, y, w, h, { radius: 24 });
    drawTileIcon(ctx, icon, x + 18, y + 18, 32, color);
    text(ctx, label.toUpperCase(), x + 60, y + 40, { size: 10.5, weight: '700', color: C.muted, max: w - 74 });
    const f = fitText(ctx, value, w - 36, 32, '800', 16);
    text(ctx, f.text, x + 18, y + 86, { size: f.size, weight: '800', color: C.ink });
    if (pct !== null) {
        trustBar(ctx, x + 18, y + 98, w - 36, pct, color);
        text(ctx, sub, x + 18, y + 122, { size: 10, weight: '500', color: C.muted, max: w - 36 });
    } else {
        text(ctx, sub, x + 18, y + 113, { size: 11, weight: '500', color: C.muted, max: w - 36 });
    }
}

function infoRow(ctx, x, y, w, label, value, { color = C.inkSoft } = {}) {
    text(ctx, label, x, y, { size: 12, weight: '500', color: C.muted });
    const f = fitText(ctx, value, w - 118, 13, '600', 9);
    text(ctx, f.text, x + w, y, { size: f.size, weight: '600', color, align: 'right' });
    ctx.beginPath(); ctx.moveTo(x, y + 11); ctx.lineTo(x + w, y + 11);
    ctx.lineWidth = 1; ctx.strokeStyle = C.lineSoft; ctx.stroke();
}

function partnerBlock(ctx, x, y, w, label, partner, color, config) {
    const maxTrust = state.maxTrustOf(config);
    text(ctx, label, x, y, { size: 11, weight: '700', color });
    if (!partner?.name) {
        text(ctx, 'Belum ada', x, y + 36, { size: 22, weight: '700', color: C.muted });
        trustBar(ctx, x, y + 50, w, 0, color, 8);
        return;
    }
    const trust = state.trustOf(partner, config);
    const f = fitText(ctx, partner.name, w - 120, 23, '800', 14);
    text(ctx, f.text, x, y + 36, { size: f.size, weight: '800', color: C.ink });
    text(ctx, `${trust}/${maxTrust}`, x + w, y + 36, { size: 13, weight: '700', color, align: 'right' });
    trustBar(ctx, x, y + 50, w, maxTrust ? (trust / maxTrust) * 100 : 0, color, 8);
}

async function imageFromUrl(L, url) {
    if (Buffer.isBuffer(url)) return await L.loadImage(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
        const res = await fetch(String(url), { signal: ctrl.signal });
        if (res.ok) return await L.loadImage(Buffer.from(await res.arrayBuffer()));
    } catch {
    } finally {
        clearTimeout(timer);
    }
    try {
        return await L.loadImage(String(url));
    } catch {
        return null;
    }
}

async function loadAvatarImage(L, sock, jids) {
    if (typeof sock?.profilePictureUrl !== 'function') return null;
    const list = [...new Set((Array.isArray(jids) ? jids : [jids]).filter(Boolean))];
    for (const jid of list) {
        try {
            const url = await sock.profilePictureUrl(jid, 'image');
            if (!url) continue;
            const img = await imageFromUrl(L, url);
            if (img) return img;
        } catch {
        }
    }
    return null;
}

async function renderProfile(user, { pushname, isOwner, isUnlimited, config, sock, sender, senderLid, from }) {
    const L = A.loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang');
    A.registerFonts();

    const W = 1000, H = 700;
    const canvas = L.createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const avatarImg = await loadAvatarImage(L, sock, [
        sender,
        senderLid,
        user.jid,
        from && !String(from).endsWith('@g.us') ? from : '',
        `${user.number}@s.whatsapp.net`
    ]);

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, C.bg1);
    bg.addColorStop(1, C.bg2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    glow(ctx, W, H, W * 0.86, 20, 420, 'rgba(167,139,250,0.30)');
    glow(ctx, W, H, W * 0.05, H * 0.92, 440, 'rgba(90,200,250,0.20)');
    glow(ctx, W, H, W * 0.55, H * 0.45, 360, 'rgba(244,114,182,0.10)');

    const displayName = user.registered ? (user.regName || user.name || pushname || 'User') : (pushname || user.name || 'User');
    const status = isOwner || user.role === 'owner'
        ? { label: 'OWNER', color: C.pink, bg: 'rgba(244,114,182,0.18)' }
        : user.banned?.active
            ? { label: 'BANNED', color: C.red, bg: 'rgba(248,113,113,0.18)' }
            : user.premium?.active
                ? { label: 'PREMIUM', color: C.yellow, bg: 'rgba(251,191,36,0.16)' }
                : { label: 'USER', color: C.blue, bg: 'rgba(90,200,250,0.16)' };

    const ax = 126, ay = 122, ar = 60;
    ctx.save();
    ctx.shadowColor = 'rgba(167,139,250,0.45)';
    ctx.shadowBlur = 32;
    const ring = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
    ring.addColorStop(0, C.blue);
    ring.addColorStop(0.5, C.purple);
    ring.addColorStop(1, C.pink);
    ctx.strokeStyle = ring;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(ax, ay, ar + 5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.beginPath(); ctx.arc(ax, ay, ar, 0, Math.PI * 2); ctx.clip();
    if (avatarImg) {
        const scale = Math.max((ar * 2) / avatarImg.width, (ar * 2) / avatarImg.height);
        const dw = avatarImg.width * scale, dh = avatarImg.height * scale;
        ctx.drawImage(avatarImg, ax - dw / 2, ay - dh / 2, dw, dh);
    } else {
        const gg = ctx.createLinearGradient(ax - ar, ay - ar, ax + ar, ay + ar);
        gg.addColorStop(0, C.indigo);
        gg.addColorStop(1, C.pink);
        ctx.fillStyle = gg;
        ctx.fillRect(ax - ar, ay - ar, ar * 2, ar * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 82px ${FONT}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText((clean(displayName)[0] || 'U').toUpperCase(), ax, ay + 4);
    }
    ctx.restore();

    ctx.beginPath(); ctx.arc(ax + ar - 17, ay + ar - 17, 11, 0, Math.PI * 2);
    ctx.fillStyle = '#34D399'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = C.bg1; ctx.stroke();

    const nameFit = fitText(ctx, displayName, 540, 44, '800', 24);
    text(ctx, nameFit.text, 222, 108, { size: nameFit.size, weight: '800', color: C.ink });
    text(ctx, `+${user.number}`, 224, 141, { size: 18, weight: '600', color: C.muted });

    let bx = 224;
    bx = badge(ctx, bx, 160, status.label, status.color, status.bg);
    if (user.registered) {
        const genderColor = state.genderOf(user) === 'female' ? C.pink : state.genderOf(user) === 'male' ? C.blue : C.muted;
        bx = badge(ctx, bx, 160, state.genderLabel(user.gender).toUpperCase(), genderColor, 'rgba(255,255,255,0.08)');
        bx = badge(ctx, bx, 160, `${user.age} TAHUN`, C.purple, 'rgba(167,139,250,0.16)');
    } else {
        badge(ctx, bx, 160, 'BELUM TERDAFTAR', C.red, 'rgba(248,113,113,0.16)');
    }

    text(ctx, config.botName.toUpperCase(), W - 40, 74, { size: 18, weight: '800', color: C.inkSoft, align: 'right' });
    text(ctx, formatDateTime(new Date()).toUpperCase(), W - 40, 99, { size: 11, weight: '600', color: C.muted, align: 'right', max: 320 });

    const level = Number(user.level) || 1;
    const exp = Number(user.exp) || 0;
    const need = level * 100;
    const limitMax = Number(user.limit?.max) || 0;
    const limitUsed = Number(user.limit?.used) || 0;
    const limitValue = isUnlimited ? '∞' : `${limitUsed}/${limitMax}`;
    const limitSub = isUnlimited ? 'Unlimited' : `Sisa ${Math.max(0, limitMax - limitUsed)} pemakaian`;
    const limitPct = isUnlimited ? 100 : limitMax ? (limitUsed / limitMax) * 100 : 0;
    const tileY = 230, tileH = 132, tileW = 218, gap = 16;
    statTile(ctx, 40, tileY, tileW, tileH, {
        label: 'Level', value: String(level), sub: `${exp} / ${need} EXP`,
        icon: 'level', color: C.indigo, pct: (exp / need) * 100
    });
    statTile(ctx, 40 + (tileW + gap), tileY, tileW, tileH, {
        label: 'Saldo Rupiah', value: `Rp${Number(user.money || 0).toLocaleString('id-ID')}`, sub: 'Saldo tersedia',
        icon: 'coin', color: C.green
    });
    statTile(ctx, 40 + (tileW + gap) * 2, tileY, tileW, tileH, {
        label: 'Limit Harian', value: limitValue, sub: limitSub,
        icon: 'limit', color: C.orange, pct: limitPct
    });
    statTile(ctx, 40 + (tileW + gap) * 3, tileY, tileW, tileH, {
        label: 'Aktivitas', value: Number(user.stats?.messages || 0).toLocaleString('id-ID'), sub: `${Number(user.stats?.commands || 0).toLocaleString('id-ID')} command dijalankan`,
        icon: 'activity', color: C.pink
    });

    const panelY = 384, panelH = 256;
    card(ctx, 40, panelY, 450, panelH, { radius: 26 });
    text(ctx, 'INFORMASI AKUN', 64, panelY + 36, { size: 11, weight: '700', color: C.muted });
    const infoX = 64, infoW = 402;
    const top = topCommands(user);
    const rows = user.registered
        ? [
            ['Nama', user.regName || '-', C.inkSoft],
            ['Gender', state.genderLabel(user.gender), state.genderOf(user) === 'female' ? C.pink : C.blue],
            ['Umur', Number.isFinite(Number(user.age)) && Number(user.age) >= 0 ? `${user.age} tahun` : '-', C.inkSoft],
            ['SN', user.sn || '-', C.yellow],
            ['Terdaftar', new Date(user.regTime || Date.now()).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }), C.inkSoft],
            ['Favorit', top, C.inkSoft]
        ]
        : [
            ['Status', 'Belum terdaftar', C.red],
            ['Daftar', '.daftar Nama.Umur.L/P', C.yellow],
            ['Level', String(level), C.inkSoft],
            ['Aktivitas', `${Number(user.stats?.messages || 0)} pesan`, C.inkSoft],
            ['Command', `${Number(user.stats?.commands || 0)} kali`, C.inkSoft],
            ['Favorit', top, C.inkSoft]
        ];
    rows.forEach(([label, value, color], i) => infoRow(ctx, infoX, panelY + 68 + i * 31, infoW, label, value, { color }));

    card(ctx, 506, panelY, 454, panelH, { radius: 26 });
    text(ctx, 'ROLEPLAY', 530, panelY + 36, { size: 11, weight: '700', color: C.muted });
    const slot = state.slotForUser(user);
    const partners = slot ? state.partnersOf(user, slot) : [];
    const partner = slot ? state.primaryPartner(user, slot) : null;
    const partnerLabel = slot === 'husbu' ? 'HUSBU' : slot === 'waifu' ? 'WAIFU' : 'WAIFU / HUSBU';
    const partnerColor = slot === 'husbu' ? C.pink : C.blue;
    partnerBlock(ctx, 530, panelY + 72, 406, partnerLabel, partner, partnerColor, config);
    const memoriesCount = partners.reduce((sum, item) => sum + (Number(item?.memories?.length) || 0), 0);
    const giftsCount = partners.reduce((sum, item) => sum + (Number(item?.giftCount) || 0), 0);
    const haremInfo = partners.length > 1 ? `${partners.length} pasangan  •  ` : '';
    text(ctx, `${haremInfo}${memoriesCount} kenangan tersimpan  •  ${giftsCount} hadiah diberikan`, 530, panelY + 168, { size: 11, weight: '500', color: C.muted, max: 406 });
    {
        const level = partner ? state.relationLevel(partner, config) : null;
        const mood = partner ? state.moodOf(partner) : null;
        const tip = !slot
            ? 'Atur gender dulu: .setgender L atau .setgender P.'
            : partner
                ? (partner.married ? `Menikah dengan ${partner.name} • Mood ${mood.emoji} ${mood.label}` : `${level.name} • Mood ${mood.emoji} ${mood.label}`)
                : 'Roleplay mengikuti gender akunmu.';
        text(ctx, tip, 530, panelY + 226, { size: 10.5, weight: '500', color: C.muted, max: 406 });
    }

    text(ctx, `${config.botName} v${config.version}  •  +${user.number}  •  ${formatDateTime(new Date())}`, W / 2, 668, { size: 11, weight: '500', color: C.muted, align: 'center', max: 920 });

    return canvas.toBuffer('image/png');
}

module.exports = {
    name: 'Profil Saya',
    command: ['profile', 'me', 'profil'],
    category: 'main',
    description: 'Profil pengguna dan statistik akun',
    usage: '.profile',
    async execute(sock, m, { from, user, sender, senderLid, isOwner, isUnlimited, pushname, config, prefix, reply }) {
        if (!user) return await sock.reply(from, '❌ Data user tidak tersedia.', m);

        const caption = textProfile(user, { pushname, isOwner, isUnlimited, config });
        const mediaOk = sock.mediaOk ? sock.mediaOk() : true;
        if (mediaOk && A.loadCanvas()) {
            try {
                const png = await renderProfile(user, { pushname, isOwner, isUnlimited, config, sock, sender, senderLid, from });
                const buttons = [
                    button.quick('🔄 Refresh', `${prefix}profile`),
                    button.quick('🪪 Cek SN', `${prefix}ceksn`)
                ];
                try {
                    return void await sock.sendUniversalButton(from, {
                        title: '👤 PROFIL',
                        body: caption,
                        footer: config.footerText,
                        image: png,
                        requireMedia: true,
                        fallback: false
                    }, buttons, m);
                } catch (err) {
                    logWarn('PROFILE', `Tombol+gambar gagal (${err.message}), kirim gambar biasa`);
                }
                return void await sock.sendMessage(from, { image: png, caption }, { quoted: m });
            } catch (err) {
                logWarn('PROFILE', `Canvas gagal (${err.message}), kirim teks`);
            }
        }

        return await reply(caption);
    }
};
