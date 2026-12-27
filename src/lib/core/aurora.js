/**
 * AURORA GLASS — bersama canvas style toolkit.
 * Dipakai welcome card dan kartu visual lain: gradient gelap, panel kaca,
 * avatar melingkar, tipografi ringan. Tanpa border tebal / hard shadow.
 *
 * Lazy-load @napi-rs/canvas (fallback node-canvas). Tidak menyimpan state
 * selain cache modul & font.
 */
const fs = require('fs');
const path = require('path');

const FONT = '"Poppins","Inter","Segoe UI","Arial",sans-serif';

/** Dua tema: cool (welcome, world) dan warm (bye, admin). */
const THEMES = {
    cool: {
        bg1: '#0B1730', bg2: '#1E1B4B',
        glow1: 'rgba(56,189,248,0.38)', glow2: 'rgba(167,139,250,0.34)',
        accent1: '#67E8F9', accent2: '#C4B5FD',
        ring1: '#67E8F9', ring2: '#A78BFA',
        text: '#FFFFFF', muted: 'rgba(226,232,240,0.66)',
        line: 'rgba(255,255,255,0.13)', chip: 'rgba(255,255,255,0.08)',
        good: '#4ADE80', warn: '#FBBF24', bad: '#FB7185',
        status: 'NEW MEMBER'
    },
    warm: {
        bg1: '#2A1024', bg2: '#3B1D1A',
        glow1: 'rgba(251,146,60,0.36)', glow2: 'rgba(244,114,182,0.30)',
        accent1: '#FCD34D', accent2: '#FDA4AF',
        ring1: '#FCD34D', ring2: '#FB7185',
        text: '#FFFFFF', muted: 'rgba(255,241,230,0.66)',
        line: 'rgba(255,255,255,0.13)', chip: 'rgba(255,255,255,0.08)',
        good: '#4ADE80', warn: '#FCD34D', bad: '#FB7185',
        status: 'MEMBER LEFT'
    }
};

let lib;
let fontsDone = false;

function loadCanvas() {
    if (lib !== undefined) return lib;
    for (const name of ['@napi-rs/canvas', 'canvas']) {
        try { return (lib = require(name)); } catch { /* coba berikutnya */ }
    }
    return (lib = null);
}

/** Hook untuk test: paksa modul canvas (atau null untuk simulasi fallback). */
function setCanvas(v) { lib = v; if (v === null) fontsDone = false; }

function registerFonts() {
    if (fontsDone) return;
    const L = loadCanvas();
    if (!L) return;
    fontsDone = true;
    const dir = path.join(__dirname, '..', '..', '..', 'assets', 'fonts');
    if (!fs.existsSync(dir)) return;
    for (const f of fs.readdirSync(dir)) {
        if (!/\.(ttf|otf)$/i.test(f)) continue;
        const family = f.replace(/\.(ttf|otf)$/i, '').replace(/[-_]?(Regular|Bold|Medium|Light|Italic)$/i, '');
        try {
            if (L.GlobalFonts?.registerFromPath) L.GlobalFonts.registerFromPath(path.join(dir, f), family);
            else if (L.registerFont) L.registerFont(path.join(dir, f), { family });
        } catch { /* font rusak diabaikan */ }
    }
}

/** Buang emoji & karakter kontrol yang tidak bisa digambar canvas. */
const clean = (s) => String(s ?? '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{FE0F}\u{200D}\u{0000}-\u{001F}]/gu, '')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Kecilkan huruf sampai muat, lalu potong dengan elipsis. */
function fit(ctx, text, maxW, size, weight = '700', min = 11) {
    const t = String(text ?? '');
    for (let s = size; s >= min; s -= 2) {
        ctx.font = `${weight} ${s}px ${FONT}`;
        if (ctx.measureText(t).width <= maxW) return { text: t, size: s };
    }
    ctx.font = `${weight} ${min}px ${FONT}`;
    let cut = t;
    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxW) cut = cut.slice(0, -1);
    return { text: cut === t ? cut : `${cut}…`, size: min };
}

