/**
 * PING & RUNTIME — kartu status bergambar (canvas) bergaya iOS:
 * clean grouped background, soft cards, rounded widgets, system colors.
 *   .ping (.status .server) → dashboard lengkap
 *   .runtime (.uptime)      → kartu runtime
 * Seluruh kode gambar ada di file ini. Butuh @napi-rs/canvas (atau canvas).
 */
const os = require('os');
const fs = require('fs');
const path = require('path');
const config = require('../../config');
const { groupCache } = require('../../lib/core/jid');
const { getActiveJadibots } = require('../../lib/bot/jadibotManager');
const { button } = require('../../lib/wa/rich');
const { runtime, formatBytes, clock, formatDateTime, sleep } = require('../../lib/core/utils');
const { logWarn } = require('../../lib/core/logger');
const A = require('../../lib/core/aurora');

/* ═══════════════════════════ CANVAS ═══════════════════════════ */
let cachedLogo = null;
const FONT = '"SF Pro Display","SF Pro Text",-apple-system,"Helvetica Neue","Inter","Segoe UI",Arial,sans-serif';

/* Palet iOS: systemGroupedBackground + label colors, light & dark. */
const LIGHT = {
    dark: false,
    bg: '#F2F2F7', card: '#FFFFFF', card2: '#F2F2F7',
    fill: 'rgba(118,118,128,0.12)', fillStrong: 'rgba(118,118,128,0.18)',
    ink: '#000000', inkSoft: '#3C3C43', muted: '#8E8E93', footerInk: '#6C6C70',
    line: 'rgba(60,60,67,0.12)', track: 'rgba(120,120,128,0.16)',
    blue: '#007AFF', green: '#34C759', red: '#FF3B30', orange: '#FF9500',
    yellow: '#FFCC00', purple: '#AF52DE', pink: '#FF2D55', teal: '#5AC8FA', indigo: '#5856D6',
    blueSoft: 'rgba(0,122,255,0.12)', greenSoft: 'rgba(52,199,89,0.14)',
    orangeSoft: 'rgba(255,149,0,0.14)', redSoft: 'rgba(255,59,48,0.12)',
    purpleSoft: 'rgba(175,82,222,0.12)', tealSoft: 'rgba(90,200,250,0.14)',
    shadow: 'rgba(0,0,0,0.08)',
    footer: 'rgba(255,255,255,0.78)',
    chartFrom: 'rgba(0,122,255,0.24)', chartTo: 'rgba(0,122,255,0)',
    glow: ['rgba(0,122,255,0.08)', 'rgba(175,82,222,0.06)', 'rgba(255,45,85,0.04)']
};
const DARK = {
    dark: true,
    bg: '#000000', card: '#1C1C1E', card2: '#2C2C2E',
    fill: 'rgba(118,118,128,0.24)', fillStrong: 'rgba(118,118,128,0.32)',
    ink: '#FFFFFF', inkSoft: '#EBEBF5', muted: '#8E8E93', footerInk: '#98989F',
    line: 'rgba(255,255,255,0.12)', track: 'rgba(118,118,128,0.36)',
    blue: '#0A84FF', green: '#30D158', red: '#FF453A', orange: '#FF9F0A',
    yellow: '#FFD60A', purple: '#BF5AF2', pink: '#FF375F', teal: '#64D2FF', indigo: '#5E5CE6',
    blueSoft: 'rgba(10,132,255,0.20)', greenSoft: 'rgba(48,209,88,0.20)',
    orangeSoft: 'rgba(255,159,10,0.20)', redSoft: 'rgba(255,69,58,0.20)',
    purpleSoft: 'rgba(191,90,242,0.20)', tealSoft: 'rgba(100,210,255,0.20)',
    shadow: 'rgba(0,0,0,0.45)',
    footer: 'rgba(28,28,30,0.85)',
    chartFrom: 'rgba(10,132,255,0.38)', chartTo: 'rgba(10,132,255,0)',
    glow: ['rgba(10,132,255,0.16)', 'rgba(191,90,242,0.10)', 'rgba(255,55,95,0.06)']
};
const THEMES = { light: LIGHT, dark: DARK };
let C = LIGHT;
const setTheme = (mode) => { C = THEMES[mode] || LIGHT; };

