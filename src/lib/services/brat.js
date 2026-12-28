const fs = require('fs');
const path = require('path');
const A = require('../core/aurora');

const DEFAULT_BG = '#FFFFFF';
const DEFAULT_INK = '#0B0D06';
const BRAT_GREEN = '#8ACE00';
const BRAT_INK = DEFAULT_INK;
const MAX_TEXT = 300;
const FONT_STACK = '"Brat Sans", "Arial Narrow", "Arial", "Helvetica Neue", "Noto Color Emoji", "DejaVu Sans", sans-serif';
const FONT_WEIGHT = 500;
const DEFAULT_SIZE = 1080;
const ROOT = path.join(__dirname, '..', '..', '..');
const FONT_CANDIDATES = [
    path.join(ROOT, 'assets', 'fonts', 'BratSans-Regular.ttf'),
    '/usr/share/fonts/opentype/urw-base35/NimbusSans-Regular.otf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
    '/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf',
    '/usr/share/fonts/truetype/freefont/FreeSans.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
];
const EMOJI_FONT_CANDIDATES = [
    path.join(ROOT, 'assets', 'fonts', 'NotoColorEmoji.ttf'),
    '/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf',
    '/usr/share/fonts/truetype/emoji/NotoColorEmoji.ttf',
    '/usr/share/fonts/noto/NotoColorEmoji.ttf'
];
const NAMED_COLORS = {
    putih: '#FFFFFF', white: '#FFFFFF',
    hitam: '#000000', black: '#000000',
    merah: '#EF4444', red: '#EF4444',
    pink: '#EC4899', fuchsia: '#D946EF',
    ungu: '#8B5CF6', purple: '#8B5CF6', violet: '#8B5CF6',
    biru: '#3B82F6', blue: '#3B82F6',
    langit: '#38BDF8', sky: '#38BDF8', cyan: '#06B6D4',
    hijau: '#22C55E', green: '#22C55E', lime: '#8ACE00',
    kuning: '#FACC15', yellow: '#FACC15', emas: '#F59E0B', gold: '#F59E0B',
    oranye: '#F97316', orange: '#F97316',
    coklat: '#92400E', brown: '#92400E',
    abu: '#94A3B8', 'abu-abu': '#94A3B8', gray: '#94A3B8', grey: '#94A3B8',
    tosca: '#14B8A6', teal: '#14B8A6', navy: '#0F172A', maroon: '#7F1D1D',
    krem: '#F5F5DC', cream: '#F5F5DC'
};

let bratFontReady = false;
function registerBratFont() {
    if (bratFontReady) return;
    bratFontReady = true;
    const L = A.loadCanvas();
    if (!L?.GlobalFonts?.registerFromPath) return;
    for (const file of FONT_CANDIDATES) {
        try {
            if (!fs.existsSync(file)) continue;
            L.GlobalFonts.registerFromPath(file, 'Brat Sans');
            break;
        } catch { /* coba kandidat berikutnya */ }
    }
    for (const file of EMOJI_FONT_CANDIDATES) {
        try {
            if (!fs.existsSync(file)) continue;
            L.GlobalFonts.registerFromPath(file, 'Noto Color Emoji');
            break;
        } catch { /* coba kandidat berikutnya */ }
    }
}

const STICKER_PACK = 'IsseiMD';
let artistDefault = 'IsseiMD';
function setDefaultAuthor(name) { artistDefault = String(name || 'IsseiMD'); }