function text(ctx, str, x, y, maxW, size, weight = '600', color = '#FFFFFF', align = 'left') {
    const f = fit(ctx, str, maxW, size, weight, 10);
    ctx.font = `${weight} ${f.size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(f.text, x, y);
    ctx.textAlign = 'left';
    return f;
}

/** Bungkus kalimat jadi beberapa baris. */
function wrap(ctx, str, maxW, size, weight = '500', maxLines = 99) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const words = clean(str).split(' ').filter(Boolean);
    const out = [];
    let cur = '';
    for (const w of words) {
        const t = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(t).width <= maxW || !cur) cur = t;
        else { out.push(cur); cur = w; }
        if (out.length >= maxLines) break;
    }
    if (cur && out.length < maxLines) out.push(cur);
    return out;
}

function lines(ctx, arr, x, y, maxW, size, weight = '500', color = '#FFFFFF', gap = size + 9) {
    arr.forEach((ln, i) => text(ctx, ln, x, y + i * gap, maxW, size, weight, color));
    return y + arr.length * gap;
}

/** Path persegi sudut melengkung (kompatibel semua canvas). */
function rounded(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
}

/** Panel kaca: isi transparan, garis tipis, bayangan lembut, kilau atas. */
function glass(ctx, x, y, w, h, r = 26, fill = 'rgba(255,255,255,0.07)', T = THEMES.cool) {
    ctx.save();
    ctx.shadowColor = 'rgba(2,6,23,0.42)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = fill;
    rounded(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = T.line;
    rounded(ctx, x, y, w, h, r);
    ctx.stroke();
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + r, y + 1);
    ctx.lineTo(x + w - r, y + 1);
    ctx.stroke();
}

/** Aura cahaya lembut. */
function glow(ctx, cx, cy, radius, color) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
}

/** Latar gradient + aura. */
function background(ctx, w, h, T = THEMES.cool) {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, T.bg1);
    bg.addColorStop(1, T.bg2);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w - 80, 40, Math.min(340, w / 3), T.glow1);
    glow(ctx, 60, h - 30, Math.min(360, w / 2.8), T.glow2);
    glow(ctx, w / 2, h / 2, Math.min(280, w / 3.5), 'rgba(255,255,255,0.05)');
}

/** Pill kaca kecil (label + nilai). */
function pill(ctx, x, y, label, T = THEMES.cool, { size = 13, h = 30, pad = 14 } = {}) {
    const t = clean(label);
    ctx.font = `700 ${size}px ${FONT}`;
    const w = ctx.measureText(t).width + pad * 2;
    ctx.fillStyle = T.chip;
    rounded(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = T.line;
    rounded(ctx, x, y, w, h, h / 2);
    ctx.stroke();
    text(ctx, t, x + pad, y + h / 2 + size * 0.36, w - pad, size, '700', T.text);
    return w;
}

/** Progress bar melengkung dengan isi gradient. */
function bar(ctx, x, y, w, h, pct, T = THEMES.cool, color = null) {
    const p = Math.max(0, Math.min(1, Number(pct) || 0));
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    rounded(ctx, x, y, w, h, h / 2);
    ctx.fill();
    if (p > 0) {
        const g = ctx.createLinearGradient(x, 0, x + w, 0);
        g.addColorStop(0, color || T.accent1);
        g.addColorStop(1, color || T.accent2);
        ctx.fillStyle = g;
        rounded(ctx, x, y, Math.max(h, w * p), h, h / 2);
        ctx.fill();
    }
}

/** Label kecil untuk panel (titik aksen + huruf kapital). */
function label(ctx, str, x, y, T = THEMES.cool) {
    ctx.fillStyle = T.accent1;
    ctx.beginPath();
    ctx.arc(x + 3, y - 4, 4, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, clean(str).toUpperCase(), x + 16, y, 260, 13, '700', T.muted);
}

/** Header scene: eyebrow + judul + chip di kanan + garis aksen. */
function header(ctx, title, subtitle, chips = [], T = THEMES.cool, maxW = 918) {
    text(ctx, clean(title), 0, 0, 620, 30, '700', T.text);
    if (subtitle) text(ctx, clean(subtitle), 0, 24, 620, 14, '500', T.muted);
    let cx = maxW;
    for (const ch of chips.slice().reverse()) {
        ctx.font = `700 13px ${FONT}`;
        const w = Math.min(190, ctx.measureText(clean(ch)).width + 30);
        cx -= w + 8;
        pill(ctx, cx, -18, ch, T, { size: 12, h: 28 });
    }
    const g = ctx.createLinearGradient(0, 0, 280, 0);
    g.addColorStop(0, T.accent1);
    g.addColorStop(1, T.accent2);
    ctx.fillStyle = g;
    rounded(ctx, 0, 38, 280, 3, 2);
    ctx.fill();
}

function makeCanvas(w, h) {
    const L = loadCanvas();
    if (!L) { const e = new Error('Modul canvas belum terpasang'); e.code = 'NO_CANVAS'; throw e; }
    registerFonts();
    const canvas = L.createCanvas(w, h);
    return { L, canvas, ctx: canvas.getContext('2d') };
}

function toPng(canvas) {
    if (typeof canvas.toBuffer === 'function') return canvas.toBuffer('image/png');
    if (typeof canvas.encode === 'function') return canvas.encode('png');
    throw new Error('Canvas toBuffer tidak tersedia');
}

module.exports = {
    FONT, THEMES, loadCanvas, setCanvas, registerFonts, clean, fit, text, wrap, lines,
    rounded, glass, glow, background, pill, bar, label, header, makeCanvas, toPng
};