const wibHour = () => Number(new Intl.DateTimeFormat('en-US', { hour: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(new Date()));

function resolveTheme(text) {
    const s = String(text || '');
    if (/--(dark|malam)\b/i.test(s)) return 'dark';
    if (/--(light|pagi|siang)\b/i.test(s)) return 'light';
    const h = wibHour();
    return h >= 18 || h < 6 ? 'dark' : 'light';
}

function loadCanvas() { return A.loadCanvas(); }
function registerFonts() { A.registerFonts(); }

async function getLogo(L) {
    if (cachedLogo) return cachedLogo;
    try {
        const small = path.join(__dirname, '..', '..', '..', 'assets', 'issei-thumb-ad.jpg');
        const local = fs.existsSync(small) ? small : path.join(__dirname, '..', '..', '..', 'assets', 'issei-thumb.png');
        cachedLogo = await L.loadImage(local);
        return cachedLogo;
    } catch { /* coba remote */ }
    try {
        cachedLogo = await L.loadImage(config.thumbnailUrl);
    } catch {
        cachedLogo = 'error';
    }
    return cachedLogo;
}

const clean = (s) => String(s || '').replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}\u{200D}\u{0000}-\u{001F}]/gu, '').replace(/\s+/g, ' ').trim();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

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

function fitText(ctx, str, maxW, size, weight = '900', min = 11) {
    const s = clean(str);
    let px = size;
    ctx.font = `${weight} ${px}px ${FONT}`;
    while (px > min && ctx.measureText(s).width > maxW) {
        px -= 1;
        ctx.font = `${weight} ${px}px ${FONT}`;
    }
    return { text: s, size: px };
}

const shortRuntime = (sec) => {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const d = Math.floor(sec / 86400); sec -= d * 86400;
    const h = Math.floor(sec / 3600); sec -= h * 3600;
    const m = Math.floor(sec / 60); const s = sec - m * 60;
    if (d) return `${d}h ${h}j`;
    if (h) return `${h}j ${m}m`;
    if (m) return `${m}m ${s}d`;
    return `${s} detik`;
};
const shortNum = (n) => {
    n = Number(n) || 0;
    if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',')}jt`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace('.', ',')}rb`;
    return String(n);
};