function normalizeText(input) {
    return String(input ?? '')
        .replace(/\r/g, '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .split('\n')
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
        .trim()
        .toLowerCase();
}

function normalizeHex(hex) {
    let h = String(hex ?? '').trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return `#${h.toUpperCase()}`;
}

function parseColor(input) {
    const raw = String(input ?? '').trim().toLowerCase();
    if (!raw) return null;
    if (NAMED_COLORS[raw]) return NAMED_COLORS[raw];
    if (raw.startsWith('#')) return normalizeHex(raw);
    if (/^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(raw)) return normalizeHex(raw);
    return null;
}

function looksLikeColor(token) {
    const t = String(token ?? '').trim().toLowerCase();
    return Boolean(NAMED_COLORS[t] || /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(t));
}

function hexToRgb(hex) {
    const h = normalizeHex(hex) || '#FFFFFF';
    return {
        r: parseInt(h.slice(1, 3), 16),
        g: parseInt(h.slice(3, 5), 16),
        b: parseInt(h.slice(5, 7), 16)
    };
}

function luminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const f = (v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastInk(bg) {
    const L = luminance(bg);
    const againstBlack = (L + 0.05) / 0.05;
    const againstWhite = 1.05 / (L + 0.05);
    return againstBlack >= againstWhite ? DEFAULT_INK : '#FFFFFF';
}

function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function splitLongWord(ctx, word, maxWidth) {
    const chunks = [];
    let cur = '';
    for (const ch of Array.from(word)) {
        const test = cur + ch;
        if (cur && ctx.measureText(test).width > maxWidth) {
            chunks.push(cur);
            cur = ch;
        } else {
            cur = test;
        }
    }
    if (cur) chunks.push(cur);
    return chunks;
}

function isSymbolOnly(text) {
    const t = String(text || '').trim();
    return Boolean(t) && !/[\p{L}\p{N}]/u.test(t);
}

function tokenize(paragraph, breakSymbols = false) {
    if (!breakSymbols) return paragraph.split(/\s+/).filter(Boolean);
    const compact = paragraph.replace(/\s+/g, '');
    try {
        const seg = new Intl.Segmenter('id', { granularity: 'grapheme' });
        return Array.from(seg.segment(compact), (s) => s.segment).filter(Boolean);
    } catch {
        return Array.from(compact).filter(Boolean);
    }
}

function wrapLines(ctx, text, maxWidth, fontSize, fontWeight = FONT_WEIGHT, allowSplit = true, breakSymbols = false) {
    ctx.font = `${fontWeight} ${fontSize}px ${FONT_STACK}`;
    const out = [];
    const sep = breakSymbols ? '' : ' ';
    for (const paragraph of text.split('\n')) {
        const words = tokenize(paragraph, breakSymbols);
        if (!words.length) continue;
        let cur = '';
        for (const word of words) {
            const pieces = allowSplit && ctx.measureText(word).width > maxWidth ? splitLongWord(ctx, word, maxWidth) : [word];
            for (const piece of pieces) {
                const candidate = cur ? `${cur}${sep}${piece}` : piece;
                if (ctx.measureText(candidate).width <= maxWidth || !cur) {
                    cur = candidate;
                } else {
                    out.push(cur);
                    cur = piece;
                }
            }
        }
        if (cur) out.push(cur);
    }
    return out;
}

function wordsFit(ctx, text, maxWidth, fontSize, fontWeight = FONT_WEIGHT, breakSymbols = false) {
    ctx.font = `${fontWeight} ${fontSize}px ${FONT_STACK}`;
    return text.split('\n').every((line) => tokenize(line, breakSymbols).every((w) => !w || ctx.measureText(w).width <= maxWidth));
}

function layoutText(ctx, text, maxWidth, maxHeight, { min = 24, max = 800, step = 2, breakSymbols = false } = {}) {
    const factor = breakSymbols ? 1.12 : 0.94;
    let best = null;
    for (let size = max; size >= min; size -= step) {
        if (!wordsFit(ctx, text, maxWidth, size, FONT_WEIGHT, breakSymbols)) continue;
        const lineHeight = size * factor;
        const lines = wrapLines(ctx, text, maxWidth, size, FONT_WEIGHT, false, breakSymbols);
        if (!lines.length) continue;
        const height = lines.length * lineHeight;
        if (height <= maxHeight) {
            best = { size, lineHeight, lines };
            break;
        }
    }
    if (!best) {
        const size = min;
        const lineHeight = size * factor;
        best = { size, lineHeight, lines: wrapLines(ctx, text, maxWidth, size, FONT_WEIGHT, true, breakSymbols) };
    }
    return best;
}

function validateText(input) {
    const text = normalizeText(input);
    if (!text) { const e = new Error('Teks tidak boleh kosong.'); e.code = 'EMPTY_TEXT'; throw e; }
    if (text.length > MAX_TEXT) { const e = new Error(`Teks terlalu panjang (maks ${MAX_TEXT} karakter).`); e.code = 'TEXT_TOO_LONG'; throw e; }
    return text;
}

function paintBackground(ctx, dim, background, seedText = 'issei-brat') {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, dim, dim);
    const sheen = ctx.createLinearGradient(0, 0, dim, dim);
    sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
    sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.10)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, dim, dim);
    const shine = ctx.createRadialGradient(dim * 0.5, dim * 0.42, dim * 0.08, dim * 0.5, dim * 0.5, dim * 0.78);
    shine.addColorStop(0, 'rgba(255,255,255,0.12)');
    shine.addColorStop(0.52, 'rgba(255,255,255,0)');
    shine.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = shine;
    ctx.fillRect(0, 0, dim, dim);
    const rnd = mulberry32(hashSeed(seedText));
    const grains = Math.max(600, Math.round(dim * dim * 0.0011));
    for (let i = 0; i < grains; i++) {
        const x = rnd() * dim;
        const y = rnd() * dim;
        const light = rnd() > 0.5;
        ctx.fillStyle = light ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.045)';
        ctx.fillRect(x, y, 1.6, 1.6);
    }
}

function paintTextBlock(ctx, dim, layout, foreground) {
    ctx.fillStyle = foreground;
    ctx.strokeStyle = foreground;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.4, layout.size * 0.024);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${FONT_WEIGHT} ${layout.size}px ${FONT_STACK}`;
    const totalH = layout.lines.length * layout.lineHeight;
    let y = (dim - totalH) / 2 + layout.lineHeight / 2;
    for (const line of layout.lines) {
        ctx.fillText(line, dim / 2, y);
        ctx.strokeText(line, dim / 2, y);
        y += layout.lineHeight;
    }
}

function drawCover(input, { size = DEFAULT_SIZE, bg = DEFAULT_BG, ink = null } = {}) {
    const text = validateText(input);
    const background = parseColor(bg);
    if (!background) { const e = new Error(`Warna latar tidak valid: ${bg}`); e.code = 'INVALID_COLOR'; throw e; }
    const foreground = ink ? parseColor(ink) : contrastInk(background);
    if (!foreground) { const e = new Error(`Warna teks tidak valid: ${ink}`); e.code = 'INVALID_COLOR'; throw e; }

    const dim = Math.max(256, Math.min(2048, Math.round(Number(size) || DEFAULT_SIZE)));
    const { canvas, ctx } = A.makeCanvas(dim, dim);
    registerBratFont();
    paintBackground(ctx, dim, background, text);
    const maxW = dim * 0.86;
    const maxH = dim * 0.82;
    const layout = layoutText(ctx, text, maxW, maxH, { breakSymbols: isSymbolOnly(text) });
    paintTextBlock(ctx, dim, layout, foreground);
    return { canvas, png: A.toPng(canvas), text, size: dim, fontSize: layout.size, lines: layout.lines, bg: background, ink: foreground };
}

function renderTextPng(input, { size = DEFAULT_SIZE, ink = DEFAULT_INK } = {}) {
    const text = validateText(input);
    const foreground = parseColor(ink);
    if (!foreground) { const e = new Error(`Warna teks tidak valid: ${ink}`); e.code = 'INVALID_COLOR'; throw e; }
    const dim = Math.max(256, Math.min(2048, Math.round(Number(size) || DEFAULT_SIZE)));
    const { canvas, ctx } = A.makeCanvas(dim, dim);
    registerBratFont();
    ctx.clearRect(0, 0, dim, dim);
    const maxW = dim * 0.86;
    const maxH = dim * 0.82;
    const layout = layoutText(ctx, text, maxW, maxH, { breakSymbols: isSymbolOnly(text) });
    paintTextBlock(ctx, dim, layout, foreground);
    return { png: A.toPng(canvas), text, size: dim, fontSize: layout.size, lines: layout.lines, ink: foreground };
}

function syllableWeight(token) {
    const t = String(token || '');
    const letters = t.replace(/[^\p{L}]/gu, '');
    if (!letters) return Math.max(1, Array.from(t).length);
    if (!/[a-z\u00c0-\u024f]/i.test(letters)) return Math.max(1, Array.from(letters).length);
    const plain = Array.from(letters.normalize('NFD').replace(/[\u0300-\u036f]/g, '')).join('').toLowerCase();
    const groups = plain.match(/[aeiouy]+/g);
    let w = groups ? groups.length : 1;
    if (/[.!?]$/.test(t)) w += 0.6;
    else if (/[,;:]$/.test(t)) w += 0.35;
    return Math.max(1, w);
}

function buildWordLayout(input, { size = DEFAULT_SIZE, ink = DEFAULT_INK } = {}) {
    const text = validateText(input);
    const foreground = parseColor(ink);
    if (!foreground) { const e = new Error(`Warna teks tidak valid: ${ink}`); e.code = 'INVALID_COLOR'; throw e; }
    const dim = Math.max(256, Math.min(2048, Math.round(Number(size) || DEFAULT_SIZE)));
    const { ctx } = A.makeCanvas(dim, dim);
    registerBratFont();
    const maxW = dim * 0.86;
    const maxH = dim * 0.82;
    const symbolOnly = isSymbolOnly(text);
    const layout = layoutText(ctx, text, maxW, maxH, { breakSymbols: symbolOnly });
    const font = `${FONT_WEIGHT} ${layout.size}px ${FONT_STACK}`;
    ctx.font = font;
    const totalH = layout.lines.length * layout.lineHeight;
    const firstY = (dim - totalH) / 2 + layout.lineHeight / 2;
    const words = [];
    layout.lines.forEach((lineText, row) => {
        const lineW = ctx.measureText(lineText).width;
        const left = dim / 2 - lineW / 2;
        const y = firstY + row * layout.lineHeight;
        const tokens = symbolOnly ? tokenize(lineText, true) : lineText.split(' ').filter(Boolean);
        let prefix = '';
        for (const token of tokens) {
            if (prefix) prefix += symbolOnly ? '' : ' ';
            const x = left + ctx.measureText(prefix).width;
            const width = ctx.measureText(token).width;
            words.push({ text: token, x, y, width, weight: syllableWeight(token) });
            prefix += token;
        }
    });
    return {
        text, size: dim, fontSize: layout.size, lineHeight: layout.lineHeight,
        lines: layout.lines, ink: foreground, font, words
    };
}

function paintWordLayout(ctx, layout, visibleCount = Infinity, { alpha = 1, latestAlpha = 1 } = {}) {
    const words = layout?.words || [];
    if (!words.length) return;
    const n = Math.max(0, Math.min(words.length, Math.floor(visibleCount)));
    if (!n) return;
    ctx.save();
    ctx.fillStyle = layout.ink;
    ctx.strokeStyle = layout.ink;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1.4, layout.fontSize * 0.024);
    ctx.font = layout.font;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
        const w = words[i];
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha * (i === n - 1 ? latestAlpha : 1)));
        ctx.fillText(w.text, w.x, w.y);
        ctx.strokeText(w.text, w.x, w.y);
    }
    ctx.restore();
}

function renderBackgroundPng({ size = DEFAULT_SIZE, bg = DEFAULT_BG } = {}) {
    const background = parseColor(bg);
    if (!background) { const e = new Error(`Warna latar tidak valid: ${bg}`); e.code = 'INVALID_COLOR'; throw e; }
    const dim = Math.max(256, Math.min(2048, Math.round(Number(size) || DEFAULT_SIZE)));
    const { canvas, ctx } = A.makeCanvas(dim, dim);
    paintBackground(ctx, dim, background, 'issei-brat');
    return { png: A.toPng(canvas), bg: background, size: dim };
}

async function renderBrat(input, opts = {}) {
    const { png, text, size, fontSize, lines, bg, ink } = drawCover(input, opts);
    let out = png;
    try {
        const sharp = require('sharp');
        const blur = opts.blur === undefined ? 0.65 : Number(opts.blur);
        if (blur > 0) out = await sharp(png).blur(blur).png().toBuffer();
    } catch { /* sharp tidak tersedia → tetap pakai PNG canvas */ }
    return { buffer: out, png, text, size, fontSize, lines, bg, ink };
}

module.exports = {
    DEFAULT_BG, DEFAULT_INK, BRAT_GREEN, BRAT_INK, MAX_TEXT, FONT_STACK, FONT_WEIGHT, DEFAULT_SIZE, STICKER_PACK,
    NAMED_COLORS, normalizeHex, parseColor, looksLikeColor, hexToRgb, luminance, contrastInk,
    normalizeText, isSymbolOnly, tokenize, syllableWeight, hashSeed, mulberry32, wrapLines, wordsFit, layoutText, drawCover, renderTextPng, renderBackgroundPng, buildWordLayout, paintWordLayout, renderBrat, setDefaultAuthor, registerBratFont
};