function card(ctx, x, y, w, h, { fill = C.card, radius = 28, stroke = C.line, shadow = true } = {}) {
    ctx.save();
    if (shadow) { ctx.shadowColor = C.shadow; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10; }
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

function pill(ctx, x, y, w, h, label, { bg = C.greenSoft, fg = C.green, dot = true, stroke = null } = {}) {
    card(ctx, x, y, w, h, { fill: bg, radius: h / 2, stroke, shadow: false });
    let tx = x + 15;
    if (dot) {
        ctx.beginPath(); ctx.arc(x + 15, y + h / 2, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = fg; ctx.fill();
        tx = x + 25;
    }
    text(ctx, label, tx, y + h / 2 + 1, { size: 11, weight: '700', color: fg, base: 'middle' });
}

function background(ctx, W, H) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    const glowAt = (x, y, r, color) => {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
    };
    glowAt(W * 0.08, -90, 540, C.glow[0]);
    glowAt(W * 0.95, H * 0.08, 500, C.glow[1]);
    glowAt(W * 0.78, H * 1.05, 520, C.glow[2]);
}

function header(ctx, W, title, subtitle, logoImg) {
    const cx = 72, cy = 68, r = 32;

    ctx.save();
    ctx.shadowColor = C.shadow; ctx.shadowBlur = 20; ctx.shadowOffsetY = 7;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = C.card; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.lineWidth = 1; ctx.strokeStyle = C.line; ctx.stroke();

    if (logoImg && logoImg !== 'error') {
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(logoImg, cx - (r - 4), cy - (r - 4), (r - 4) * 2, (r - 4) * 2);
        ctx.restore();
    } else {
        text(ctx, (clean(config.botName)[0] || 'M').toUpperCase(), cx, cy + 2, { size: 30, weight: '800', color: C.blue, align: 'center', base: 'middle' });
    }

    const dotX = cx + r * 0.68, dotY = cy + r * 0.68;
    ctx.beginPath(); ctx.arc(dotX, dotY, 9, 0, Math.PI * 2); ctx.fillStyle = C.card; ctx.fill();
    ctx.beginPath(); ctx.arc(dotX, dotY, 6.5, 0, Math.PI * 2); ctx.fillStyle = C.green; ctx.fill();

    text(ctx, title, 120, 60, { size: 33, weight: '800', color: C.ink, max: W - 420 });
    text(ctx, subtitle, 122, 88, { size: 13, weight: '500', color: C.muted, max: W - 420 });

    const label = 'ONLINE';
    ctx.font = `700 11px ${FONT}`;
    const pw = ctx.measureText(label).width + 46;
    pill(ctx, W - 40 - pw, 38, pw, 30, label);
    text(ctx, clock(), W - 40, 92, { size: 14, weight: '600', color: C.inkSoft, align: 'right' });
}

function drawIcon(ctx, icon, x, y, size, color) {
    roundRect(ctx, x, y, size, size, size * 0.3);
    ctx.fillStyle = color;
    ctx.fill();

    const cx = x + size / 2, cy = y + size / 2, s = size;
    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.8, size * 0.075);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (icon === 'clock') {
        ctx.beginPath(); ctx.arc(cx, cy, s * 0.24, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx, cy - s * 0.14);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx + s * 0.11, cy + s * 0.07);
        ctx.stroke();
    } else if (icon === 'server') {
        for (const dy of [-0.16, 0.08]) {
            roundRect(ctx, cx - s * 0.22, cy + s * dy, s * 0.44, s * 0.13, s * 0.05);
            ctx.fill();
        }
    } else if (icon === 'bot') {
        roundRect(ctx, cx - s * 0.2, cy - s * 0.12, s * 0.4, s * 0.29, s * 0.09);
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx, cy - s * 0.12); ctx.lineTo(cx, cy - s * 0.25); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy - s * 0.28, s * 0.035, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx - s * 0.09, cy + s * 0.03, s * 0.035, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + s * 0.09, cy + s * 0.03, s * 0.035, 0, Math.PI * 2); ctx.fill();
    } else if (icon === 'person') {
        ctx.beginPath(); ctx.arc(cx, cy - s * 0.12, s * 0.11, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.2, s * 0.22, s * 0.16, 0, Math.PI, Math.PI * 2); ctx.fill();
    } else if (icon === 'group') {
        ctx.beginPath(); ctx.arc(cx - s * 0.13, cy - s * 0.1, s * 0.09, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + s * 0.13, cy - s * 0.1, s * 0.09, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(cx - s * 0.13, cy + s * 0.18, s * 0.17, s * 0.12, 0, Math.PI, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(cx + s * 0.13, cy + s * 0.18, s * 0.17, s * 0.12, 0, Math.PI, Math.PI * 2); ctx.fill();
    } else {
        ctx.font = `800 ${Math.round(s * 0.42)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('>_', cx, cy + 1);
    }
    ctx.restore();
}

function iconTile(ctx, x, y, size, color, icon) {
    drawIcon(ctx, icon, x, y, size, color);
}

function gauge(ctx, cx, cy, r, ms) {
    const start = -Math.PI / 2, full = Math.PI * 2;
    const frac = clamp(1 - ms / 1500, 0.06, 1);
    const tone = ms < 150
        ? { line: C.green, bg: C.greenSoft, fg: C.green, label: 'SANGAT CEPAT' }
        : ms < 400
            ? { line: C.blue, bg: C.blueSoft, fg: C.blue, label: 'CEPAT' }
            : ms < 900
                ? { line: C.orange, bg: C.orangeSoft, fg: C.orange, label: 'NORMAL' }
                : { line: C.red, bg: C.redSoft, fg: C.red, label: 'LAMBAT' };

    ctx.lineCap = 'round';
    ctx.lineWidth = 17;
    ctx.strokeStyle = C.track;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();

    ctx.lineWidth = 17;
    ctx.strokeStyle = tone.line;
    ctx.beginPath(); ctx.arc(cx, cy, r, start, start + full * frac); ctx.stroke();

    const end = start + full * frac;
    const ex = cx + Math.cos(end) * r, ey = cy + Math.sin(end) * r;
    ctx.beginPath(); ctx.arc(ex, ey, 6, 0, Math.PI * 2);
    ctx.fillStyle = C.card; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = tone.line; ctx.stroke();

    text(ctx, String(Math.round(ms)), cx, cy + 2, { size: 60, weight: '800', color: C.ink, align: 'center', base: 'middle' });
    text(ctx, 'ms', cx, cy + 44, { size: 15, weight: '600', color: C.muted, align: 'center' });

    ctx.font = `700 11px ${FONT}`;
    const qw = ctx.measureText(tone.label).width + 44;
    pill(ctx, cx - qw / 2, cy + r + 26, qw, 28, tone.label, { bg: tone.bg, fg: tone.fg });
}

function bar(ctx, x, y, w, label, value, pct, detail, color = C.blue) {
    const p = clamp(Number.isFinite(pct) ? pct : 0, 0, 100);

    text(ctx, label, x, y, { size: 14, weight: '700', color: C.ink });
    text(ctx, detail, x + w, y, { size: 11.5, weight: '500', color: C.muted, align: 'right', max: w - 130 });

    const by = y + 13, bh = 8;
    roundRect(ctx, x, by, w, bh, bh / 2);
    ctx.fillStyle = C.track; ctx.fill();

    const fw = Math.max(bh, (w * p) / 100);
    if (p > 0) {
        roundRect(ctx, x, by, fw, bh, bh / 2);
        ctx.fillStyle = color; ctx.fill();
    }

    if (value) text(ctx, value, x, by + bh + 18, { size: 11.5, weight: '500', color: C.muted, max: w - 60 });
    text(ctx, `${Math.round(p)}%`, x + w, by + bh + 18, { size: 12.5, weight: '700', color: C.ink, align: 'right' });
}

function niceMax(v) {
    if (!Number.isFinite(v) || v <= 0) return 100;
    const p = 10 ** Math.floor(Math.log10(v));
    const n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function latencyChart(ctx, x, y, w, h, values) {
    const padL = 36, padR = 8, padT = 10, padB = 24;
    if (!values.length) {
        text(ctx, 'Belum ada sampel. Kirim .ping beberapa kali.', x + w / 2, y + h / 2, { size: 12, weight: '500', color: C.muted, align: 'center', base: 'middle' });
        return;
    }

    const cw = w - padL - padR, ch = h - padT - padB;
    const maxV = niceMax(Math.max(...values, 100));
    const px = (i) => x + padL + (values.length === 1 ? cw / 2 : (cw * i) / (values.length - 1));
    const py = (v) => y + padT + ch - (clamp(v, 0, maxV) / maxV) * ch;

    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
        const v = (maxV * i) / 4;
        const yy = py(v);
        ctx.beginPath(); ctx.moveTo(x + padL, yy); ctx.lineTo(x + w - padR, yy);
        ctx.strokeStyle = i === 0 ? C.line : C.track; ctx.stroke();
        text(ctx, String(Math.round(v)), x + padL - 8, yy + 3, { size: 9, weight: '600', color: C.muted, align: 'right' });
    }

    ctx.beginPath();
    ctx.moveTo(px(0), y + padT + ch);
    values.forEach((v, i) => ctx.lineTo(px(i), py(v)));
    ctx.lineTo(px(values.length - 1), y + padT + ch);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, y + padT, 0, y + padT + ch);
    g.addColorStop(0, C.chartFrom);
    g.addColorStop(1, C.chartTo);
    ctx.fillStyle = g; ctx.fill();

    ctx.beginPath();
    values.forEach((v, i) => (i ? ctx.lineTo(px(i), py(v)) : ctx.moveTo(px(i), py(v))));
    ctx.lineWidth = 2.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = C.blue; ctx.stroke();

    const lastV = values[values.length - 1];
    const lx = px(values.length - 1), ly = py(lastV);
    const col = lastV < 300 ? C.green : lastV < 800 ? C.blue : C.red;
    ctx.beginPath(); ctx.arc(lx, ly, 5, 0, Math.PI * 2);
    ctx.fillStyle = C.card; ctx.fill();
    ctx.lineWidth = 2.8; ctx.strokeStyle = col; ctx.stroke();

    const lbl = `${Math.round(lastV)} ms`;
    ctx.font = `700 10px ${FONT}`;
    const lw = ctx.measureText(lbl).width + 16;
    const bx = clamp(lx - lw / 2, x + padL, x + w - padR - lw);
    const by = Math.max(y + padT, ly - 28);
    card(ctx, bx, by, lw, 20, { radius: 10, fill: col, stroke: null, shadow: false });
    text(ctx, lbl, bx + lw / 2, by + 13, { size: 10, weight: '700', color: '#FFFFFF', align: 'center' });

    text(ctx, values.length > 1 ? `-${values.length - 1}` : 'awal', x + padL, y + h - 5, { size: 9, weight: '600', color: C.muted });
    text(ctx, 'sekarang', x + w - padR, y + h - 5, { size: 9, weight: '600', color: C.muted, align: 'right' });
}

function chip(ctx, x, y, w, h, label, value, color, icon) {
    card(ctx, x, y, w, h, { radius: 20, fill: C.card2, stroke: C.line, shadow: false });
    iconTile(ctx, x + 14, y + 14, 30, color, icon);
    const f = fitText(ctx, value, w - 28, 24, '800', 12);
    text(ctx, f.text, x + 14, y + 78, { size: f.size, weight: '800', color: C.ink });
    text(ctx, String(label).toUpperCase(), x + 14, y + 94, { size: 9.5, weight: '700', color: C.muted, max: w - 28 });
}

function toPng(canvas) { return canvas.toBuffer ? canvas.toBuffer('image/png') : canvas.encode('png'); }

function sectionTitle(ctx, x, y, w, title, right = '') {
    text(ctx, String(title).toUpperCase(), x, y, { size: 11, weight: '700', color: C.muted });
    if (right) text(ctx, String(right).toUpperCase(), x + w, y, { size: 10.5, weight: '600', color: C.muted, align: 'right', max: Math.max(90, w * 0.6) });
}

/** Dashboard .ping */
async function renderPing(s, theme = 'light') {
    const L = loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang');
    registerFonts();
    const W = 1000, H = 880;
    const canvas = L.createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const logoImg = await getLogo(L);

    setTheme(theme);
    background(ctx, W, H);
    header(ctx, W, 'System Monitor', `v${config.version} • ${s.mode.toUpperCase()} MODE • ${formatDateTime(new Date()).toUpperCase()}`, logoImg);

    card(ctx, 36, 128, 352, 356, { radius: 28 });
    sectionTitle(ctx, 58, 162, 308, 'RESPON SERVER', `PROSES ${s.proc} MS`);
    gauge(ctx, 212, 300, 88, s.latency);
    text(ctx, `WA RTT ${s.rtt != null ? `${s.rtt} MS` : 'N/A'}`, 212, 464, { size: 11.5, weight: '600', color: C.muted, align: 'center' });

    card(ctx, 406, 128, 558, 356, { radius: 28 });
    sectionTitle(ctx, 428, 162, 514, 'SUMBER DAYA', `${s.cores} CORE • ${clean(s.cpuModel).toUpperCase()}`);
    const bx = 434, bw = 502;
    bar(ctx, bx, 204, bw, 'RAM BOT', `${formatBytes(s.rss)} terpakai`, (s.rss / s.memTotal) * 100, `${formatBytes(s.rss)} / ${formatBytes(s.memTotal)}`, C.blue);
    bar(ctx, bx, 270, bw, 'RAM VPS', `${formatBytes(s.memUsed)} terpakai`, (s.memUsed / s.memTotal) * 100, `${formatBytes(s.memUsed)} / ${formatBytes(s.memTotal)}`, C.purple);
    bar(ctx, bx, 336, bw, 'CPU', `${s.cpu}% terpakai`, s.cpu, `LOAD ${s.load.map((v) => v.toFixed(2)).join(' ')}`, C.orange);
    bar(ctx, bx, 402, bw, 'DISK', s.disk ? `${formatBytes(s.disk.free)} bebas` : 'N/A', s.disk ? (s.disk.used / s.disk.total) * 100 : 0, s.disk ? `${formatBytes(s.disk.used)} / ${formatBytes(s.disk.total)}` : '-', C.green);

    card(ctx, 36, 500, 352, 300, { radius: 28 });
    const avg = s.history.length ? Math.round(s.history.reduce((a, b) => a + b, 0) / s.history.length) : null;
    sectionTitle(ctx, 58, 534, 308, 'RIWAYAT RESPON', avg != null ? `AVG ${avg} MS` : '');
    latencyChart(ctx, 58, 558, 308, 184, s.history);
    if (s.history.length) {
        text(ctx, `MIN ${Math.min(...s.history)} ms`, 58, 780, { size: 9.5, weight: '600', color: C.muted });
        text(ctx, `${s.history.length} sampel`, 212, 780, { size: 9.5, weight: '600', color: C.muted, align: 'center' });
        text(ctx, `MAKS ${Math.max(...s.history)} ms`, 366, 780, { size: 9.5, weight: '600', color: C.muted, align: 'right' });
    }

    card(ctx, 406, 500, 558, 300, { radius: 28 });
    sectionTitle(ctx, 428, 534, 514, 'STATISTIK', `${s.plugins} PLUGIN`);
    const tileW = 164, tileH = 102, gap = 12, x0 = 428, y0 = 556;
    const chips = [
        ['Runtime Bot', shortRuntime(s.uptime), C.blue, 'clock'],
        ['Uptime VPS', shortRuntime(s.osUptime), C.purple, 'server'],
        ['Jadibot Aktif', String(s.jadibot), C.green, 'bot'],
        ['Pengguna DB', shortNum(s.users), C.orange, 'person'],
        ['Grup Tersimpan', shortNum(s.groups), C.teal, 'group'],
        ['Total Perintah', shortNum(s.commands), C.pink, 'command']
    ];
    chips.forEach(([label, value, color, icon], i) => {
        chip(ctx, x0 + (i % 3) * (tileW + gap), y0 + Math.floor(i / 3) * (tileH + gap), tileW, tileH, label, value, color, icon);
    });

    card(ctx, 36, 818, 928, 44, { radius: 22, fill: C.footer, shadow: false });
    const info = `NODE ${s.node}  •  ${s.platform.toUpperCase()}/${s.arch.toUpperCase()}  •  PID ${s.pid}  •  PLUGINS ${s.plugins}  •  CACHE ${s.cache}  •  HOST ${s.host.toUpperCase()}`;
    text(ctx, info, 500, 840, { size: 11.5, weight: '600', color: C.footerInk, align: 'center', base: 'middle', max: 880 });

    return toPng(canvas);
}

/** Kartu .runtime */
async function renderRuntime(s, theme = 'light') {
    const L = loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang');
    registerFonts();
    const W = 900, H = 560;
    const canvas = L.createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const logoImg = await getLogo(L);

    setTheme(theme);
    background(ctx, W, H);
    header(ctx, W, 'Runtime', `AKTIF SEJAK ${formatDateTime(new Date(Date.now() - s.uptime * 1000)).toUpperCase()}`, logoImg);

    let sec = Math.floor(s.uptime);
    const d = Math.floor(sec / 86400); sec -= d * 86400;
    const h = Math.floor(sec / 3600); sec -= h * 3600;
    const m = Math.floor(sec / 60); sec -= m * 60;

    const boxes = [['HARI', d, C.blue], ['JAM', h, C.purple], ['MENIT', m, C.green], ['DETIK', sec, C.orange]];
    const bw = 198, gap = 14, x0 = (W - (bw * 4 + gap * 3)) / 2;

    boxes.forEach(([label, val, col], i) => {
        const x = x0 + i * (bw + gap);
        card(ctx, x, 128, bw, 172, { radius: 26 });
        ctx.beginPath(); ctx.arc(x + bw / 2, 158, 4, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
        text(ctx, label, x + bw / 2, 183, { size: 10.5, weight: '700', color: C.muted, align: 'center' });
        text(ctx, String(val).padStart(2, '0'), x + bw / 2, 245, { size: 70, weight: '800', color: C.ink, align: 'center', base: 'middle' });
    });

    card(ctx, 33, 316, 834, 192, { radius: 28 });
    const items = [
        ['Uptime VPS', runtime(s.osUptime), C.purple, 'server'],
        ['Restart Database', String(s.startCount), C.orange, 'command'],
        ['Jadibot Aktif', String(s.jadibot), C.green, 'bot'],
        ['Node.js', s.node, C.blue, 'clock']
    ];
    items.forEach(([label, value, col, icon], i) => {
        const y = 330 + i * 42;
        iconTile(ctx, 55, y + 5, 28, col, icon);
        text(ctx, label, 96, y + 24, { size: 14, weight: '600', color: C.ink });
        text(ctx, value, W - 57, y + 24, { size: 14, weight: '500', color: C.muted, align: 'right', max: 360 });
        if (i < items.length - 1) {
            ctx.beginPath(); ctx.moveTo(96, y + 42); ctx.lineTo(W - 57, y + 42);
            ctx.lineWidth = 1; ctx.strokeStyle = C.line; ctx.stroke();
        }
    });

    text(ctx, `ISSEIMD v${config.version}  •  UPTIME ${shortRuntime(s.uptime)}  •  PID ${s.pid}  •  ${s.host.toUpperCase()}`, W / 2, 540, { size: 11.5, weight: '600', color: C.footerInk, align: 'center', max: W - 80 });

    return toPng(canvas);
}

/* ═══════════════════════════ DATA & LOGIC COMMAND ═══════════════════════════ */
const history = [];
const CPU_SAMPLE_MS = 200;

function cpuSnapshot() {
    let idle = 0, total = 0;
    for (const c of os.cpus()) { for (const k of Object.keys(c.times)) total += c.times[k]; idle += c.times.idle; }
    return { idle, total };
}
async function cpuPercent(ms = CPU_SAMPLE_MS) {
    const a = cpuSnapshot(); await sleep(ms); const b = cpuSnapshot();
    const dt = b.total - a.total;
    return dt > 0 ? clamp(Math.round((1 - (b.idle - a.idle) / dt) * 100), 0, 100) : 0;
}
function diskInfo() {
    try {
        const s = fs.statfsSync(process.cwd());
        const total = s.blocks * s.bsize, free = s.bavail * s.bsize;
        return total ? { total, free, used: total - free } : null;
    } catch { return null; }
}

async function waRtt(sock) {
    if (typeof sock?.query !== 'function') return null;
    const t = Date.now();
    try {
        await Promise.race([
            sock.query({ tag: 'iq', attrs: { to: 's.whatsapp.net', type: 'get', xmlns: 'w:p' }, content: [{ tag: 'ping', attrs: {} }] }),
            new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))
        ]);
        return Math.max(1, Date.now() - t);
    } catch { return null; }
}

async function collect(sock, isSelfMode, db, t0) {
    const [cpu, rtt] = await Promise.all([cpuPercent(), waRtt(sock)]);
    const proc = Math.max(1, Date.now() - t0 - CPU_SAMPLE_MS);
    const total = os.totalmem(), free = os.freemem(), mem = process.memoryUsage(), s = db.summary();
    const latency = Math.max(1, rtt ?? proc);
    history.push(latency); if (history.length > 20) history.shift();
    let plugins = 0; try { plugins = require('../../lib/bot/pluginLoader').plugins?.size || 0; } catch {}
    return {
        mode: isSelfMode ? 'Self' : 'Public', latency, rtt, proc, render: null, history: [...history],
        rss: mem.rss, heapUsed: mem.heapUsed, heapTotal: mem.heapTotal, memTotal: total, memUsed: total - free,
        cpu, cores: os.cpus().length, cpuModel: os.cpus()[0]?.model || 'CPU', load: os.loadavg(), disk: diskInfo(),
        uptime: process.uptime(), osUptime: os.uptime(), jadibot: getActiveJadibots().filter((j) => j.connected).length,
        users: s.users, groups: s.groups, commands: s.commands, startCount: db.data?.stats?.startCount || 0,
        node: process.version, platform: os.platform(), arch: os.arch(), pid: process.pid, host: os.hostname(), plugins, cache: groupCache.keys().length
    };
}

function textStatus(s) {
    return `*STATUS ${config.botName.toUpperCase()}*\n\n` +
        `• *Mode:* ${s.mode}\n• *Respon:* ${s.latency} ms (proses ${s.proc} ms)\n` +
        `• *RAM Bot:* ${formatBytes(s.rss)} (tanpa batas)\n• *RAM VPS:* ${formatBytes(s.memUsed)} / ${formatBytes(s.memTotal)}\n` +
        `• *CPU:* ${s.cpu}% • ${s.cores} core • load ${s.load[0].toFixed(2)}\n` +
        (s.disk ? `• *Disk:* ${formatBytes(s.disk.used)} / ${formatBytes(s.disk.total)}\n` : '') +
        `• *Cache Grup:* ${s.cache}\n• *Jadibot Aktif:* ${s.jadibot}\n• *Database:* ${s.users} user • ${s.groups} grup\n` +
        `• *Command Dijalankan:* ${s.commands}\n• *Runtime Bot:* ${runtime(s.uptime)}\n• *Uptime VPS:* ${runtime(s.osUptime)}`;
}

module.exports = {
    name: 'Status Server',
    command: ['ping', 'status', 'server', 'runtime', 'uptime'],
    category: 'tools',
    limit: 0,
    description: 'Ping bergambar dengan desain iOS dan runtime bot',
    usage: '.ping [--dark|--light]  •  .runtime',
    async execute(sock, m, { from, command, prefix, isSelfMode, db, text }) {
        const t0 = Date.now();
        const isRuntime = command === 'runtime' || command === 'uptime';
        const theme = resolveTheme(text);
        const s = await collect(sock, isSelfMode, db, t0);

        const caption = isRuntime
            ? `⏱️ *RUNTIME ${config.botName.toUpperCase()}*\nAktif: *${runtime(s.uptime)}*\nVPS: ${runtime(s.osUptime)}`
            : [
                `🏓 *PONG!* ${s.latency} ms${s.rtt != null ? ` (WA ${s.rtt} ms)` : ''} • proses ${s.proc} ms`,
                `⏱️ Runtime bot: *${runtime(s.uptime)}* • VPS: ${runtime(s.osUptime)}`,
                `💾 RAM bot: ${formatBytes(s.rss)} • heap ${formatBytes(s.heapUsed)}/${formatBytes(s.heapTotal)}`,
                `📊 RAM VPS: ${formatBytes(s.memUsed)} / ${formatBytes(s.memTotal)}`,
                `🖥️ CPU: ${s.cpu}% • ${s.cores} core • load ${s.load[0].toFixed(2)}`,
                s.disk ? `💽 Disk: ${formatBytes(s.disk.used)} / ${formatBytes(s.disk.total)}` : '',
                `📦 Plugin: ${s.plugins} • Cache grup: ${s.cache} • 🤖 Jadibot: ${s.jadibot}`,
                `🗄️ DB: ${s.users} user • ${s.groups} grup • ${s.commands} command`,
                `🧩 ${s.node} • ${s.platform}/${s.arch} • PID ${s.pid} • ${s.host}`
            ].filter(Boolean).join('\n');

        const mediaOk = sock.mediaOk ? sock.mediaOk() : true;
        let png = null;
        if (mediaOk && loadCanvas()) {
            try {
                png = isRuntime ? await renderRuntime(s, theme) : await renderPing(s, theme);
            } catch (err) { logWarn('PING', `Canvas gagal (${err.message}), kirim teks`); png = null; }
        }

        if (png) {
            const flags = (String(text || '').match(/--(dark|malam|light|pagi|siang)\b/i) || [])[0] || '';
            const suffix = flags ? ` ${flags}` : '';
            const buttons = [button.quick('🔄 Refresh', `${prefix}${command}${suffix}`), button.quick(isRuntime ? 'Ping' : 'Runtime', `${prefix}${isRuntime ? 'ping' : 'runtime'}${suffix}`)];
            try { return void await sock.sendUniversalButton(from, { body: caption, footer: config.footerText, image: png, requireMedia: true, fallback: false }, buttons, m); }
            catch (err) { logWarn('PING', `Tombol+gambar gagal (${err.message}), kirim gambar biasa`); }
            try { return void await sock.sendMessage(from, { image: png, caption }, { quoted: m }); }
            catch (err) { logWarn('PING', `Kirim gambar gagal (${err.message}), kirim teks`); }
        }

        const note = !loadCanvas() ? '\n\n_Gambar nonaktif: jalankan `npm i @napi-rs/canvas`._' : (!mediaOk ? '\n\n_Koneksi media sedang disambung ulang otomatis, coba lagi sebentar untuk versi gambar._' : '');
        await sock.reply(from, (isRuntime ? caption : textStatus(s)) + note, m);
    }
};
