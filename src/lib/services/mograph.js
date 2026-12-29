const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const config = require('../../config');
const A = require('../core/aurora');
const brat = require('./brat');
const bv = require('./bratVideo');

const WIDTH = 720;
const HEIGHT = 552;
const FPS = 30;
const DEFAULT_ACCENT = '#E5383B';
const CHAT_BLUE = '#3E8BFF';
const SPOTIFY_GREEN = '#1DB954';
const WA_GREEN = '#00A884';
const IG_PINK = '#E1306C';
const YT_RED = '#FF0033';
const ART_FILE = path.join(__dirname, '..', '..', '..', 'assets', 'issei-art.jpg');
const PLATFORMS = [
    { icon: 'instagram', label: 'Instagram', color: '#E1306C' },
    { icon: 'tiktok', label: 'TikTok', color: '#25F4EE' },
    { icon: 'spotify', label: 'Spotify', color: '#1DB954' },
    { icon: 'youtube', label: 'YouTube', color: '#FF0033' },
    { icon: 'whatsapp', label: 'WhatsApp', color: '#25D366' },
    { icon: 'x', label: 'X', color: '#FFFFFF' },
    { icon: 'telegram', label: 'Telegram', color: '#2AABEE' },
    { icon: 'discord', label: 'Discord', color: '#5865F2' },
    { icon: 'apple', label: 'Apple Music', color: '#FA243C' },
    { icon: 'soundcloud', label: 'SoundCloud', color: '#FF5500' },
    { icon: 'threads', label: 'Threads', color: '#FFFFFF' }
];

const FONT_FILES = {
    'Mograph Sans': ['/usr/share/fonts/opentype/urw-base35/NimbusSans-Regular.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
    'Mograph Bold': ['/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
    'Mograph Italic': ['/usr/share/fonts/opentype/urw-base35/NimbusSans-BoldItalic.otf', '/usr/share/fonts/opentype/urw-base35/NimbusRoman-BoldItalic.otf'],
    'Mograph Narrow': ['/usr/share/fonts/opentype/urw-base35/NimbusSansNarrow-Bold.otf', '/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf'],
    'Mograph Mono': ['/usr/share/fonts/opentype/urw-base35/NimbusMonoPS-Regular.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'],
    'Noto Color Emoji': ['/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf']
};

const SANS = '"Mograph Sans", "DejaVu Sans", "Noto Color Emoji", sans-serif';
const BOLD = '"Mograph Bold", "Mograph Sans", "Noto Color Emoji", sans-serif';
const ITALIC = '"Mograph Italic", "Mograph Bold", "Noto Color Emoji", sans-serif';
const MONO = '"Mograph Mono", "DejaVu Sans Mono", "Noto Color Emoji", monospace';

const COMMENT_NAMES = ['Nadia', 'Raka', 'Alyaa', 'Bima', 'Sasa', 'Dewi', 'Fajar', 'Tari', 'Yoga', 'Kirana'];

const SCENE_MOODS = {
    tiktok: '#25F4EE',
    ig: '#E1306C',
    x: '#1D9BF0',
    spotify: '#1DB954',
    wa: '#25D366',
    yt: '#FF0033',
    telegram: '#2AABEE',
    discord: '#5865F2',
    apple: '#FA243C',
    soundcloud: '#FF5500',
    comments: '#8B5CF6',
    chat: '#3E8BFF',
    threads: '#3E8BFF',
    stack: '#E5383B'
};

const APP_BADGES = {
    stack: { icon: 'music', color: '#E5383B', x: WIDTH - 54, y: 47, size: 34 },
    tiktok: { icon: 'tiktok', color: '#25F4EE', x: 82, y: 34, size: 34 },
    ig: { icon: 'instagram', color: '#E1306C', x: 644, y: 52, size: 34 },
    spotify: { icon: 'spotify', color: '#1DB954', x: 46, y: 34, size: 28 },
    wa: { icon: 'whatsapp', color: '#25D366', x: 560, y: 51, size: 32 },
    yt: { icon: 'youtube', color: '#FF0033', x: 602, y: 30, size: 32 },
    telegram: { icon: 'telegram', color: '#2AABEE', x: 566, y: 49, size: 30 },
    apple: { icon: 'apple', color: '#FA243C', x: 606, y: 39, size: 30 },
    comments: { icon: 'comment', color: '#8B5CF6', x: 608, y: 210, size: 30 },
    chat: { icon: 'comment', color: '#3E8BFF', x: 592, y: 54, size: 30 }
};

const TRANSITION_BY_SCENE = {
    stack: 'zoom',
    tiktok: 'glitch',
    ig: 'flash',
    x: 'slash',
    spotify: 'orbit',
    wa: 'slide-up',
    yt: 'cinema',
    telegram: 'plane',
    discord: 'pixel',
    apple: 'focus',
    soundcloud: 'wave',
    comments: 'panel',
    chat: 'pop',
    threads: 'strip',
    outro: 'glitch'
};

const TRANSITION_DURATIONS = {
    zoom: 0.56,
    glitch: 0.58,
    flash: 0.48,
    slash: 0.54,
    orbit: 0.62,
    'slide-up': 0.52,
    cinema: 0.62,
    plane: 0.54,
    pixel: 0.58,
    focus: 0.62,
    wave: 0.64,
    panel: 0.52,
    pop: 0.46,
    strip: 0.56
};

let fontsReady = false;
function registerMographFonts() {
    if (fontsReady) return;
    fontsReady = true;
    const L = A.loadCanvas();
    if (!L?.GlobalFonts?.registerFromPath) return;
    for (const [family, files] of Object.entries(FONT_FILES)) {
        for (const file of files) {
            try {
                if (!fs.existsSync(file)) continue;
                L.GlobalFonts.registerFromPath(file, family);
                break;
            } catch { /* coba kandidat berikutnya */ }
        }
    }
}

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeInCubic = (x) => Math.pow(clamp(x), 3);
const easeOutQuint = (x) => 1 - Math.pow(1 - clamp(x), 5);
const easeInOutCubic = (x) => {
    const v = clamp(x);
    return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
};
const springOut = (x) => {
    const v = clamp(x);
    return 1 - Math.pow(1 - v, 4);
};

function rgba(hex, a) {
    const h = brat.parseColor(hex) || hex;
    const { r, g, b } = brat.hexToRgb(h);
    return `rgba(${r},${g},${b},${a})`;
}

function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Array.isArray(r) ? r : [r, r, r, r];
    const [tl, tr, br, bl] = rr.map((v) => Math.max(0, Math.min(Number(v) || 0, Math.min(w, h) / 2)));
    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
    ctx.lineTo(x + w, y + h - br);
    ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    ctx.lineTo(x + bl, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
    ctx.lineTo(x, y + tl);
    ctx.quadraticCurveTo(x, y, x + tl, y);
    ctx.closePath();
}

function clipText(text, max = 120) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
}

function wrapText(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let cur = '';
    for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        if (cur && ctx.measureText(test).width > maxWidth) {
            lines.push(cur);
            cur = w;
        } else {
            cur = test;
        }
    }
    if (cur) lines.push(cur);
    return lines;
}

function fitSingleLine(ctx, text, { family = BOLD, weight = 700, maxWidth, maxSize = 48, minSize = 18 }) {
    const t = String(text || '');
    let size = maxSize;
    for (; size > minSize; size -= 2) {
        ctx.font = `${weight} ${size}px ${family}`;
        if (ctx.measureText(t).width <= maxWidth) break;
    }
    return Math.max(minSize, size);
}

function fitWrapped(ctx, text, { family = BOLD, weight = 700, maxWidth, maxSize = 48, minSize = 18, maxLines = 2 }) {
    const t = String(text || '');
    let size = maxSize;
    for (; size > minSize; size -= 2) {
        ctx.font = `${weight} ${size}px ${family}`;
        const lines = wrapText(ctx, t, maxWidth);
        if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxWidth)) {
            return { size, lines };
        }
    }
    ctx.font = `${weight} ${minSize}px ${family}`;
    let lines = wrapText(ctx, t, maxWidth);
    if (lines.length > maxLines) {
        lines = lines.slice(0, maxLines);
        lines[maxLines - 1] = clipText(lines[maxLines - 1], Math.max(8, lines[maxLines - 1].length - 1));
    }
    return { size: minSize, lines };
}

function tidyLyric(input) {
    let s = String(input || '')
        .replace(/<(?:\d{1,3}:)?\d{1,2}:\d{2}(?:[.:]\d{1,3})?>/g, ' ')
        .replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g, ' ')
        .replace(/[\u2018\u2019\u02bc]/g, "'")
        .replace(/[\u201c\u201d]/g, '"')
        .replace(/\s+/g, ' ')
        .trim();
    if (!s) return '';
    if (/^\[(?:ar|ti|al|by|offset|re|ve|length):/i.test(s)) return '';
    s = s.replace(/\s+([,.;:!?])/g, '$1');
    s = s.replace(/([,;:])(?=[^\s\d])/g, '$1 ');
    s = s.replace(/\.{3,}/g, '…');
    s = s.replace(/\s*[—–]\s*/g, ' — ');
    s = s.replace(/\bi\b/g, 'I').replace(/\bi('(?:m|ll|ve|d))\b/gi, (m, tail) => `I${tail.toLowerCase()}`);
    const letters = s.replace(/[^\p{L}]/gu, '');
    const isAllCaps = letters.length > 1 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
    if (isAllCaps) {
        s = s.toLowerCase();
        s = s.replace(/(^|[.!?…]\s+|\s—\s+)(\p{L})/gu, (m, pre, ch) => pre + ch.toUpperCase());
        s = s.replace(/\bi\b/g, 'I').replace(/\bi('(?:m|ll|ve|d))\b/gi, (m, tail) => `I${tail.toLowerCase()}`);
    } else {
        s = s.replace(/^([^\p{L}\p{N}]*)(\p{Ll})/u, (m, pre, ch) => pre + ch.toUpperCase());
        s = s.replace(/([.!?…]\s+)(\p{Ll})/gu, (m, pre, ch) => pre + ch.toUpperCase());
    }
    return s;
}

function splitBubbles(text, maxWords = 5) {
    const words = String(text || '').replace(/\s+/g, ' ').trim().split(/\s+/).filter(Boolean);
    const n = words.length;
    if (!n) return [];
    if (n <= maxWords + 1) return [words.join(' ')];
    const chunks = Math.ceil(n / maxWords);
    const target = n / chunks;
    const dp = Array.from({ length: chunks + 1 }, () => new Array(n + 1).fill(Infinity));
    const prev = Array.from({ length: chunks + 1 }, () => new Array(n + 1).fill(-1));
    dp[0][0] = 0;
    for (let k = 1; k <= chunks; k++) {
        for (let j = 1; j <= n; j++) {
            for (let i = Math.max(0, j - maxWords); i < j; i++) {
                if (!Number.isFinite(dp[k - 1][i])) continue;
                const cnt = j - i;
                const before = words[i - 1] || '';
                const punct = /[,.;:!?…]$/.test(before);
                let cost = dp[k - 1][i] + Math.pow(cnt - target, 2);
                if (cnt === 1 && n > 2) cost += 18;
                if (i > 0) cost += punct ? -0.15 : 0.35;
                if (cost < dp[k][j]) {
                    dp[k][j] = cost;
                    prev[k][j] = i;
                }
            }
        }
    }
    if (!Number.isFinite(dp[chunks][n])) {
        const per = Math.ceil(n / chunks);
        const out = [];
        for (let i = 0; i < n; i += per) out.push(words.slice(i, i + per).join(' '));
        return out;
    }
    const out = [];
    let j = n;
    for (let k = chunks; k >= 1; k--) {
        const i = prev[k][j];
        out.unshift(words.slice(i, j).join(' '));
        j = i;
    }
    return out;
}

function hashOf(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function formatCompact(n) {
    const v = Math.max(0, Number(n) || 0);
    if (v >= 1000000) return `${(v / 1000000).toFixed(1).replace('.', ',').replace(',0', '')} jt`;
    if (v >= 1000) return `${(v / 1000).toFixed(1).replace('.', ',').replace(',0', '')} rb`;
    return String(Math.round(v));
}

function wrapBalanced(ctx, text, maxWidth, maxLines = 3) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    if (words.length === 1) return words;
    const space = ctx.measureText(' ').width;
    const widths = words.map((w) => ctx.measureText(w).width);
    const n = words.length;
    const maxL = Math.max(1, Math.min(maxLines, n));
    const lineWidth = (i, j) => {
        let w = 0;
        for (let k = i; k <= j; k++) w += widths[k];
        return w + space * (j - i);
    };
    const memo = new Map();
    const solve = (i, left) => {
        if (i >= n) return { cost: 0, lines: [] };
        if (left <= 0) return { cost: Infinity, lines: [] };
        const key = `${i}:${left}`;
        if (memo.has(key)) return memo.get(key);
        let best = { cost: Infinity, lines: [] };
        for (let j = i; j < n; j++) {
            const w = lineWidth(i, j);
            if (w > maxWidth && j > i) break;
            const slack = Math.max(0, maxWidth - w);
            const orphan = j === n - 1 && j === i && i > 0 && n > 2 ? maxWidth * maxWidth * 0.18 : 0;
            const lineCost = (w > maxWidth ? 1e9 : slack * slack * (j === n - 1 ? 1.1 : 1)) + orphan;
            const rest = j === n - 1 ? { cost: 0, lines: [] } : solve(j + 1, left - 1);
            if (!Number.isFinite(rest.cost)) continue;
            const cost = lineCost + rest.cost;
            if (cost < best.cost) {
                best = { cost, lines: [words.slice(i, j + 1).join(' ')].concat(rest.lines) };
            }
            if (w > maxWidth) break;
        }
        memo.set(key, best);
        return best;
    };
    const res = solve(0, maxL);
    if (res.lines.length && Number.isFinite(res.cost)) return res.lines;
    return wrapText(ctx, words.join(' '), maxWidth).slice(0, maxL);
}

function buildLyricLayout(ctx, text, opts = {}) {
    const {
        maxWidth = WIDTH - 120,
        maxLines = 2,
        preferredLines = Math.min(2, maxLines),
        maxSize = 64,
        minSize = 22,
        family = ITALIC,
        weight = 700
    } = opts;
    const clean = tidyLyric(text) || String(text || '').trim();
    ctx.save();
    let chosen = null;
    const singleFloor = Math.max(minSize, Math.round(maxSize * 0.68));
    for (let size = maxSize; size >= singleFloor; size -= 2) {
        ctx.font = `${weight} ${size}px ${family}`;
        if (ctx.measureText(clean).width <= maxWidth) {
            chosen = { size, lines: [clean] };
            break;
        }
    }
    if (!chosen) {
        let fallback = null;
        for (let size = maxSize; size >= minSize; size -= 2) {
            ctx.font = `${weight} ${size}px ${family}`;
            const tried = wrapBalanced(ctx, clean, maxWidth, maxLines);
            const widest = tried.reduce((m, l) => Math.max(m, ctx.measureText(l).width), 0);
            if (!tried.length || widest > maxWidth) continue;
            fallback = { size, lines: tried };
            if (tried.length <= preferredLines) {
                chosen = { size, lines: tried };
                break;
            }
        }
        if (!chosen) chosen = fallback || { size: minSize, lines: wrapBalanced(ctx, clean, maxWidth, maxLines) };
    }
    let size = chosen.size;
    let lines = chosen.lines.length ? chosen.lines : [clean];
    ctx.font = `${weight} ${size}px ${family}`;
    lines = lines.map((l) => {
        if (ctx.measureText(l).width <= maxWidth) return l;
        let s = l;
        while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
        return `${s.trimEnd()}…`;
    });
    ctx.restore();
    return {
        text: clean,
        size,
        lineH: Math.round(size * 1.16),
        lines,
        maxWidth,
        family,
        weight
    };
}

function buildTimedLyric(ctx, text, start, end, opts = {}) {
    const layout = buildLyricLayout(ctx, text, opts);
    const startSec = Number(start) || 0;
    const endSec = Number(end) || 0;
    const span = Math.max(0.12, endSec - startSec);
    const a = startSec;
    const b = Math.max(a + Math.min(0.1, span), Math.min(endSec - 0.02, startSec + span * 0.92));
    const wordsByLine = layout.lines.map((l) => l.split(/\s+/).filter(Boolean));
    const weightOf = (w) => brat.syllableWeight(w)
        + (/[,;:]$/.test(w) ? 0.35 : 0)
        + (/[.!?…]$/.test(w) ? 0.65 : 0)
        + (/[—–-]$/.test(w) ? 0.4 : 0);
    const total = wordsByLine.flat().reduce((n, w) => n + weightOf(w), 0) || 1;
    let cum = 0;
    ctx.save();
    ctx.font = `${layout.weight} ${layout.size}px ${layout.family}`;
    const gap = layout.size * 0.25;
    const timedLines = wordsByLine.map((ws, li) => {
        let x = 0;
        const words = ws.map((w) => {
            const ww = ctx.measureText(w).width;
            const sw = weightOf(w);
            const wStart = a + (b - a) * (cum / total);
            cum += sw;
            const wEnd = a + (b - a) * (cum / total);
            const item = { text: w, x, w: ww, start: wStart, end: Math.max(wStart + 0.08, wEnd) };
            x += ww + gap;
            return item;
        });
        const width = words.length ? words[words.length - 1].x + words[words.length - 1].w : 0;
        return { text: layout.lines[li], words, width };
    });
    ctx.restore();
    const width = Math.max(...timedLines.map((l) => l.width), 0);
    return { ...layout, timedLines, width, height: timedLines.length * layout.lineH, start: startSec, end: endSec };
}

function drawTimedLyric(ctx, L, t, opts = {}) {
    if (!L || !L.timedLines || !L.timedLines.length) return;
    const {
        cx = WIDTH / 2,
        cy = HEIGHT / 2,
        align = 'center',
        mode = 'reveal',
        accent = DEFAULT_ACCENT,
        color = '#FFFFFF',
        glow = 14,
        alpha = 1,
        dim = 0.32,
        pop = 0.06,
        echo = null,
        underline = false
    } = opts;
    const lines = L.timedLines;
    const top = cy - L.height / 2;
    ctx.save();
    ctx.globalAlpha *= clamp(alpha, 0, 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `${L.weight} ${L.size}px ${L.family}`;
    for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const ly = top + li * L.lineH + L.lineH / 2;
        const lx = align === 'center' ? cx - line.width / 2 : cx;
        for (const w of line.words) {
            let wordAlpha;
            let active = false;
            if (mode === 'karaoke') {
                if (t >= w.end) wordAlpha = 0.96;
                else if (t >= w.start) { wordAlpha = 1; active = true; }
                else wordAlpha = dim;
            } else {
                if (t < w.start) continue;
                wordAlpha = easeOutCubic(clamp((t - w.start + 0.04) / 0.11));
                active = t >= w.start && t < w.end;
            }
            if (wordAlpha <= 0.003) continue;
            const since = Math.max(0, t - w.start);
            const rise = active
                ? (1 - springOut(clamp(since / (mode === 'karaoke' ? 0.3 : 0.36)))) * L.size * (mode === 'karaoke' ? 0.08 : 0.14)
                : 0;
            const sc = active ? 1 + pop * 0.6 * (1 - easeOutCubic(clamp(since / 0.42))) : 1;
            const wx = lx + w.x;
            const wy = ly + rise;
            if (echo && active) {
                ctx.save();
                ctx.globalAlpha = clamp(alpha) * wordAlpha * 0.32;
                ctx.fillStyle = echo;
                ctx.fillText(w.text, wx + L.size * 0.06, wy + L.size * 0.035);
                ctx.restore();
            }
            ctx.save();
            ctx.globalAlpha = clamp(alpha) * wordAlpha;
            ctx.fillStyle = mode === 'karaoke' && active ? accent : color;
            ctx.translate(wx + w.w / 2, wy);
            ctx.scale(sc, sc);
            ctx.translate(-(wx + w.w / 2), -wy);
            if (active) {
                ctx.shadowColor = accent;
                ctx.shadowBlur = glow;
                ctx.shadowOffsetY = 0;
            } else if (glow > 0) {
                ctx.shadowColor = 'rgba(0,0,0,.3)';
                ctx.shadowBlur = L.size * 0.12;
                ctx.shadowOffsetY = L.size * 0.025;
            }
            ctx.fillText(w.text, wx, wy);
            ctx.restore();
            if (underline && mode === 'karaoke' && active) {
                const p = clamp((t - w.start) / Math.max(0.12, w.end - w.start));
                const bh = Math.max(2, L.size * 0.07);
                ctx.save();
                ctx.globalAlpha = clamp(alpha) * 0.92;
                ctx.fillStyle = accent;
                roundRectPath(ctx, wx, ly + L.size * 0.56, Math.max(4, w.w * p), bh, bh / 2);
                ctx.fill();
                ctx.restore();
            }
        }
    }
    ctx.restore();
}

function analyzeEnergy(audioPath, clipStart, duration, fps) {
    return new Promise((resolve) => {
        const sr = 8000;
        const rate = Math.max(12, Math.min(60, Number(fps) || FPS));
        const hop = Math.max(64, Math.floor(sr / rate));
        const empty = { e: [], k: [], frames: 0, fps: rate };
        let settled = false;
        const finish = (val) => { if (!settled) { settled = true; resolve(val); } };
        let ff;
        try {
            ff = spawn('ffmpeg', [
                '-v', 'error',
                '-ss', String(Math.max(0, Number(clipStart) || 0)),
                '-t', String(Math.max(0.25, Number(duration) || 0.25)),
                '-i', audioPath,
                '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'
            ], { stdio: ['ignore', 'pipe', 'ignore'] });
        } catch {
            finish(empty);
            return;
        }
        const chunks = [];
        const timer = setTimeout(() => { try { ff.kill('SIGKILL'); } catch { /* abaikan */ } finish(empty); }, 15000);
        ff.on('error', () => { clearTimeout(timer); finish(empty); });
        ff.stdout.on('data', (d) => chunks.push(d));
        ff.on('close', () => {
            clearTimeout(timer);
            try {
                const buf = Buffer.concat(chunks);
                const usable = Math.floor(buf.length / 4) * 4;
                if (usable < 4) return finish(empty);
                const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + usable);
                const samples = new Float32Array(ab);
                const frames = Math.max(1, Math.ceil(samples.length / hop));
                const rms = new Float32Array(frames);
                const low = new Float32Array(frames);
                const a = Math.exp(-2 * Math.PI * 110 / sr);
                let lp = 0;
                for (let f = 0; f < frames; f++) {
                    let sum = 0;
                    let lsum = 0;
                    const from = f * hop;
                    const to = Math.min(samples.length, from + hop);
                    for (let i = from; i < to; i++) {
                        const s = samples[i];
                        sum += s * s;
                        lp = a * lp + (1 - a) * s;
                        lsum += lp * lp;
                    }
                    const n = Math.max(1, to - from);
                    rms[f] = Math.sqrt(sum / n);
                    low[f] = Math.sqrt(lsum / n);
                }
                const percentile = (arr, p) => {
                    const sorted = Array.from(arr).sort((x, y) => x - y);
                    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)))] || 1e-5;
                };
                const rmsP = Math.max(1e-5, percentile(rms, 0.93));
                const lowP = Math.max(1e-5, percentile(low, 0.93));
                const e = new Array(frames);
                const k = new Array(frames);
                let er = 0;
                let ek = 0;
                for (let f = 0; f < frames; f++) {
                    const ne = Math.min(1, Math.pow(rms[f] / rmsP, 0.8));
                    const nk = Math.min(1, Math.pow(low[f] / lowP, 0.9));
                    er = Math.max(ne, er * 0.82);
                    ek = Math.max(nk, ek * 0.78);
                    e[f] = er;
                    k[f] = ek;
                }
                finish({ e, k, frames, fps: rate });
            } catch {
                finish(empty);
            }
        });
    });
}

function energyAt(meta, t, kind = 'e') {
    const damp = kind === 'k' ? 0.25 : 1;
    const en = meta?.energy;
    if (!en || !en.frames) {
        const w = 0.5 + 0.5 * Math.sin(Math.max(0, t) * 2.1);
        return (kind === 'k' ? 0.22 * w : 0.28 + 0.16 * w) * damp;
    }
    const arr = kind === 'k' ? en.k : en.e;
    const idx = Math.max(0, t) * en.fps;
    const i0 = Math.floor(idx);
    const frac = idx - i0;
    const a = arr[Math.max(0, Math.min(arr.length - 1, i0))] || 0;
    const b = arr[Math.max(0, Math.min(arr.length - 1, i0 + 1))] || a;
    return (a + (b - a) * frac) * damp;
}

function coverDraw(ctx, img, x, y, w, h, opts = {}) {
    if (!img) return false;
    const { zoom = 1, ox = 0.5, oy = 0.5, radius = 0, alpha = 1 } = opts;
    const iw = img.width || 0;
    const ih = img.height || 0;
    if (!iw || !ih) return false;
    const scale = Math.max(w / iw, h / ih) * zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = x + (w - dw) * ox;
    const dy = y + (h - dh) * oy;
    ctx.save();
    if (radius) {
        roundRectPath(ctx, x, y, w, h, radius);
        ctx.clip();
    }
    if (alpha < 1) ctx.globalAlpha *= clamp(alpha, 0, 1);
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
    return true;
}

function drawText(ctx, text, x, y, opts = {}) {
    if (text === null || text === undefined || text === '') return;
    const {
        size = 20,
        family = SANS,
        weight = 500,
        color = '#FFFFFF',
        align = 'left',
        baseline = 'middle',
        alpha = 1,
        glow = 0,
        glowColor = null,
        italic = false
    } = opts;
    ctx.save();
    ctx.globalAlpha *= clamp(alpha, 0, 1);
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillStyle = color;
    if (glow > 0) {
        ctx.shadowColor = glowColor || color;
        ctx.shadowBlur = glow;
    }
    ctx.fillText(String(text), x, y);
    ctx.restore();
}

function drawPill(ctx, x, y, w, h, opts = {}) {
    const { fill = 'rgba(255,255,255,.08)', stroke = null, radius = h / 2, lineWidth = 1.5 } = opts;
    ctx.save();
    if (fill) {
        ctx.fillStyle = fill;
        roundRectPath(ctx, x, y, w, h, radius);
        ctx.fill();
    }
    if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        roundRectPath(ctx, x, y, w, h, radius);
        ctx.stroke();
    }
    ctx.restore();
}

async function loadArtImage(L) {
    try {
        if (!fs.existsSync(ART_FILE)) return null;
        const buf = fs.readFileSync(ART_FILE);
        if (!buf.length) return null;
        return await L.loadImage(buf);
    } catch {
        return null;
    }
}

async function makeBlurredArt(L, img) {
    try {
        if (!img) return null;
        const small = A.makeCanvas(Math.round(WIDTH / 2), Math.round(HEIGHT / 2));
        coverDraw(small.ctx, img, 0, 0, small.canvas.width, small.canvas.height, { zoom: 1.15 });
        const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
        coverDraw(ctx, img, 0, 0, WIDTH, HEIGHT, { zoom: 1.2 });
        ctx.save();
        if ('filter' in ctx) ctx.filter = 'blur(18px)';
        ctx.globalAlpha = 0.94;
        ctx.drawImage(small.canvas, -20, -16, WIDTH + 40, HEIGHT + 32);
        ctx.restore();
        return await L.loadImage(canvas.toBuffer('image/png'));
    } catch {
        return null;
    }
}

function drawArtBackdrop(ctx, meta, t, opts = {}) {
    const {
        dim = 0.62,
        accentGlow = 0.16,
        glowColor = meta.accent,
        particles = 0,
        tint = null,
        bottomFade = null
    } = opts;
    if (meta.artBlur) {
        const z = 1.09 + 0.025 * Math.sin(t * 0.09);
        coverDraw(ctx, meta.artBlur, 0, 0, WIDTH, HEIGHT, {
            zoom: z,
            ox: 0.5 + 0.02 * Math.sin(t * 0.12),
            oy: 0.5 + 0.015 * Math.cos(t * 0.1)
        });
    } else {
        const g = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
        g.addColorStop(0, '#16111C');
        g.addColorStop(0.52, '#0B0B10');
        g.addColorStop(1, '#1B0E12');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    ctx.save();
    ctx.fillStyle = `rgba(6,6,10,${dim})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (tint) {
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    const kick = energyAt(meta, t, 'k');
    const cx = WIDTH * 0.5 + Math.sin(t * 0.33) * 64;
    const cy = HEIGHT * 0.44 + Math.cos(t * 0.27) * 42;
    const rg = ctx.createRadialGradient(cx, cy, 12, cx, cy, WIDTH * 0.74);
    rg.addColorStop(0, rgba(glowColor, accentGlow * (0.72 + 0.36 * kick)));
    rg.addColorStop(0.55, rgba(glowColor, accentGlow * 0.3));
    rg.addColorStop(1, rgba(glowColor, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (bottomFade) {
        const bg = ctx.createLinearGradient(0, HEIGHT * 0.36, 0, HEIGHT);
        bg.addColorStop(0, 'rgba(0,0,0,0)');
        bg.addColorStop(1, bottomFade);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    ctx.restore();
    if (particles) drawParticles(ctx, meta, t, { alpha: typeof particles === 'number' ? particles : 0.45 });
}

function makeParticles(count = 34) {
    const rnd = brat.mulberry32(0xC0FFEE);
    const out = [];
    for (let i = 0; i < count; i++) {
        out.push({
            x: rnd() * WIDTH,
            y: rnd() * (HEIGHT + 100),
            r: 0.8 + rnd() * 2.1,
            sp: 7 + rnd() * 26,
            wob: 0.3 + rnd() * 0.8,
            ph: rnd() * Math.PI * 2,
            tw: 0.6 + rnd() * 1.8,
            a: 0.24 + rnd() * 0.55,
            drift: 5 + rnd() * 18,
            accent: rnd() < 0.32,
            blur: rnd() < 0.22
        });
    }
    return out;
}

function drawParticles(ctx, meta, t, opts = {}) {
    const list = meta.particles || [];
    if (!list.length) return;
    const { alpha = 0.45, count = 0, sizeMul = 1 } = opts;
    const n = count > 0 ? Math.min(count, list.length) : list.length;
    ctx.save();
    for (let i = 0; i < n; i++) {
        const p = list[i];
        const range = HEIGHT + 100;
        const travel = ((p.y - t * p.sp) % range + range) % range;
        const y = travel - 50;
        const x = p.x + Math.sin(t * p.wob + p.ph) * p.drift;
        const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * p.tw + p.ph * 1.7));
        const a = alpha * p.a * tw;
        if (a <= 0.012) continue;
        ctx.globalAlpha = clamp(a);
        ctx.fillStyle = p.accent ? meta.accent : '#FFFFFF';
        if (p.blur) {
            ctx.shadowColor = p.accent ? meta.accent : '#FFFFFF';
            ctx.shadowBlur = 8;
        } else {
            ctx.shadowBlur = 0;
        }
        ctx.beginPath();
        ctx.arc(x, y, p.r * sizeMul, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function makeNoisePng(seed = 101) {
    const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    const rnd = brat.mulberry32(seed);
    for (let i = 0; i < 3000; i++) {
        const x = rnd() * WIDTH;
        const y = rnd() * HEIGHT;
        const light = rnd() > 0.48;
        ctx.fillStyle = light
            ? `rgba(255,255,255,${(0.025 + rnd() * 0.06).toFixed(3)})`
            : `rgba(0,0,0,${(0.03 + rnd() * 0.07).toFixed(3)})`;
        const s = 0.8 + rnd() * 1.4;
        ctx.fillRect(x, y, s, s);
    }
    return canvas.toBuffer('image/png');
}

function drawVignette(ctx, strength = 0.42) {
    const g = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.3, WIDTH / 2, HEIGHT / 2, WIDTH * 0.78);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.68, `rgba(0,0,0,${(strength * 0.35).toFixed(3)})`);
    g.addColorStop(1, `rgba(0,0,0,${strength})`);
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.restore();
}

function drawSceneAtmosphere(ctx, t, scene, meta, light = false) {
    const mood = SCENE_MOODS[scene.type] || meta.accent;
    const local = t - scene.start;

    const ax = WIDTH * (0.18 + 0.12 * Math.sin(t * 0.24 + scene.start * 0.7));
    const ay = HEIGHT * (0.22 + 0.1 * Math.cos(t * 0.19 + scene.start * 0.5));
    const aura = ctx.createRadialGradient(ax, ay, 0, ax, ay, WIDTH * 0.72);
    aura.addColorStop(0, rgba(mood, light ? 0.035 : 0.12));
    aura.addColorStop(0.55, rgba(mood, light ? 0.012 : 0.045));
    aura.addColorStop(1, rgba(mood, 0));
    ctx.save();
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const bx = WIDTH * (0.82 + 0.08 * Math.cos(t * 0.21 + 1.3));
    const by = HEIGHT * (0.8 + 0.08 * Math.sin(t * 0.17 + 0.8));
    const aura2 = ctx.createRadialGradient(bx, by, 0, bx, by, WIDTH * 0.56);
    aura2.addColorStop(0, rgba(meta.accent, light ? 0.025 : 0.08));
    aura2.addColorStop(1, rgba(meta.accent, 0));
    ctx.fillStyle = aura2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.restore();

    const lx = WIDTH * (0.5 + 0.45 * Math.sin(t * 0.14 + scene.start));
    const leak = ctx.createLinearGradient(lx - 190, 0, lx + 190, HEIGHT * 0.5);
    leak.addColorStop(0, rgba(mood, 0));
    leak.addColorStop(0.5, rgba(mood, light ? 0.03 : 0.065));
    leak.addColorStop(1, rgba(mood, 0));
    ctx.save();
    if (!light) ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = leak;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.restore();
    drawSparkles(ctx, t, scene, meta, light);

    if (!light && local >= 0.3 && local <= 1.5) {
        const p = clamp((local - 0.3) / 1.2);
        const sx = -WIDTH * 0.6 + WIDTH * 2.2 * easeOutCubic(p);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const band = ctx.createLinearGradient(sx - 140, 0, sx + 140, HEIGHT * 0.4);
        band.addColorStop(0, 'rgba(255,255,255,0)');
        band.addColorStop(0.5, 'rgba(255,255,255,.10)');
        band.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = band;
        ctx.beginPath();
        ctx.moveTo(sx - 90, 0);
        ctx.lineTo(sx + 90, 0);
        ctx.lineTo(sx - 180 + HEIGHT * 0.52, HEIGHT);
        ctx.lineTo(sx - 360 + HEIGHT * 0.52, HEIGHT);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    if (!light && UI_SCENES.has(scene.type) && scene.type !== 'comments') {
        drawParticles(ctx, meta, t, { alpha: 0.18, sizeMul: 0.8 });
    }
}

function drawSparkles(ctx, t, scene, meta, light = false) {
    const rnd = brat.mulberry32(hashOf(`${scene.type}|${scene.start.toFixed(2)}|sparkle`));
    ctx.save();
    for (let i = 0; i < 5; i++) {
        const x = 34 + rnd() * (WIDTH - 68);
        const y = 48 + rnd() * (HEIGHT - 96);
        const ph = rnd() * Math.PI * 2;
        const sp = 0.8 + rnd() * 1.4;
        const tw = Math.max(0, Math.sin(t * sp + ph));
        if (tw <= 0.05) continue;
        const size = (4 + rnd() * 4) * (0.5 + tw * 0.5);
        const alpha = (light ? 0.10 : 0.26) * tw;
        const color = i % 2 === 0 ? '#FFFFFF' : (SCENE_MOODS[scene.type] || meta.accent);
        ctx.globalAlpha = clamp(alpha);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(x, y - size);
        ctx.quadraticCurveTo(x + size * 0.18, y - size * 0.18, x + size, y);
        ctx.quadraticCurveTo(x + size * 0.18, y + size * 0.18, x, y + size);
        ctx.quadraticCurveTo(x - size * 0.18, y + size * 0.18, x - size, y);
        ctx.quadraticCurveTo(x - size * 0.18, y - size * 0.18, x, y - size);
        ctx.fill();
    }
    ctx.restore();
}

function drawIcon(ctx, type, x, y, size = 24, color = '#FFFFFF', opts = {}) {
    const s = size / 24;
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(s, s);
    ctx.lineWidth = opts.lineWidth || 2;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const filled = Boolean(opts.fill);
    switch (type) {
        case 'back':
        case 'chevron':
            ctx.beginPath();
            ctx.moveTo(15, 5);
            ctx.lineTo(8, 12);
            ctx.lineTo(15, 19);
            ctx.stroke();
            break;
        case 'close':
            ctx.beginPath();
            ctx.moveTo(6, 6);
            ctx.lineTo(18, 18);
            ctx.moveTo(18, 6);
            ctx.lineTo(6, 18);
            ctx.stroke();
            break;
        case 'search':
            ctx.beginPath();
            ctx.arc(10.5, 10.5, 6.4, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(15.4, 15.4);
            ctx.lineTo(21, 21);
            ctx.stroke();
            break;
        case 'menu':
            ctx.beginPath();
            ctx.moveTo(4, 7);
            ctx.lineTo(20, 7);
            ctx.moveTo(4, 12);
            ctx.lineTo(20, 12);
            ctx.moveTo(4, 17);
            ctx.lineTo(20, 17);
            ctx.stroke();
            break;
        case 'dots':
            ctx.beginPath();
            ctx.arc(5, 12, 1.7, 0, Math.PI * 2);
            ctx.arc(12, 12, 1.7, 0, Math.PI * 2);
            ctx.arc(19, 12, 1.7, 0, Math.PI * 2);
            ctx.fill();
            break;
        case 'phone':
            ctx.beginPath();
            ctx.moveTo(5.2, 3.8);
            ctx.quadraticCurveTo(3.6, 4.6, 4.2, 8.2);
            ctx.quadraticCurveTo(6.2, 16.4, 15.8, 19.8);
            ctx.quadraticCurveTo(19.4, 20.4, 20.2, 18.8);
            ctx.lineTo(20.6, 16.2);
            ctx.lineTo(15.8, 14.6);
            ctx.lineTo(13.8, 16.6);
            ctx.quadraticCurveTo(10.8, 15, 8.4, 12.2);
            ctx.lineTo(10.4, 10.2);
            ctx.lineTo(8.8, 5.4);
            ctx.quadraticCurveTo(7.6, 3.4, 5.2, 3.8);
            ctx.closePath();
            if (filled) ctx.fill();
            else ctx.stroke();
            break;
        case 'video':
            roundRectPath(ctx, 3, 7, 13, 10, 3);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(16, 10.5);
            ctx.lineTo(21, 7.5);
            ctx.lineTo(21, 16.5);
            ctx.lineTo(16, 13.5);
            ctx.closePath();
            ctx.fill();
            break;
        case 'plus':
            ctx.beginPath();
            ctx.arc(12, 12, 9, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(12, 8);
            ctx.lineTo(12, 16);
            ctx.moveTo(8, 12);
            ctx.lineTo(16, 12);
            ctx.stroke();
            break;
        case 'mic':
            roundRectPath(ctx, 9, 3, 6, 11, 3);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(12, 11, 7, 0.15 * Math.PI, 0.85 * Math.PI);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(12, 18);
            ctx.lineTo(12, 21);
            ctx.stroke();
            break;
        case 'camera':
            roundRectPath(ctx, 3, 7, 18, 13, 4);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(12, 13.5, 3.4, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(8, 7);
            ctx.lineTo(9.4, 4.5);
            ctx.lineTo(14.6, 4.5);
            ctx.lineTo(16, 7);
            ctx.stroke();
            break;
        case 'instagram':
            roundRectPath(ctx, 3.5, 3.5, 17, 17, 5);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(12, 12, 4.2, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(17, 7, 1.1, 0, Math.PI * 2);
            ctx.fill();
            break;
        case 'heart':
            ctx.beginPath();
            ctx.moveTo(12, 20.5);
            ctx.bezierCurveTo(4, 15, 2.5, 10.8, 3.2, 7.8);
            ctx.bezierCurveTo(4.2, 4.2, 9, 3.2, 12, 7);
            ctx.bezierCurveTo(15, 3.2, 19.8, 4.2, 20.8, 7.8);
            ctx.bezierCurveTo(21.5, 10.8, 20, 15, 12, 20.5);
            ctx.closePath();
            if (opts.outline) ctx.stroke();
            else ctx.fill();
            break;
        case 'comment':
            roundRectPath(ctx, 3, 4, 18, 13, 4);
            if (filled) {
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(8, 16.5);
                ctx.lineTo(6.6, 21);
                ctx.lineTo(12.5, 16.5);
                ctx.closePath();
                ctx.fill();
            } else {
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(8, 17);
                ctx.lineTo(7, 21);
                ctx.lineTo(12, 17);
                ctx.stroke();
            }
            break;
        case 'send':
            ctx.beginPath();
            ctx.moveTo(21, 3);
            ctx.lineTo(3, 10.6);
            ctx.lineTo(10.4, 12.9);
            ctx.lineTo(12.8, 20.6);
            ctx.closePath();
            ctx.moveTo(21, 3);
            ctx.lineTo(10.4, 12.9);
            if (filled) ctx.fill();
            else ctx.stroke();
            break;
        case 'bookmark':
            ctx.beginPath();
            ctx.moveTo(6, 3.5);
            ctx.lineTo(18, 3.5);
            ctx.lineTo(18, 21);
            ctx.lineTo(12, 16.6);
            ctx.lineTo(6, 21);
            ctx.closePath();
            if (filled) ctx.fill();
            else ctx.stroke();
            break;
        case 'play':
            ctx.beginPath();
            ctx.moveTo(8.5, 5);
            ctx.lineTo(19, 12);
            ctx.lineTo(8.5, 19);
            ctx.closePath();
            ctx.fill();
            break;
        case 'pause':
            roundRectPath(ctx, 7, 5, 3.4, 14, 1.5);
            ctx.fill();
            roundRectPath(ctx, 13.6, 5, 3.4, 14, 1.5);
            ctx.fill();
            break;
        case 'prev':
            ctx.beginPath();
            ctx.moveTo(6, 5);
            ctx.lineTo(6, 19);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(18, 5.5);
            ctx.lineTo(9.5, 12);
            ctx.lineTo(18, 18.5);
            ctx.closePath();
            ctx.fill();
            break;
        case 'next':
            ctx.beginPath();
            ctx.moveTo(18, 5);
            ctx.lineTo(18, 19);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(6, 5.5);
            ctx.lineTo(14.5, 12);
            ctx.lineTo(6, 18.5);
            ctx.closePath();
            ctx.fill();
            break;
        case 'shuffle':
            ctx.beginPath();
            ctx.moveTo(3, 7);
            ctx.lineTo(8, 7);
            ctx.lineTo(16, 17);
            ctx.lineTo(21, 17);
            ctx.moveTo(3, 17);
            ctx.lineTo(8, 17);
            ctx.lineTo(11, 13);
            ctx.moveTo(13, 10);
            ctx.lineTo(16, 7);
            ctx.lineTo(21, 7);
            ctx.moveTo(18, 4);
            ctx.lineTo(21, 7);
            ctx.lineTo(18, 10);
            ctx.moveTo(18, 14);
            ctx.lineTo(21, 17);
            ctx.lineTo(18, 20);
            ctx.stroke();
            break;
        case 'repeat':
            ctx.beginPath();
            ctx.moveTo(4, 11);
            ctx.lineTo(4, 9);
            ctx.quadraticCurveTo(4, 7, 6, 7);
            ctx.lineTo(18, 7);
            ctx.moveTo(18, 7);
            ctx.lineTo(15, 4);
            ctx.moveTo(18, 7);
            ctx.lineTo(15, 10);
            ctx.moveTo(20, 13);
            ctx.lineTo(20, 15);
            ctx.quadraticCurveTo(20, 17, 18, 17);
            ctx.lineTo(6, 17);
            ctx.moveTo(6, 17);
            ctx.lineTo(9, 14);
            ctx.moveTo(6, 17);
            ctx.lineTo(9, 20);
            ctx.stroke();
            break;
        case 'check':
            ctx.beginPath();
            ctx.moveTo(5, 12.5);
            ctx.lineTo(10, 17.5);
            ctx.lineTo(19, 7);
            ctx.stroke();
            break;
        case 'checks':
            ctx.beginPath();
            ctx.moveTo(2.5, 12.5);
            ctx.lineTo(7, 17);
            ctx.lineTo(15, 7.5);
            ctx.moveTo(8.5, 12.5);
            ctx.lineTo(12.5, 17);
            ctx.lineTo(21.5, 7);
            ctx.stroke();
            break;
        case 'bell':
            ctx.beginPath();
            ctx.moveTo(6, 17);
            ctx.lineTo(18, 17);
            ctx.quadraticCurveTo(16.5, 15.5, 16.5, 11);
            ctx.quadraticCurveTo(16.5, 5.5, 12, 5.5);
            ctx.quadraticCurveTo(7.5, 5.5, 7.5, 11);
            ctx.quadraticCurveTo(7.5, 15.5, 6, 17);
            ctx.closePath();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(12, 18.6, 1.7, 0, Math.PI);
            ctx.stroke();
            break;
        case 'like':
            roundRectPath(ctx, 3, 10.5, 4.2, 9.5, 1.4);
            if (filled) ctx.fill();
            else ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(7.2, 10.5);
            ctx.lineTo(10.6, 4.2);
            ctx.quadraticCurveTo(11.1, 3.2, 12.2, 3.2);
            ctx.quadraticCurveTo(13.6, 3.2, 13.4, 5.2);
            ctx.lineTo(12.6, 9);
            ctx.lineTo(18.2, 9);
            ctx.quadraticCurveTo(20.8, 9, 20.3, 11.6);
            ctx.lineTo(19, 17.8);
            ctx.quadraticCurveTo(18.5, 20, 16.2, 20);
            ctx.lineTo(7.2, 20);
            ctx.closePath();
            if (filled) ctx.fill();
            else ctx.stroke();
            break;
        case 'share':
            ctx.beginPath();
            ctx.moveTo(12, 15);
            ctx.lineTo(12, 4);
            ctx.moveTo(8, 7.5);
            ctx.lineTo(12, 3.5);
            ctx.lineTo(16, 7.5);
            ctx.moveTo(6, 12);
            ctx.lineTo(5.5, 12);
            ctx.quadraticCurveTo(4, 12, 4, 14);
            ctx.lineTo(4, 19);
            ctx.quadraticCurveTo(4, 20.5, 6, 20.5);
            ctx.lineTo(18, 20.5);
            ctx.quadraticCurveTo(20, 20.5, 20, 19);
            ctx.lineTo(20, 14);
            ctx.quadraticCurveTo(20, 12, 18, 12);
            ctx.lineTo(17, 12);
            ctx.stroke();
            break;
        case 'globe':
            ctx.beginPath();
            ctx.arc(12, 12, 9, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(12, 12, 4, 9, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(3.5, 12);
            ctx.lineTo(20.5, 12);
            ctx.stroke();
            break;
        case 'emoji':
            ctx.beginPath();
            ctx.arc(12, 12, 9, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(9, 10, 1.2, 0, Math.PI * 2);
            ctx.arc(15, 10, 1.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(12, 13, 4.6, 0.15 * Math.PI, 0.85 * Math.PI);
            ctx.stroke();
            break;
        case 'cast':
            ctx.beginPath();
            ctx.moveTo(3, 9);
            ctx.lineTo(3, 5);
            ctx.lineTo(21, 5);
            ctx.lineTo(21, 19);
            ctx.lineTo(12, 19);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(3, 19, 3, -Math.PI / 2, 0);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(3, 19, 7, -Math.PI / 2, 0);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(3, 19, 1.2, 0, Math.PI * 2);
            ctx.fill();
            break;
        case 'music':
            ctx.beginPath();
            ctx.ellipse(8, 17, 3.4, 2.6, -0.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(17, 15, 3.4, 2.6, -0.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(10.8, 16.6);
            ctx.lineTo(10.8, 5);
            ctx.lineTo(20, 3);
            ctx.lineTo(20, 14.6);
            ctx.stroke();
            break;
        case 'spotify':
            ctx.beginPath();
            ctx.arc(12, 12, 9.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(6.6, 10);
            ctx.quadraticCurveTo(12, 8, 17.4, 10.5);
            ctx.moveTo(7, 13.2);
            ctx.quadraticCurveTo(11.8, 11.5, 16.4, 13.7);
            ctx.moveTo(7.8, 16.2);
            ctx.quadraticCurveTo(11.5, 15, 15.2, 16.7);
            ctx.stroke();
            break;
        case 'whatsapp':
            ctx.beginPath();
            ctx.arc(12, 12, 9, 0.3 * Math.PI, 2.3 * Math.PI);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(4.3, 19.7);
            ctx.lineTo(6.1, 15.2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(9.5, 8.5);
            ctx.lineTo(11.2, 8.2);
            ctx.lineTo(12, 10.2);
            ctx.lineTo(10.8, 11.2);
            ctx.quadraticCurveTo(11.6, 13.2, 13.5, 14);
            ctx.lineTo(14.5, 12.8);
            ctx.lineTo(16.5, 13.6);
            ctx.lineTo(16.2, 15.2);
            ctx.quadraticCurveTo(15.8, 16.4, 14.2, 16.2);
            ctx.quadraticCurveTo(10, 15.5, 8.2, 11.2);
            ctx.quadraticCurveTo(8, 9.2, 9.5, 8.5);
            ctx.closePath();
            ctx.fill();
            break;
        case 'youtube':
            roundRectPath(ctx, 2.5, 5, 19, 14, 4);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(10, 9);
            ctx.lineTo(15.5, 12);
            ctx.lineTo(10, 15);
            ctx.closePath();
            ctx.fill();
            break;
        case 'tiktok':
            ctx.beginPath();
            ctx.ellipse(8.5, 17, 3.4, 3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(11.2, 17);
            ctx.lineTo(11.2, 4.5);
            ctx.quadraticCurveTo(13.4, 8.2, 18, 8.6);
            ctx.lineTo(18, 12);
            ctx.quadraticCurveTo(14.2, 11.7, 12, 9.6);
            ctx.lineTo(12, 17);
            ctx.closePath();
            ctx.fill();
            break;
        case 'x':
            ctx.lineWidth = Math.max(2.6, opts.lineWidth || 2);
            ctx.beginPath();
            ctx.moveTo(4, 4);
            ctx.lineTo(20, 20);
            ctx.moveTo(20, 4);
            ctx.lineTo(4, 20);
            ctx.stroke();
            break;
        case 'telegram':
            ctx.beginPath();
            ctx.moveTo(21, 3.5);
            ctx.lineTo(3, 10.8);
            ctx.lineTo(10.2, 13);
            ctx.lineTo(12.6, 20.5);
            ctx.closePath();
            ctx.moveTo(21, 3.5);
            ctx.lineTo(10.2, 13);
            ctx.fill();
            break;
        case 'discord':
            ctx.beginPath();
            ctx.moveTo(6, 6.5);
            ctx.quadraticCurveTo(12, 4.2, 18, 6.5);
            ctx.quadraticCurveTo(21.4, 12, 18.6, 17.2);
            ctx.quadraticCurveTo(15.4, 19.2, 14.4, 17.6);
            ctx.lineTo(13.4, 16.6);
            ctx.lineTo(10.6, 16.6);
            ctx.lineTo(9.6, 17.6);
            ctx.quadraticCurveTo(8.6, 19.2, 5.4, 17.2);
            ctx.quadraticCurveTo(2.6, 12, 6, 6.5);
            ctx.closePath();
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(9, 11.6, 1.5, 0, Math.PI * 2);
            ctx.arc(15, 11.6, 1.5, 0, Math.PI * 2);
            ctx.fill();
            break;
        case 'soundcloud':
            ctx.beginPath();
            ctx.arc(8.5, 14.2, 4.2, Math.PI * 0.5, Math.PI * 1.75);
            ctx.arc(12.5, 11.4, 5.2, Math.PI, Math.PI * 1.72);
            ctx.arc(18.4, 14.4, 3.7, Math.PI * 1.4, Math.PI * 0.5);
            ctx.lineTo(8.5, 18.2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(5, 20.5);
            ctx.lineTo(5, 15.5);
            ctx.moveTo(8, 20.5);
            ctx.lineTo(8, 11.5);
            ctx.moveTo(11, 20.5);
            ctx.lineTo(11, 12.5);
            ctx.stroke();
            break;
        case 'apple':
            ctx.beginPath();
            ctx.moveTo(12, 7.2);
            ctx.bezierCurveTo(10.6, 6.2, 8.4, 6.4, 7.2, 8.2);
            ctx.bezierCurveTo(5.4, 10.8, 5.8, 15, 7.8, 18);
            ctx.bezierCurveTo(8.8, 19.6, 10.2, 20.8, 12, 20.4);
            ctx.bezierCurveTo(13.8, 20.8, 15.2, 19.6, 16.2, 18);
            ctx.bezierCurveTo(18.2, 15, 18.6, 10.8, 16.8, 8.2);
            ctx.bezierCurveTo(15.6, 6.4, 13.4, 6.2, 12, 7.2);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(12, 7.2);
            ctx.quadraticCurveTo(12.2, 4.6, 14.8, 4);
            ctx.quadraticCurveTo(14.6, 6.6, 12, 7.2);
            ctx.closePath();
            ctx.fill();
            break;
        case 'threads':
            ctx.save();
            ctx.font = `700 22px ${SANS}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('@', 12, 13);
            ctx.restore();
            break;
        default:
            break;
    }
    ctx.restore();
}

function drawAppBadge(ctx, t, scene, meta) {
    const spec = APP_BADGES[scene.type];
    if (!spec) return;
    const local = t - scene.start;
    const appear = easeOutCubic(clamp(local / 0.22));
    if (appear <= 0.01) return;
    const pop = springOut(clamp(local / 0.46));
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + (hashOf(scene.type) % 7));
    const light = scene.type === 'chat' || scene.type === 'threads';
    const r = spec.size / 2;
    ctx.save();
    ctx.globalAlpha = appear;
    ctx.translate(spec.x, spec.y);
    const scale = 0.78 + 0.22 * pop;
    ctx.scale(scale, scale);
    ctx.shadowColor = rgba(spec.color, 0.5 + 0.2 * pulse);
    ctx.shadowBlur = 14 + 5 * pulse;
    ctx.fillStyle = light ? 'rgba(255,255,255,.92)' : 'rgba(9,9,15,.68)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgba(spec.color, 0.82);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = rgba('#FFFFFF', light ? 0.34 : 0.72);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r + 3.4, -0.65 + t * 0.85, 0.45 + t * 0.85);
    ctx.stroke();
    drawIcon(ctx, spec.icon, 0, 0, spec.size * 0.56, spec.color, { lineWidth: 2 });
    ctx.restore();
}

function drawIntroIconOrbit(ctx, t) {
    const apps = [
        { icon: 'tiktok', color: '#25F4EE' },
        { icon: 'instagram', color: '#E1306C' },
        { icon: 'spotify', color: '#1DB954' },
        { icon: 'youtube', color: '#FF0033' },
        { icon: 'whatsapp', color: '#25D366' }
    ];
    const appear = easeOutCubic(clamp((t - 0.22) / 0.55));
    if (appear <= 0.01) return;
    const cx = WIDTH / 2;
    const cy = 124;
    const rx = 166;
    const ry = 76;
    for (let i = 0; i < apps.length; i++) {
        const a = apps[i];
        const ang = -Math.PI / 2 + (i / apps.length) * Math.PI * 2 + t * 0.24;
        const x = cx + Math.cos(ang) * rx;
        const y = cy + Math.sin(ang) * ry;
        const depth = (Math.sin(ang) + 1) / 2;
        const size = 22 + depth * 7;
        const r = size / 2;
        ctx.save();
        ctx.globalAlpha = appear * (0.5 + 0.42 * depth);
        ctx.translate(x, y);
        ctx.fillStyle = 'rgba(8,8,14,.62)';
        ctx.beginPath();
        ctx.arc(0, 0, r + 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = rgba(a.color, 0.7);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
        ctx.stroke();
        drawIcon(ctx, a.icon, 0, 0, size, a.color, { lineWidth: 2 });
        ctx.restore();
    }
}

function drawIntro(ctx, t, scene, meta) {
    drawArtBackdrop(ctx, meta, t, { dim: 0.62, accentGlow: 0.2 });
    drawParticles(ctx, meta, t, { alpha: 0.5 });
    const kick = energyAt(meta, t, 'k');
    const cx = WIDTH / 2;
    const tileBase = 102;
    const tile = tileBase * (1 + 0.025 * kick);
    const tileIn = springOut(clamp((t - 0.04) / 0.6));
    const tileY = 124 + (1 - tileIn) * 24;
    ctx.save();
    ctx.translate(cx, tileY);
    ctx.scale(Math.max(0.001, tileIn), Math.max(0.001, tileIn));
    ctx.shadowColor = rgba(meta.accent, 0.65);
    ctx.shadowBlur = 34;
    ctx.fillStyle = '#121218';
    roundRectPath(ctx, -tile / 2, -tile / 2, tile, tile, 28);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (meta.artImg && coverDraw(ctx, meta.artImg, -tile / 2, -tile / 2, tile, tile, { radius: 28, zoom: 1.04 })) {
        /* artwork terpasang */
    } else {
        const g = ctx.createLinearGradient(-tile / 2, -tile / 2, tile / 2, tile / 2);
        g.addColorStop(0, meta.accent);
        g.addColorStop(1, '#1A1016');
        ctx.fillStyle = g;
        roundRectPath(ctx, -tile / 2, -tile / 2, tile, tile, 28);
        ctx.fill();
        drawText(ctx, (meta.brandWord[0] || 'M').toUpperCase(), 0, 2, { size: 52, family: ITALIC, weight: 700, align: 'center' });
    }
    ctx.strokeStyle = 'rgba(255,255,255,.82)';
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, -tile / 2, -tile / 2, tile, tile, 28);
    ctx.stroke();
    ctx.restore();

    drawIntroIconOrbit(ctx, t);

    const rows = [
        { y: 222, kind: 'handle' },
        { y: 270, kind: 'title' },
        { y: 318, kind: 'present' },
        { y: 396, kind: 'now' }
    ];
    for (let i = 0; i < scene.items.length && i < rows.length; i++) {
        const item = scene.items[i];
        const local = t - item.at;
        if (local < 0) continue;
        const a = easeOutCubic(clamp(local / 0.24));
        const pop = springOut(clamp(local / 0.52));
        const dy = (1 - pop) * 28;
        const sc = 0.86 + 0.14 * pop;
        const blur = (1 - easeOutCubic(clamp(local / 0.34))) * 7;
        const row = rows[i];
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(cx, row.y + dy);
        ctx.scale(sc, sc);
        if (blur > 0.08 && 'filter' in ctx) ctx.filter = `blur(${blur.toFixed(1)}px)`;
        if (row.kind === 'handle') {
            const label = `@${meta.handle}`;
            const tw = (() => { ctx.font = `600 22px ${BOLD}`; return ctx.measureText(label).width; })();
            ctx.fillStyle = meta.accent;
            ctx.beginPath();
            ctx.arc(-tw / 2 - 18, 0, 3.2, 0, Math.PI * 2);
            ctx.arc(tw / 2 + 18, 0, 3.2, 0, Math.PI * 2);
            ctx.fill();
            drawText(ctx, label, 0, 1, { size: 22, family: BOLD, weight: 600, color: 'rgba(255,255,255,.78)', align: 'center' });
        } else if (row.kind === 'title') {
            const size = fitSingleLine(ctx, item.text, { family: ITALIC, weight: 700, maxWidth: 630, maxSize: 46, minSize: 26 });
            drawText(ctx, item.text, 0, 1, { size, family: ITALIC, weight: 700, color: '#FFFFFF', align: 'center', glow: 20, glowColor: meta.accent });
        } else if (row.kind === 'present') {
            const label = 'present';
            const tw = (() => { ctx.font = `500 20px ${SANS}`; return ctx.measureText(label).width; })();
            ctx.strokeStyle = rgba('#FFFFFF', 0.4);
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(-tw / 2 - 54, 0);
            ctx.lineTo(-tw / 2 - 16, 0);
            ctx.moveTo(tw / 2 + 16, 0);
            ctx.lineTo(tw / 2 + 54, 0);
            ctx.stroke();
            drawText(ctx, label, 0, 1, { size: 20, family: SANS, weight: 500, color: 'rgba(255,255,255,.66)', align: 'center' });
        } else {
            const size = fitSingleLine(ctx, item.text, { family: ITALIC, weight: 700, maxWidth: 620, maxSize: 78, minSize: 46 });
            const k = 1 + 0.035 * kick;
            ctx.save();
            ctx.scale(k, k);
            drawText(ctx, item.text, 0, 1, { size, family: ITALIC, weight: 700, color: '#FFFFFF', align: 'center', glow: 28, glowColor: meta.accent });
            ctx.restore();
            const barP = springOut(clamp((local - 0.1) / 0.55));
            if (barP > 0.01) {
                ctx.shadowColor = rgba(meta.accent, 0.7);
                ctx.shadowBlur = 16;
                ctx.fillStyle = meta.accent;
                roundRectPath(ctx, -Math.max(1, 230 * barP) / 2, size * 0.72, Math.max(1, 230 * barP), 7, 3.5);
                ctx.fill();
                ctx.shadowBlur = 0;
            }
        }
        ctx.restore();
    }
    const footA = clamp((t - 0.4) / 0.5);
    if (footA > 0) {
        drawText(ctx, `mograph • ${meta.botName}`, cx, 514, { size: 13, family: MONO, color: 'rgba(255,255,255,.38)', align: 'center', alpha: footA });
    }
}

function drawStack(ctx, t, scene, meta) {
    drawArtBackdrop(ctx, meta, t, { dim: 0.68, accentGlow: 0.16 });
    drawParticles(ctx, meta, t, { alpha: 0.42 });
    const lines = scene.lyrics || [];
    let idx = -1;
    for (let i = 0; i < lines.length; i++) if (t >= lines[i].start) idx = i;
    if (idx < 0) return;
    const kick = energyAt(meta, t, 'k');
    const L = lines[idx];
    const local = t - L.start;
    const cx = WIDTH / 2;
    const cy = HEIGHT / 2 + 8;

    const aura = ctx.createRadialGradient(cx, cy, 30, cx, cy, 330);
    aura.addColorStop(0, rgba(meta.accent, 0.17 + 0.04 * Math.sin(t * 1.5)));
    aura.addColorStop(0.6, rgba(meta.accent, 0.05));
    aura.addColorStop(1, rgba(meta.accent, 0));
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.18);
    ctx.strokeStyle = rgba(meta.accent, 0.24);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 252, 0.15, 1.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 252, Math.PI + 0.15, Math.PI + 1.12);
    ctx.stroke();
    ctx.restore();

    if (idx > 0) {
        const P = lines[idx - 1];
        const xf = clamp(local / 0.3);
        const gy = 122;
        const gs = 0.44;
        ctx.save();
        ctx.translate(cx, gy);
        ctx.scale(gs, gs);
        ctx.translate(-cx, -gy);
        drawTimedLyric(ctx, P, P.end + 1, {
            cx,
            cy: gy,
            mode: 'reveal',
            accent: meta.accent,
            alpha: (1 - easeOutCubic(xf)) * 0.28
        });
        ctx.restore();
    }

    const enter = springOut(clamp(local / 0.52));
    const sc = (0.92 + 0.08 * enter) * (1 + 0.012 * kick);
    const ay = cy + (1 - enter) * 34;
    ctx.save();
    ctx.translate(cx, ay);
    ctx.scale(sc, sc);
    ctx.rotate(-0.011 * (1 - clamp(local / 0.65)) + 0.0035 * Math.sin(t * 0.7));
    ctx.translate(-cx, -ay);
    drawTimedLyric(ctx, L, t, {
        cx,
        cy: ay,
        mode: 'reveal',
        accent: meta.accent,
        glow: 20 + 12 * kick,
        echo: meta.accent,
        pop: 0.07
    });
    ctx.restore();

    const chipW = 142;
    const chipH = 30;
    const chipX = 34;
    const chipY = 32;
    drawPill(ctx, chipX, chipY, chipW, chipH, { fill: 'rgba(255,255,255,.08)', stroke: 'rgba(255,255,255,.14)', radius: 15 });
    ctx.fillStyle = meta.accent;
    ctx.beginPath();
    ctx.arc(chipX + 18, chipY + chipH / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    drawText(ctx, `LYRIC ${String(idx + 1).padStart(2, '0')}/${String(lines.length).padStart(2, '0')}`, chipX + 30, chipY + chipH / 2 + 0.5, {
        size: 13,
        family: MONO,
        color: 'rgba(255,255,255,.78)'
    });

    drawText(ctx, `♪ ${clipText(meta.displayTitle, 30)}`, 64, 500, { size: 14, family: SANS, color: 'rgba(255,255,255,.55)' });
    const barX = 64;
    const barW = WIDTH - 128;
    const barY = 522;
    drawPill(ctx, barX, barY, barW, 4, { fill: 'rgba(255,255,255,.14)', radius: 2 });
    const segP = clamp((t - L.start) / Math.max(0.15, L.end - L.start));
    ctx.save();
    ctx.shadowColor = rgba(meta.accent, 0.7);
    ctx.shadowBlur = 10;
    ctx.fillStyle = meta.accent;
    roundRectPath(ctx, barX, barY, Math.max(2, barW * segP), 4, 2);
    ctx.fill();
    ctx.restore();
}

function drawChatBubble(ctx, bubble, x, y, accent) {
    const isLight = bubble.kind === 'light';
    const fill = isLight ? '#E9E9EB' : accent;
    const ink = isLight ? '#111114' : '#FFFFFF';
    const r = 26;
    const corner = 9;
    const radii = bubble.side === 'left' ? [r, r, r, corner] : [r, r, corner, r];
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.16)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = fill;
    roundRectPath(ctx, x, y, bubble.w, bubble.h, radii);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = ink;
    ctx.font = `500 ${bubble.fontPx}px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < bubble.lines.length; i++) {
        ctx.fillText(bubble.lines[i], x + 23, y + 15 + bubble.lineH / 2 + i * bubble.lineH);
    }
    ctx.restore();
}

function drawChat(ctx, t, scene, meta) {
    const blue = meta.customAccent ? meta.accent : CHAT_BLUE;
    const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    bg.addColorStop(0, '#F7F7FB');
    bg.addColorStop(1, '#ECEDF4');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const blobs = [
        { x: 150 + Math.sin(t * 0.35) * 60, y: 200 + Math.cos(t * 0.28) * 50, r: 270, c: blue, a: 0.16 },
        { x: 600 + Math.cos(t * 0.24) * 70, y: 410 + Math.sin(t * 0.31) * 60, r: 290, c: '#8A4DFF', a: 0.1 },
        { x: 360 + Math.sin(t * 0.19) * 80, y: 300 + Math.cos(t * 0.22) * 40, r: 240, c: '#FF7AA8', a: 0.08 }
    ];
    for (const bl of blobs) {
        const g = ctx.createRadialGradient(bl.x, bl.y, 10, bl.x, bl.y, bl.r);
        g.addColorStop(0, rgba(bl.c, bl.a));
        g.addColorStop(1, rgba(bl.c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    const headerH = 112;
    ctx.fillStyle = 'rgba(255,255,255,.74)';
    ctx.fillRect(0, 0, WIDTH, headerH);
    ctx.fillStyle = 'rgba(10,10,20,.08)';
    ctx.fillRect(0, headerH, WIDTH, 1);

    drawIcon(ctx, 'back', 34, 54, 28, '#141418', { lineWidth: 2.4 });
    if (meta.artImg && coverDraw(ctx, meta.artImg, 64, 30, 48, 48, { radius: 24, zoom: 1.06 })) {
        /* avatar art */
    } else {
        const ag = ctx.createLinearGradient(64, 30, 112, 78);
        ag.addColorStop(0, blue);
        ag.addColorStop(1, '#8A4DFF');
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(88, 54, 24, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, (meta.handle[0] || 'M').toUpperCase(), 88, 55, { size: 24, family: BOLD, weight: 700, align: 'center' });
    }
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(88, 54, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    drawText(ctx, clipText(meta.contactName, 22), 124, 44, { size: 26, family: SANS, weight: 700, color: '#0B0B0F' });
    ctx.fillStyle = '#34C759';
    ctx.beginPath();
    ctx.arc(130, 73, 4, 0, Math.PI * 2);
    ctx.fill();
    drawText(ctx, 'Active now', 140, 74, { size: 18, family: SANS, color: '#8A8A93' });
    drawIcon(ctx, 'phone', WIDTH - 86, 54, 25, '#141418');
    drawIcon(ctx, 'video', WIDTH - 40, 54, 27, '#141418');

    const bottomBarY = HEIGHT - 96;
    const clipTop = headerH + 8;
    const clipBottom = bottomBarY - 4;
    const bubbles = scene.bubbles || [];

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, clipTop, WIDTH, clipBottom - clipTop);
    ctx.clip();

    const visible = bubbles.filter((b) => t >= b.start);
    let yBottom = clipBottom - 10;
    const ys = new Map();
    for (let i = visible.length - 1; i >= 0; i--) {
        const b = visible[i];
        yBottom -= b.h;
        ys.set(b, yBottom);
        yBottom -= 10;
    }
    let nextBubble = null;
    for (const b of bubbles) {
        if (t < b.start) { nextBubble = b; break; }
    }
    const showTyping = nextBubble && nextBubble.start - t <= 0.42 && nextBubble.start - t > 0.02;

    for (let i = 0; i < visible.length; i++) {
        const b = visible[i];
        let push = 0;
        for (let j = i + 1; j < visible.length; j++) {
            const later = visible[j];
            push += (later.h + 10) * (1 - easeOutQuint(clamp((t - later.start) / 0.36)));
        }
        const local = t - b.start;
        const appear = easeOutQuint(clamp(local / 0.24));
        const scale = 0.68 + 0.32 * springOut(clamp(local / 0.42));
        const rise = (1 - appear) * 26;
        const x = b.side === 'left' ? 26 : WIDTH - 26 - b.w;
        const y = ys.get(b) + push + rise;
        const anchorX = b.side === 'left' ? x + 34 : x + b.w - 34;
        ctx.save();
        ctx.globalAlpha = clamp(local / 0.14);
        ctx.translate(anchorX, y + b.h);
        ctx.scale(scale, scale);
        ctx.translate(-anchorX, -(y + b.h));
        drawChatBubble(ctx, b, x, y, blue);
        ctx.restore();
    }

    if (showTyping) {
        const side = nextBubble.side;
        const w = 88;
        const h = 50;
        const x = side === 'left' ? 26 : WIDTH - 26 - w;
        const y = clipBottom - 10 - h;
        const fill = side === 'left' ? '#E9E9EB' : blue;
        const radii = side === 'left' ? [26, 26, 26, 9] : [26, 26, 9, 26];
        ctx.save();
        ctx.globalAlpha = clamp((0.42 - (nextBubble.start - t)) / 0.14) * 0.92;
        ctx.fillStyle = fill;
        roundRectPath(ctx, x, y, w, h, radii);
        ctx.fill();
        ctx.fillStyle = side === 'left' ? '#8E8E93' : 'rgba(255,255,255,.9)';
        for (let d = 0; d < 3; d++) {
            const bounce = Math.max(0, Math.sin((t * 7 + d * 0.6) % (Math.PI * 2))) * 3.5;
            ctx.beginPath();
            ctx.arc(x + 30 + d * 15, y + h / 2 - bounce, 4.6, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(248,248,250,.96)';
    ctx.fillRect(0, bottomBarY, WIDTH, HEIGHT - bottomBarY);
    ctx.fillStyle = 'rgba(10,10,20,.07)';
    ctx.fillRect(0, bottomBarY, WIDTH, 1);
    const pillX = 26;
    const pillY = bottomBarY + 24;
    const pillW = WIDTH - 52;
    const pillH = 48;
    drawPill(ctx, pillX, pillY, pillW, pillH, { fill: '#FFFFFF', radius: 24 });
    ctx.strokeStyle = 'rgba(10,10,20,.12)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 24);
    ctx.stroke();
    drawIcon(ctx, 'plus', pillX + 34, pillY + 24, 26, '#6E6E78', { lineWidth: 1.8 });
    drawIcon(ctx, 'camera', pillX + 76, pillY + 24, 25, '#6E6E78', { lineWidth: 1.8 });
    drawText(ctx, 'Message', pillX + 108, pillY + 25, { size: 24, family: SANS, color: '#A0A0AA' });
    drawIcon(ctx, 'mic', pillX + pillW - 34, pillY + 24, 25, '#6E6E78', { lineWidth: 1.8 });
    ctx.restore();
}

function drawWaDoodle(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.032)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    let row = 0;
    for (let gy = 128; gy < HEIGHT; gy += 74, row++) {
        for (let gx = 10; gx < WIDTH + 50; gx += 84) {
            const x = gx + (row % 2) * 42;
            const k = Math.floor((gx / 84 + row * 2)) % 3;
            ctx.beginPath();
            if (k === 0) {
                ctx.arc(x, gy, 11, 0, Math.PI * 2);
            } else if (k === 1) {
                ctx.arc(x, gy, 9, 0.2, Math.PI * 1.4);
                ctx.moveTo(x + 8, gy + 8);
                ctx.lineTo(x + 15, gy + 15);
            } else {
                ctx.moveTo(x - 9, gy - 5);
                ctx.lineTo(x + 9, gy - 5);
                ctx.moveTo(x - 9, gy + 5);
                ctx.lineTo(x + 9, gy + 5);
            }
            ctx.stroke();
        }
    }
    ctx.restore();
}

function drawWaBubble(ctx, b, x, y, accent) {
    const outgoing = b.side === 'right';
    const fill = outgoing ? '#005C4B' : '#202C33';
    const radii = outgoing ? [18, 18, 5, 18] : [18, 18, 18, 5];
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.34)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = fill;
    roundRectPath(ctx, x, y, b.w, b.h, radii);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#E9EDEF';
    ctx.font = `400 ${b.fontPx}px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < b.lines.length; i++) {
        ctx.fillText(b.lines[i], x + 20, y + 15 + b.lineH / 2 + i * b.lineH);
    }
    const ty = y + b.h - 14;
    ctx.fillStyle = 'rgba(233,237,239,.58)';
    ctx.font = `400 12px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(b.time, x + b.w - (outgoing ? 32 : 14), ty);
    ctx.restore();
    if (outgoing) drawIcon(ctx, 'checks', x + b.w - 18, ty - 1, 17, '#53BDEB', { lineWidth: 2.1 });
}

function drawWa(ctx, t, scene, meta) {
    ctx.fillStyle = '#0B141A';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (meta.artBlur) {
        ctx.save();
        ctx.globalAlpha = 0.26;
        coverDraw(ctx, meta.artBlur, 0, 0, WIDTH, HEIGHT, {
            zoom: 1.12,
            ox: 0.5 + 0.02 * Math.sin(t * 0.1),
            oy: 0.5 + 0.015 * Math.cos(t * 0.08)
        });
        ctx.restore();
        ctx.fillStyle = 'rgba(11,20,26,.7)';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    drawWaDoodle(ctx);
    const kick = energyAt(meta, t, 'k');
    const glow = ctx.createRadialGradient(WIDTH / 2, 140, 20, WIDTH / 2, 140, WIDTH * 0.7);
    glow.addColorStop(0, rgba(meta.accent, 0.08 + 0.05 * kick));
    glow.addColorStop(1, rgba(meta.accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const headerH = 104;
    ctx.fillStyle = 'rgba(31,44,52,.97)';
    ctx.fillRect(0, 0, WIDTH, headerH);
    const hg = ctx.createLinearGradient(0, 0, WIDTH, 0);
    hg.addColorStop(0, rgba(meta.accent, 0.95));
    hg.addColorStop(1, rgba(WA_GREEN, 0.95));
    ctx.fillStyle = hg;
    ctx.fillRect(0, headerH - 2, WIDTH, 2);
    drawIcon(ctx, 'back', 36, 51, 28, '#E9EDEF', { lineWidth: 2.3 });
    if (meta.artImg && coverDraw(ctx, meta.artImg, 64, 27, 50, 50, { radius: 25, zoom: 1.06 })) {
        /* avatar art */
    } else {
        ctx.fillStyle = '#2A3942';
        ctx.beginPath();
        ctx.arc(89, 52, 25, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, (meta.handle[0] || 'M').toUpperCase(), 89, 53, { size: 24, family: BOLD, weight: 700, align: 'center' });
    }
    drawText(ctx, clipText(meta.contactName, 22), 128, 41, { size: 25, family: BOLD, weight: 700, color: '#E9EDEF' });
    drawText(ctx, 'online', 128, 67, { size: 16, family: SANS, color: '#8696A0' });
    drawIcon(ctx, 'video', 608, 51, 27, '#E9EDEF', { lineWidth: 2 });
    drawIcon(ctx, 'phone', 670, 51, 24, '#E9EDEF', { lineWidth: 2 });

    drawPill(ctx, WIDTH / 2 - 48, 120, 96, 28, { fill: '#182229', radius: 8 });
    drawText(ctx, 'HARI INI', WIDTH / 2, 134.5, { size: 12, family: MONO, color: '#8696A0', align: 'center' });

    const clipTop = 158;
    const clipBottom = HEIGHT - 84;
    const bubbles = scene.bubbles || [];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, clipTop, WIDTH, clipBottom - clipTop);
    ctx.clip();

    const visible = bubbles.filter((b) => t >= b.start);
    let yBottom = clipBottom - 4;
    const ys = new Map();
    for (let i = visible.length - 1; i >= 0; i--) {
        const b = visible[i];
        yBottom -= b.h;
        ys.set(b, yBottom);
        yBottom -= 12;
    }
    let nextBubble = null;
    for (const b of bubbles) {
        if (t < b.start) { nextBubble = b; break; }
    }
    const showTyping = nextBubble && nextBubble.start - t <= 0.5 && nextBubble.start - t > 0.02;

    for (let i = 0; i < visible.length; i++) {
        const b = visible[i];
        let push = 0;
        for (let j = i + 1; j < visible.length; j++) {
            const later = visible[j];
            push += (later.h + 12) * (1 - easeOutQuint(clamp((t - later.start) / 0.38)));
        }
        const local = t - b.start;
        const appear = easeOutQuint(clamp(local / 0.24));
        const scale = 0.7 + 0.3 * springOut(clamp(local / 0.44));
        const rise = (1 - appear) * 24;
        const x = b.side === 'left' ? 16 : WIDTH - 16 - b.w;
        const y = ys.get(b) + push + rise;
        const anchorX = b.side === 'left' ? x + 30 : x + b.w - 30;
        ctx.save();
        ctx.globalAlpha = clamp(local / 0.14);
        ctx.translate(anchorX, y + b.h);
        ctx.scale(scale, scale);
        ctx.translate(-anchorX, -(y + b.h));
        drawWaBubble(ctx, b, x, y, meta.accent);
        ctx.restore();
    }

    if (showTyping) {
        const side = nextBubble.side;
        const w = 76;
        const h = 46;
        const x = side === 'left' ? 16 : WIDTH - 16 - w;
        const y = clipBottom - 4 - h;
        const fill = side === 'right' ? '#005C4B' : '#202C33';
        const radii = side === 'right' ? [18, 18, 5, 18] : [18, 18, 18, 5];
        ctx.save();
        ctx.globalAlpha = clamp((0.5 - (nextBubble.start - t)) / 0.16) * 0.94;
        ctx.fillStyle = fill;
        roundRectPath(ctx, x, y, w, h, radii);
        ctx.fill();
        ctx.fillStyle = 'rgba(233,237,239,.86)';
        for (let d = 0; d < 3; d++) {
            const bounce = Math.max(0, Math.sin((t * 7 + d * 0.6) % (Math.PI * 2))) * 3.5;
            ctx.beginPath();
            ctx.arc(x + 26 + d * 13, y + h / 2 - bounce, 4.2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
    ctx.restore();

    const barTop = HEIGHT - 78;
    ctx.fillStyle = 'rgba(31,44,52,.98)';
    ctx.fillRect(0, barTop, WIDTH, HEIGHT - barTop);
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    ctx.fillRect(0, barTop, WIDTH, 1);
    drawIcon(ctx, 'emoji', 32, barTop + 39, 26, '#8696A0');
    const pillX = 58;
    const pillY = barTop + 15;
    const pillW = WIDTH - 58 - 68;
    const pillH = 48;
    drawPill(ctx, pillX, pillY, pillW, pillH, { fill: '#2A3942', radius: 24 });
    drawText(ctx, 'Ketik pesan', pillX + 20, pillY + pillH / 2 + 1, { size: 18, family: SANS, color: '#8696A0' });
    drawIcon(ctx, 'mic', pillX + pillW - 26, pillY + pillH / 2, 23, '#8696A0', { lineWidth: 1.8 });
    drawIcon(ctx, 'camera', 688, barTop + 39, 25, '#8696A0', { lineWidth: 1.8 });
}

function drawIg(ctx, t, scene, meta) {
    const kick = energyAt(meta, t, 'k');
    ctx.fillStyle = '#0C0B12';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (meta.artBlur) {
        ctx.save();
        ctx.globalAlpha = 0.58;
        coverDraw(ctx, meta.artBlur, 0, 0, WIDTH, HEIGHT, {
            zoom: 1.12 + 0.02 * Math.sin(t * 0.1),
            ox: 0.5 + 0.02 * Math.sin(t * 0.13),
            oy: 0.5 + 0.015 * Math.cos(t * 0.11)
        });
        ctx.restore();
        ctx.fillStyle = 'rgba(12,11,18,.6)';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    const tint = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    tint.addColorStop(0, 'rgba(68,26,118,.42)');
    tint.addColorStop(0.5, 'rgba(12,10,18,0)');
    tint.addColorStop(1, 'rgba(255,48,64,.2)');
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const rg = ctx.createRadialGradient(WIDTH - 60, 60, 10, WIDTH - 60, 60, 380);
    rg.addColorStop(0, rgba(meta.accent, 0.22 + 0.1 * kick));
    rg.addColorStop(1, rgba(meta.accent, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    drawParticles(ctx, meta, t, { alpha: 0.48 });

    const storyX = 64;
    const storyY = 52;
    const ring = ctx.createLinearGradient(storyX - 32, storyY - 32, storyX + 32, storyY + 32);
    ring.addColorStop(0, '#FEDA75');
    ring.addColorStop(0.35, '#FA7E1E');
    ring.addColorStop(0.65, '#D62976');
    ring.addColorStop(1, '#962FBF');
    ctx.save();
    ctx.strokeStyle = ring;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(storyX, storyY, 31 + 1.4 * kick, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (meta.artImg && coverDraw(ctx, meta.artImg, storyX - 25, storyY - 25, 50, 50, { radius: 25, zoom: 1.06 })) {
        /* avatar */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(storyX, storyY, 25, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, (meta.handle[0] || 'M').toUpperCase(), storyX, storyY + 1, { size: 22, family: BOLD, weight: 700, align: 'center' });
    }
    drawText(ctx, `@${meta.handle}`, 110, 45, { size: 23, family: BOLD, weight: 700, color: '#FFFFFF' });
    const sub = `♪ ${meta.displayTitle}${meta.displayArtist ? ` • ${meta.displayArtist}` : ''}`;
    drawText(ctx, clipText(sub, 46), 110, 71, { size: 15, family: SANS, color: 'rgba(255,255,255,.64)' });
    drawIcon(ctx, 'dots', 680, 52, 26, '#FFFFFF');

    const cardX = 40;
    const cardY = 94;
    const cardW = 640;
    const cardH = 332;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = '#17141F';
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 22);
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 22);
    ctx.clip();
    const zoom = 1.14 + 0.05 * Math.sin(t * 0.45 + (scene.seed % 7));
    const ox = 0.5 + 0.09 * Math.sin(t * 0.25 + (scene.seed % 5));
    const oy = 0.48 + 0.05 * Math.cos(t * 0.21);
    if (!coverDraw(ctx, meta.artImg, cardX, cardY, cardW, cardH, { zoom, ox, oy })) {
        const g = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
        g.addColorStop(0, '#2A1638');
        g.addColorStop(1, '#140E18');
        ctx.fillStyle = g;
        ctx.fillRect(cardX, cardY, cardW, cardH);
    }
    const gd = ctx.createLinearGradient(0, cardY + cardH * 0.22, 0, cardY + cardH);
    gd.addColorStop(0, 'rgba(0,0,0,0)');
    gd.addColorStop(0.55, 'rgba(0,0,0,.46)');
    gd.addColorStop(1, 'rgba(0,0,0,.88)');
    ctx.fillStyle = gd;
    ctx.fillRect(cardX, cardY, cardW, cardH);
    drawPill(ctx, cardX + 18, cardY + 16, 104, 30, { fill: 'rgba(0,0,0,.42)', radius: 15 });
    drawIcon(ctx, 'music', cardX + 38, cardY + 31, 16, '#FFFFFF');
    drawText(ctx, 'LIRIK', cardX + 52, cardY + 31.5, { size: 12, family: MONO, color: '#FFFFFF' });

    const pop = 0.85 + 0.2 * kick + 0.05 * Math.sin(t * 2.2);
    ctx.save();
    ctx.translate(cardX + cardW - 72, cardY + 122);
    ctx.scale(pop, pop);
    ctx.shadowColor = 'rgba(255,48,64,.55)';
    ctx.shadowBlur = 22;
    drawIcon(ctx, 'heart', 0, 0, 70, '#FF3040');
    ctx.restore();
    for (let h = 0; h < 5; h++) {
        const ph = (t * 0.48 + h / 5) % 1;
        const ha = Math.sin(Math.PI * ph) * 0.85;
        if (ha < 0.02) continue;
        const hx = cardX + cardW - 160 + h * 22 + Math.sin(ph * 7 + h) * 16;
        const hy = cardY + cardH - 100 - ph * 230;
        const hs = (14 + h * 4) * (0.7 + 0.4 * ph);
        ctx.save();
        ctx.globalAlpha = ha;
        drawIcon(ctx, 'heart', hx, hy, hs, h % 2 === 0 ? '#FF3040' : 'rgba(255,255,255,.9)');
        ctx.restore();
    }

    const { lyric: L } = activeLyricOf(scene, t);
    if (L) {
        drawLyricCrossfade(ctx, scene, t, {
            cx: cardX + 28,
            align: 'left',
            mode: 'reveal',
            accent: meta.accent,
            color: '#FFFFFF',
            glow: 18,
            echo: meta.accent,
            pop: 0.055
        }, (line) => cardY + cardH - 28 - line.height / 2);
        const segP = clamp((t - L.start) / Math.max(0.2, L.end - L.start));
        ctx.fillStyle = 'rgba(255,255,255,.2)';
        ctx.fillRect(cardX, cardY + cardH - 4, cardW, 4);
        ctx.save();
        ctx.shadowColor = rgba(meta.accent, 0.7);
        ctx.shadowBlur = 10;
        ctx.fillStyle = meta.accent;
        ctx.fillRect(cardX, cardY + cardH - 4, cardW * segP, 4);
        ctx.restore();
    }
    ctx.restore();

    const actY = 456;
    ctx.save();
    ctx.translate(70, actY);
    ctx.scale(1 + 0.16 * kick, 1 + 0.16 * kick);
    ctx.shadowColor = 'rgba(255,48,64,.45)';
    ctx.shadowBlur = 14;
    drawIcon(ctx, 'heart', 0, 0, 27, '#FF3040');
    ctx.restore();
    drawIcon(ctx, 'comment', 122, actY, 26, '#FFFFFF');
    drawIcon(ctx, 'send', 174, actY, 26, '#FFFFFF');
    drawIcon(ctx, 'bookmark', 656, actY, 26, '#FFFFFF');

    drawText(ctx, `${formatCompact(scene.likes)} suka`, 48, 486, { size: 18, family: BOLD, weight: 700, color: '#FFFFFF' });

    const capHandle = `@${meta.handle}`;
    drawText(ctx, capHandle, 48, 509, { size: 17, family: SANS, weight: 700, color: '#FFFFFF' });
    ctx.save();
    ctx.font = `700 17px ${SANS}`;
    const hw = ctx.measureText(capHandle).width;
    ctx.restore();
    const capP = easeInOutCubic(clamp((t - scene.start - 0.25) / 2.3));
    const capFull = scene.captionText || '';
    const capShown = capFull.slice(0, Math.ceil(capFull.length * capP));
    drawText(ctx, capShown, 48 + hw + 8, 509, { size: 17, family: SANS, color: 'rgba(255,255,255,.86)' });

    drawIcon(ctx, 'music', 56, 531, 15, 'rgba(255,255,255,.6)');
    ctx.save();
    ctx.beginPath();
    ctx.rect(76, 520, WIDTH - 76 - 40, 22);
    ctx.clip();
    const ticker = `♪ ${meta.displayTitle}${meta.displayArtist ? ` — ${meta.displayArtist}` : ''}   •   @${meta.handle}   •   `;
    ctx.font = `400 14px ${SANS}`;
    const tw = Math.max(1, ctx.measureText(ticker).width);
    const off = (t * 42) % tw;
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let k = 0; k < 3; k++) ctx.fillText(ticker, 76 - off + k * tw, 531.5);
    ctx.restore();
}

function drawYt(ctx, t, scene, meta) {
    const kick = energyAt(meta, t, 'k');
    ctx.fillStyle = '#0F0F0F';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (meta.artBlur) {
        ctx.save();
        ctx.globalAlpha = 0.16;
        coverDraw(ctx, meta.artBlur, 0, 0, WIDTH, HEIGHT, { zoom: 1.1, ox: 0.5 + 0.02 * Math.sin(t * 0.1) });
        ctx.restore();
    }
    const bgGlow = ctx.createRadialGradient(120, HEIGHT, 10, 120, HEIGHT, 460);
    bgGlow.addColorStop(0, rgba(meta.accent, 0.1 + 0.05 * kick));
    bgGlow.addColorStop(1, rgba(meta.accent, 0));
    ctx.fillStyle = bgGlow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const videoH = 300;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, videoH);
    ctx.clip();
    if (!coverDraw(ctx, meta.artImg, 0, 0, WIDTH, videoH, {
        zoom: 1.06 + 0.04 * Math.sin(t * 0.4 + (scene.seed % 5)),
        ox: 0.5 + 0.07 * Math.sin(t * 0.22),
        oy: 0.46 + 0.03 * Math.cos(t * 0.18)
    })) {
        const g = ctx.createLinearGradient(0, 0, WIDTH, videoH);
        g.addColorStop(0, '#1B151F');
        g.addColorStop(1, '#0B0B10');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, WIDTH, videoH);
    }
    const topS = ctx.createLinearGradient(0, 0, 0, 90);
    topS.addColorStop(0, 'rgba(0,0,0,.62)');
    topS.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topS;
    ctx.fillRect(0, 0, WIDTH, 90);
    const botS = ctx.createLinearGradient(0, 110, 0, videoH);
    botS.addColorStop(0, 'rgba(0,0,0,0)');
    botS.addColorStop(0.6, 'rgba(0,0,0,.58)');
    botS.addColorStop(1, 'rgba(0,0,0,.86)');
    ctx.fillStyle = botS;
    ctx.fillRect(0, 110, WIDTH, videoH - 110);
    drawIcon(ctx, 'back', 32, 30, 28, '#FFFFFF', { lineWidth: 2.4 });
    drawText(ctx, `@${meta.handle}`, 58, 31, { size: 15, family: SANS, weight: 600, color: 'rgba(255,255,255,.86)' });
    drawIcon(ctx, 'cast', 642, 30, 25, '#FFFFFF');
    drawIcon(ctx, 'search', 688, 30, 26, '#FFFFFF');

    const { lyric: L } = activeLyricOf(scene, t);
    if (L) {
        drawLyricCrossfade(ctx, scene, t, {
            cx: WIDTH / 2,
            cy: 202,
            mode: 'reveal',
            accent: meta.accent,
            color: '#FFFFFF',
            glow: 16,
            echo: meta.accent,
            pop: 0.055
        });
    }
    const cur = (meta.clipOffset || 0) + t;
    const total = meta.clipEnd || (cur + (meta.durationSec || 0));
    drawText(ctx, `${bv.formatClock(cur)} / ${bv.formatClock(total)}`, WIDTH - 14, 277, {
        size: 12,
        family: MONO,
        color: 'rgba(255,255,255,.88)',
        align: 'right'
    });
    const barColor = meta.customAccent ? meta.accent : YT_RED;
    const barY = 288;
    const prog = clamp(cur / Math.max(1, total));
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.fillRect(0, barY, WIDTH, 4);
    ctx.save();
    ctx.shadowColor = barColor;
    ctx.shadowBlur = 12;
    ctx.fillStyle = barColor;
    ctx.fillRect(0, barY, WIDTH * prog, 4);
    ctx.beginPath();
    ctx.arc(WIDTH * prog, barY + 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();

    const title = clipText(meta.displayTitle || 'Untitled', 44);
    const titleSize = fitSingleLine(ctx, title, { family: BOLD, weight: 700, maxWidth: 650, maxSize: 23, minSize: 17 });
    drawText(ctx, title, 36, 325, { size: titleSize, family: BOLD, weight: 700, color: '#F1F1F1' });
    drawText(ctx, `${formatCompact(scene.views)} x ditonton  •  ${scene.age}`, 36, 352, { size: 15, family: SANS, color: '#AAAAAA' });

    const rowY = 393;
    if (meta.artImg && coverDraw(ctx, meta.artImg, 36, rowY - 22, 44, 44, { radius: 22, zoom: 1.06 })) {
        /* avatar channel */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(58, rowY, 22, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, (meta.brandWord[0] || 'M').toUpperCase(), 58, rowY + 1, { size: 20, family: BOLD, weight: 700, align: 'center' });
    }
    drawText(ctx, clipText(meta.brandWord, 16), 92, rowY - 8, { size: 19, family: BOLD, weight: 700, color: '#F1F1F1' });
    drawText(ctx, `${formatCompact(scene.subs)} subscriber`, 92, rowY + 14, { size: 13, family: SANS, color: '#AAAAAA' });

    const subP = springOut(clamp((t - scene.start - 0.22) / 0.5));
    if (subP > 0.01) {
        const sbx = 520;
        const sby = rowY - 19;
        const sbw = 152;
        const sbh = 38;
        ctx.save();
        ctx.translate(sbx + sbw / 2, sby + sbh / 2);
        const s = 0.78 + 0.22 * subP;
        ctx.scale(s, s);
        ctx.translate(-(sbx + sbw / 2), -(sby + sbh / 2));
        drawPill(ctx, sbx, sby, sbw, sbh, { fill: '#FFFFFF', radius: 19 });
        drawText(ctx, 'Subscribe', sbx + sbw / 2, sby + sbh / 2 + 1, { size: 15, family: BOLD, weight: 700, color: '#0F0F0F', align: 'center' });
        ctx.restore();
    }
    drawIcon(ctx, 'bell', 692, rowY, 24, '#F1F1F1');

    const pillY = 426;
    const pillH = 38;
    const pillMid = pillY + pillH / 2;
    drawPill(ctx, 36, pillY, 162, pillH, { fill: 'rgba(255,255,255,.1)' });
    drawIcon(ctx, 'like', 60, pillMid, 20, '#F1F1F1', { lineWidth: 1.8 });
    drawText(ctx, formatCompact(scene.likes), 79, pillMid + 1, { size: 14, family: BOLD, weight: 600, color: '#F1F1F1' });
    drawPill(ctx, 206, pillY, 152, pillH, { fill: 'rgba(255,255,255,.1)' });
    drawIcon(ctx, 'share', 230, pillMid, 19, '#F1F1F1', { lineWidth: 1.8 });
    drawText(ctx, 'Bagikan', 248, pillMid + 1, { size: 14, family: BOLD, weight: 600, color: '#F1F1F1' });
    drawPill(ctx, 366, pillY, 142, pillH, { fill: 'rgba(255,255,255,.1)' });
    drawIcon(ctx, 'bookmark', 390, pillMid, 18, '#F1F1F1', { lineWidth: 1.8 });
    drawText(ctx, 'Simpan', 408, pillMid + 1, { size: 14, family: BOLD, weight: 600, color: '#F1F1F1' });
    drawPill(ctx, 638, pillY + 1, 36, 36, { fill: 'rgba(255,255,255,.1)', radius: 18 });
    drawIcon(ctx, 'dots', 656, pillMid, 18, '#F1F1F1');

    const dx = 28;
    const dy = 474;
    const dw = WIDTH - 56;
    const dh = 70;
    drawPill(ctx, dx, dy, dw, dh, { fill: 'rgba(255,255,255,.075)', radius: 12 });
    const activeText = L ? clipText(L.text, 62) : '';
    drawText(ctx, `Lirik: "${activeText}"`, dx + 16, dy + 23, { size: 15, family: SANS, weight: 600, color: '#F1F1F1' });
    drawText(ctx, `♪ ${clipText(`${meta.displayTitle}${meta.displayArtist ? ` — ${meta.displayArtist}` : ''}`, 52)}`, dx + 16, dy + 48, { size: 14, family: SANS, color: '#AAAAAA' });
}

function drawSpotify(ctx, t, scene, meta) {
    const g = meta.customAccent ? meta.accent : SPOTIFY_GREEN;
    const kick = energyAt(meta, t, 'k');
    drawArtBackdrop(ctx, meta, t, { dim: 0.66, accentGlow: 0.14, glowColor: SPOTIFY_GREEN });
    const topG = ctx.createLinearGradient(0, 0, 0, HEIGHT * 0.72);
    topG.addColorStop(0, rgba(g, 0.18));
    topG.addColorStop(0.55, rgba(g, 0.03));
    topG.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = topG;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    drawParticles(ctx, meta, t, { alpha: 0.32 });

    ctx.save();
    ctx.shadowColor = g;
    ctx.shadowBlur = 12;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(52, 34, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawText(ctx, 'NOW PLAYING', 78, 35, { size: 12, family: MONO, color: g });
    drawIcon(ctx, 'dots', 678, 34, 24, 'rgba(255,255,255,.7)');

    const artSize = 220 + 3 * kick;
    const ax = WIDTH / 2 - artSize / 2;
    const ay = 60 - (artSize - 220) / 2 + Math.sin(t * 1.2) * 2.4;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.65)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = '#17171C';
    roundRectPath(ctx, ax, ay, artSize, artSize, 20);
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRectPath(ctx, ax, ay, artSize, artSize, 20);
    ctx.clip();
    if (!coverDraw(ctx, meta.artImg, ax, ay, artSize, artSize, {
        zoom: 1.05 + 0.02 * Math.sin(t * 0.5),
        ox: 0.5 + 0.015 * Math.sin(t * 0.3),
        oy: 0.5
    })) {
        const grad = ctx.createLinearGradient(ax, ay, ax + artSize, ay + artSize);
        grad.addColorStop(0, g);
        grad.addColorStop(0.55, '#1E3A2C');
        grad.addColorStop(1, '#121218');
        ctx.fillStyle = grad;
        ctx.fillRect(ax, ay, artSize, artSize);
    }
    const sheen = ctx.createLinearGradient(ax, ay, ax + artSize, ay + artSize);
    sheen.addColorStop(0, 'rgba(255,255,255,.09)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(ax, ay, artSize, artSize);
    ctx.restore();

    const title = clipText(meta.displayTitle || 'Untitled', 28);
    const titleSize = fitSingleLine(ctx, title, { family: BOLD, weight: 700, maxWidth: 540, maxSize: 29, minSize: 20 });
    drawText(ctx, title, WIDTH / 2, 307, { size: titleSize, family: BOLD, weight: 700, color: '#FFFFFF', align: 'center' });
    drawText(ctx, clipText(meta.displayArtist || `@${meta.handle}`, 32), WIDTH / 2, 334, {
        size: 18,
        family: SANS,
        color: 'rgba(255,255,255,.66)',
        align: 'center'
    });
    ctx.save();
    ctx.translate(668, 320);
    ctx.scale(1 + 0.12 * kick, 1 + 0.12 * kick);
    drawIcon(ctx, 'heart', 0, 0, 22, g);
    ctx.restore();

    const { lyric: L } = activeLyricOf(scene, t);
    if (L) {
        drawLyricCrossfade(ctx, scene, t, {
            cx: WIDTH / 2,
            cy: 390,
            mode: 'karaoke',
            accent: g,
            color: '#FFFFFF',
            glow: 16,
            pop: 0.045,
            dim: 0.3,
            underline: true
        });
    }

    const barX = 64;
    const barW = WIDTH - 128;
    const barY = 448;
    const cur = (meta.clipOffset || 0) + t;
    const total = meta.clipEnd || (cur + (meta.durationSec || 0));
    const prog = clamp(cur / Math.max(1, total));
    drawPill(ctx, barX, barY, barW, 4, { fill: 'rgba(255,255,255,.2)', radius: 2 });
    ctx.save();
    ctx.shadowColor = g;
    ctx.shadowBlur = 10;
    ctx.fillStyle = g;
    roundRectPath(ctx, barX, barY, Math.max(2, barW * prog), 4, 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(barX + barW * prog, barY + 2, 5.5, 0, Math.PI * 2);
    ctx.fill();
    drawText(ctx, bv.formatClock(cur), barX, barY + 20, { size: 12, family: MONO, color: 'rgba(255,255,255,.55)' });
    drawText(ctx, bv.formatClock(total), barX + barW, barY + 20, { size: 12, family: MONO, color: 'rgba(255,255,255,.55)', align: 'right' });

    const ctrlY = 514;
    drawIcon(ctx, 'shuffle', 150, ctrlY, 22, 'rgba(255,255,255,.62)', { lineWidth: 1.8 });
    drawIcon(ctx, 'prev', 254, ctrlY, 28, '#FFFFFF');
    const pr = 33 * (1 + 0.045 * kick);
    ctx.save();
    ctx.shadowColor = rgba(g, 0.55);
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(WIDTH / 2, ctrlY, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawIcon(ctx, 'play', WIDTH / 2 + 2, ctrlY, 24, '#111114');
    drawIcon(ctx, 'next', 466, ctrlY, 28, '#FFFFFF');
    drawIcon(ctx, 'repeat', 570, ctrlY, 22, 'rgba(255,255,255,.62)', { lineWidth: 1.8 });
}

function drawComments(ctx, t, scene, meta) {
    drawArtBackdrop(ctx, meta, t, { dim: 0.66, accentGlow: 0.17 });
    drawParticles(ctx, meta, t, { alpha: 0.4 });
    if (scene.headLayout) {
        drawTimedLyric(ctx, scene.headLayout, t, {
            cx: WIDTH / 2,
            cy: 94,
            mode: 'reveal',
            accent: meta.accent,
            color: '#FFFFFF',
            glow: 18,
            echo: meta.accent,
            pop: 0.07
        });
    }

    const panelTop = 168;
    const inP = springOut(clamp((t - scene.start) / 0.55));
    const slide = (1 - inP) * 250;
    ctx.save();
    ctx.translate(0, slide);
    ctx.shadowColor = 'rgba(0,0,0,.5)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = -6;
    ctx.fillStyle = 'rgba(20,20,26,.94)';
    roundRectPath(ctx, 18, panelTop, WIDTH - 36, HEIGHT - panelTop + 40, [28, 28, 0, 0]);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,255,255,.1)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(48, panelTop + 0.7);
    ctx.lineTo(WIDTH - 48, panelTop + 0.7);
    ctx.stroke();

    drawText(ctx, 'Comments', 48, panelTop + 42, { size: 29, family: BOLD, weight: 700, color: '#FFFFFF' });
    ctx.save();
    ctx.font = `700 29px ${BOLD}`;
    const cw = ctx.measureText('Comments').width;
    ctx.restore();
    drawText(ctx, String(scene.totalComments), 54 + cw, panelTop + 45, { size: 18, family: SANS, color: 'rgba(255,255,255,.5)' });
    drawIcon(ctx, 'close', WIDTH - 54, panelTop + 42, 24, '#A1A1AA');

    drawPill(ctx, 48, panelTop + 72, 108, 38, { fill: '#FFFFFF', radius: 19 });
    drawText(ctx, 'Teratas', 102, panelTop + 92, { size: 19, family: BOLD, weight: 700, color: '#111114', align: 'center' });
    drawText(ctx, 'Terbaru', 180, panelTop + 92, { size: 19, family: SANS, weight: 500, color: '#A1A1AA' });

    const listTop = panelTop + 132;
    const listClipBottom = HEIGHT - 14;
    const comments = scene.comments || [];
    const visible = comments.filter((c) => t >= c.start);
    let totalH = 0;
    for (const c of visible) totalH += c.rowH + 10;
    const visibleH = listClipBottom - listTop;
    const scroll = Math.max(0, totalH - visibleH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, listTop - 4, WIDTH, visibleH + 4);
    ctx.clip();
    let y = listTop - scroll;
    for (let i = 0; i < visible.length; i++) {
        const c = visible[i];
        const local = t - c.start;
        const appear = easeOutQuint(clamp(local / 0.3));
        const rowY = y + (1 - appear) * 16;
        const avY = rowY + 24;
        ctx.save();
        ctx.globalAlpha = appear;
        if (i === 0 && meta.artImg && coverDraw(ctx, meta.artImg, 46, avY - 22, 44, 44, { radius: 22, zoom: 1.06 })) {
            ctx.save();
            ctx.strokeStyle = rgba(meta.accent, 0.9);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(68, avY, 22, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        } else {
            const ag = ctx.createLinearGradient(46, avY - 22, 90, avY + 22);
            ag.addColorStop(0, `hsl(${c.hue},72%,62%)`);
            ag.addColorStop(1, `hsl(${(c.hue + 48) % 360},68%,44%)`);
            ctx.fillStyle = ag;
            ctx.beginPath();
            ctx.arc(68, avY, 22, 0, Math.PI * 2);
            ctx.fill();
            drawText(ctx, (c.name[0] || '?').toUpperCase(), 68, avY + 1, { size: 19, family: BOLD, weight: 700, align: 'center' });
        }
        drawText(ctx, `@${c.name.toLowerCase()} • ${c.time}`, 104, rowY + 18, { size: 14, family: SANS, color: '#8F8F99' });

        const segDur = Math.max(0.35, c.end - c.start);
        const typeP = clamp(local / Math.max(0.45, segDur * 0.74));
        const fullText = c.lines.join(' ');
        const chars = Math.floor(fullText.length * typeP);
        let used = 0;
        ctx.save();
        ctx.fillStyle = '#F5F5F7';
        ctx.font = `400 ${c.fontPx}px ${SANS}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (let li = 0; li < c.lines.length; li++) {
            const line = c.lines[li];
            const showN = clamp(chars - used, 0, line.length);
            used += line.length + 1;
            if (showN > 0) ctx.fillText(line.slice(0, Math.floor(showN)), 104, rowY + 48 + li * c.lineH);
        }
        ctx.restore();
        const liked = local > 0.45;
        const lp = liked ? springOut(clamp((local - 0.45) / 0.35)) : 0;
        const hcx = WIDTH - 66;
        const hcy = rowY + 22;
        ctx.save();
        ctx.translate(hcx, hcy);
        ctx.scale(0.8 + 0.2 * lp, 0.8 + 0.2 * lp);
        drawIcon(ctx, 'heart', 0, 0, 18, liked ? meta.accent : '#8F8F99', { outline: !liked });
        ctx.restore();
        drawText(ctx, formatCompact(c.likes + (liked ? 1 : 0)), hcx, hcy + 20, { size: 11, family: SANS, color: '#8F8F99', align: 'center' });
        ctx.restore();
        y += c.rowH + 10;
    }
    ctx.restore();
    if (scroll > 2) {
        const fadeT = ctx.createLinearGradient(0, listTop - 4, 0, listTop + 22);
        fadeT.addColorStop(0, 'rgba(20,20,26,.98)');
        fadeT.addColorStop(1, 'rgba(20,20,26,0)');
        ctx.fillStyle = fadeT;
        ctx.fillRect(18, listTop - 4, WIDTH - 36, 26);
    }
    ctx.restore();
}

function activeLyricOf(scene, t) {
    const lyrics = scene.lyrics || [];
    if (!lyrics.length) return { lyric: null, index: -1 };
    let index = 0;
    for (let i = 0; i < lyrics.length; i++) {
        if (t >= lyrics[i].start) index = i;
    }
    return { lyric: lyrics[index], index };
}

function drawLyricCrossfade(ctx, scene, t, opts, cyFor = null) {
    const lyrics = scene.lyrics || [];
    if (!lyrics.length) return null;
    const { lyric, index } = activeLyricOf(scene, t);
    if (!lyric) return null;
    const since = Math.max(0, t - lyric.start);
    const baseAlpha = opts.alpha === undefined ? 1 : opts.alpha;
    const paint = (L, mul, offsetY = 0) => {
        const o = { ...opts, alpha: baseAlpha * mul };
        const baseCy = cyFor ? cyFor(L) : opts.cy;
        if (baseCy !== undefined) o.cy = baseCy + offsetY;
        drawTimedLyric(ctx, L, t, o);
    };
    if (index > 0 && since < 0.15) {
        const q = clamp(since / 0.15);
        paint(lyrics[index - 1], 1 - easeOutCubic(q), -10 * easeOutCubic(q));
    }
    paint(lyric, 1);
    return lyric;
}

function clipProgressAt(meta, t) {
    const cur = (meta.clipOffset || 0) + t;
    const total = meta.clipEnd || (cur + (meta.durationSec || 0));
    return total > 0 ? clamp(cur / total) : 0;
}

function drawProgressLine(ctx, x, y, w, p, fg, bg, h = 3) {
    ctx.save();
    ctx.fillStyle = bg;
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = fg;
    roundRectPath(ctx, x, y, Math.max(h, w * clamp(p)), h, h / 2);
    ctx.fill();
    ctx.restore();
}

function drawVerifiedBadge(ctx, x, y, size, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.5, size * 0.13);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - size * 0.2, y + size * 0.01);
    ctx.lineTo(x - size * 0.05, y + size * 0.16);
    ctx.lineTo(x + size * 0.22, y - size * 0.14);
    ctx.stroke();
    ctx.restore();
}

function drawTiktok(ctx, t, scene, meta) {
    const kick = energyAt(meta, t, 'k');
    ctx.fillStyle = '#030303';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (meta.artImg) {
        ctx.save();
        coverDraw(ctx, meta.artImg, 0, 0, WIDTH, HEIGHT, {
            zoom: 1.08 + 0.055 * Math.sin(t * 0.33) + 0.015 * kick,
            ox: 0.5 + 0.045 * Math.sin(t * 0.27 + scene.seed % 5),
            oy: 0.42 + 0.03 * Math.cos(t * 0.21)
        });
        ctx.restore();
    } else {
        drawArtBackdrop(ctx, meta, t, {});
    }
    const top = ctx.createLinearGradient(0, 0, 0, 150);
    top.addColorStop(0, 'rgba(0,0,0,.68)');
    top.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, WIDTH, 150);
    const bottom = ctx.createLinearGradient(0, 260, 0, HEIGHT);
    bottom.addColorStop(0, 'rgba(0,0,0,0)');
    bottom.addColorStop(0.5, 'rgba(0,0,0,.58)');
    bottom.addColorStop(1, 'rgba(0,0,0,.92)');
    ctx.fillStyle = bottom;
    ctx.fillRect(0, 260, WIDTH, HEIGHT - 260);
    const side = ctx.createLinearGradient(WIDTH - 170, 0, WIDTH, 0);
    side.addColorStop(0, 'rgba(0,0,0,0)');
    side.addColorStop(1, 'rgba(0,0,0,.32)');
    ctx.fillStyle = side;
    ctx.fillRect(WIDTH - 170, 130, 170, 330);

    drawIcon(ctx, 'back', 34, 34, 24, '#FFFFFF', { lineWidth: 2.4 });
    drawText(ctx, 'Mengikuti', 302, 35, { size: 16, family: SANS, weight: 500, color: 'rgba(255,255,255,.62)', align: 'center' });
    drawText(ctx, 'Untuk Kamu', 426, 35, { size: 17, family: BOLD, weight: 700, color: '#FFFFFF', align: 'center' });
    drawPill(ctx, 392, 49, 68, 3, { fill: '#FFFFFF', radius: 2 });
    drawIcon(ctx, 'search', 684, 34, 25, '#FFFFFF', { lineWidth: 2.2 });

    const railX = 660;
    if (meta.artImg && coverDraw(ctx, meta.artImg, railX - 23, 174, 46, 46, { radius: 23, zoom: 1.06 })) {
        /* avatar */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(railX, 197, 23, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(railX, 197, 24.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#FE2C55';
    ctx.beginPath();
    ctx.arc(railX, 222, 10, 0, Math.PI * 2);
    ctx.fill();
    drawIcon(ctx, 'plus', railX, 222, 13, '#FFFFFF', { lineWidth: 2.4 });

    const actions = [
        { icon: 'heart', y: 278, color: '#FF3B5C', count: formatCompact(scene.likes) },
        { icon: 'comment', y: 340, color: '#FFFFFF', count: formatCompact(scene.comments) },
        { icon: 'bookmark', y: 402, color: '#FFFFFF', count: formatCompact(scene.saves) },
        { icon: 'share', y: 464, color: '#FFFFFF', count: formatCompact(scene.shares) }
    ];
    for (const a of actions) {
        ctx.save();
        ctx.translate(railX, a.y);
        ctx.scale(1 + 0.07 * kick, 1 + 0.07 * kick);
        drawIcon(ctx, a.icon, 0, 0, 33, a.color, { lineWidth: 2 });
        ctx.restore();
        drawText(ctx, a.count, railX, a.y + 25, { size: 12, family: SANS, weight: 600, color: '#FFFFFF', align: 'center' });
    }

    ctx.save();
    ctx.translate(railX, 520);
    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    const discAng = t * 1.5;
    ctx.save();
    ctx.rotate(discAng);
    if (meta.artImg && coverDraw(ctx, meta.artImg, -14, -14, 28, 28, { radius: 14, zoom: 1.05 })) {
        /* spinning disc */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();

    drawLyricCrossfade(ctx, scene, t, {
        cx: 36,
        align: 'left',
        mode: 'reveal',
        accent: '#FE2C55',
        color: '#FFFFFF',
        glow: 16,
        echo: '#25F4EE',
        pop: 0.055
    }, (L) => 416 - L.height / 2);
    drawText(ctx, `@${meta.handle}`, 36, 448, { size: 20, family: BOLD, weight: 700, color: '#FFFFFF', glow: 8, glowColor: 'rgba(0,0,0,.6)' });
    drawText(ctx, '#mograph #lirik #fyp', 36, 474, { size: 16, family: SANS, weight: 600, color: 'rgba(255,255,255,.9)' });
    ctx.save();
    ctx.beginPath();
    ctx.rect(36, 494, 566, 28);
    ctx.clip();
    drawIcon(ctx, 'tiktok', 45, 508, 15, '#FFFFFF');
    const track = `♪ ${meta.displayTitle}${meta.displayArtist ? ` — ${meta.displayArtist}` : ''}   ·   ${meta.brandWord}`;
    ctx.font = `500 15px ${SANS}`;
    const tw = ctx.measureText(track).width;
    const span = Math.max(180, tw + 40);
    const scroll = (t * 46) % span;
    drawText(ctx, track, 64 - scroll, 509, { size: 15, family: SANS, weight: 500, color: '#FFFFFF' });
    drawText(ctx, track, 64 - scroll + span, 509, { size: 15, family: SANS, weight: 500, color: '#FFFFFF' });
    ctx.restore();
    drawProgressLine(ctx, 0, HEIGHT - 3, WIDTH, clipProgressAt(meta, t), 'rgba(255,255,255,.92)', 'rgba(255,255,255,.24)', 3);
}

function drawX(ctx, t, scene, meta) {
    const kick = energyAt(meta, t, 'k');
    const blue = meta.customAccent ? meta.accent : '#1D9BF0';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const glow = ctx.createRadialGradient(610, 40, 10, 610, 40, 360);
    glow.addColorStop(0, rgba(blue, 0.13));
    glow.addColorStop(1, rgba(blue, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawIcon(ctx, 'back', 34, 34, 24, '#E7E9EA', { lineWidth: 2.2 });
    drawText(ctx, 'Post', 308, 35, { size: 19, family: BOLD, weight: 700, color: '#E7E9EA' });
    drawIcon(ctx, 'x', 686, 35, 21, '#E7E9EA', { lineWidth: 2.5 });
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(0, 62, WIDTH, 1);

    const avX = 58;
    const avY = 102;
    if (meta.artImg && coverDraw(ctx, meta.artImg, avX - 23, avY - 23, 46, 46, { radius: 23, zoom: 1.06 + 0.02 * kick })) {
        /* avatar */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(avX, avY, 23, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, (meta.handle[0] || 'M').toUpperCase(), avX, avY + 1, { size: 21, family: BOLD, weight: 700, align: 'center' });
    }
    drawText(ctx, meta.brandWord || 'IsseiMD', 94, 92, { size: 18, family: BOLD, weight: 700, color: '#E7E9EA' });
    ctx.font = `700 18px ${BOLD}`;
    const nameW = Math.min(ctx.measureText(meta.brandWord || 'IsseiMD').width, 360);
    const badgeX = 94 + nameW + 22;
    if (!meta.customAccent) drawVerifiedBadge(ctx, badgeX, 92, 16, blue);
    else drawText(ctx, '✓', badgeX, 92, { size: 16, family: SANS, weight: 700, color: blue, align: 'center' });
    drawText(ctx, `@${meta.handle}`, 94, 115, { size: 15, family: SANS, color: '#71767B' });
    drawIcon(ctx, 'dots', 684, 102, 22, '#71767B');

    drawLyricCrossfade(ctx, scene, t, {
        cx: 36,
        cy: 250,
        align: 'left',
        mode: 'reveal',
        accent: blue,
        color: '#F7F9F9',
        glow: 10,
        echo: null,
        pop: 0.035
    });

    drawText(ctx, `2j · ${formatCompact(scene.views)} Views`, 36, 372, { size: 14, family: SANS, color: '#71767B' });
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(36, 392, WIDTH - 72, 1);
    const stats = [
        [`${formatCompact(scene.reposts)}`, 'Reposts'],
        [`${formatCompact(scene.likes)}`, 'Likes'],
        [`${formatCompact(scene.replies)}`, 'Balasan']
    ];
    let sx = 36;
    for (const [num, label] of stats) {
        drawText(ctx, num, sx, 414, { size: 14, family: BOLD, weight: 700, color: '#E7E9EA' });
        const nw = (() => { ctx.save(); ctx.font = `700 14px ${BOLD}`; const w = ctx.measureText(num).width; ctx.restore(); return w; })();
        drawText(ctx, label, sx + nw + 5, 414, { size: 14, family: SANS, color: '#71767B' });
        ctx.save();
        ctx.font = `400 14px ${SANS}`;
        sx += nw + 5 + ctx.measureText(label).width + 22;
        ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(36, 434, WIDTH - 72, 1);

    const actions = [
        { icon: 'comment', x: 78, color: '#71767B', count: formatCompact(scene.replies) },
        { icon: 'repeat', x: 206, color: '#00BA7C', count: formatCompact(scene.reposts) },
        { icon: 'heart', x: 338, color: '#F91880', count: formatCompact(scene.likes) },
        { icon: 'bookmark', x: 468, color: '#71767B', count: null },
        { icon: 'share', x: 592, color: '#71767B', count: null }
    ];
    for (const a of actions) {
        ctx.save();
        ctx.translate(a.x, 470);
        ctx.scale(1 + 0.06 * kick, 1 + 0.06 * kick);
        drawIcon(ctx, a.icon, 0, 0, 23, a.color, { lineWidth: 1.9 });
        ctx.restore();
        if (a.count) drawText(ctx, a.count, a.x + 20, 471, { size: 13, family: SANS, color: '#71767B' });
    }
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(0, 496, WIDTH, 1);
    if (meta.artImg && coverDraw(ctx, meta.artImg, 36, 510, 32, 32, { radius: 16, zoom: 1.06 })) {
        /* reply avatar */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(52, 526, 16, 0, Math.PI * 2);
        ctx.fill();
    }
    drawPill(ctx, 82, 506, 486, 40, { fill: 'rgba(0,0,0,0)', stroke: '#2F3336', radius: 20, lineWidth: 1.5 });
    drawText(ctx, 'Post your reply', 104, 526, { size: 16, family: SANS, color: '#71767B' });
    drawPill(ctx, 584, 506, 100, 40, { fill: blue, radius: 20 });
    drawText(ctx, 'Reply', 634, 526, { size: 15, family: BOLD, weight: 700, color: '#FFFFFF', align: 'center' });
}

function drawTelegramBubble(ctx, b, x, y) {
    const outgoing = b.side === 'right';
    const fill = outgoing ? '#2B5278' : '#182533';
    const radii = outgoing ? [18, 18, 5, 18] : [18, 18, 18, 5];
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.38)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = fill;
    roundRectPath(ctx, x, y, b.w, b.h, radii);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `400 ${b.fontPx}px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < b.lines.length; i++) {
        ctx.fillText(b.lines[i], x + 20, y + 15 + b.lineH / 2 + i * b.lineH);
    }
    const ty = y + b.h - 14;
    ctx.fillStyle = 'rgba(255,255,255,.56)';
    ctx.font = `400 12px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(b.time, x + b.w - (outgoing ? 32 : 14), ty);
    ctx.restore();
    if (outgoing) drawIcon(ctx, 'checks', x + b.w - 18, ty - 1, 17, '#64B5EF', { lineWidth: 2.1 });
}

function drawTelegram(ctx, t, scene, meta) {
    ctx.fillStyle = '#0E1621';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (meta.artBlur) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        coverDraw(ctx, meta.artBlur, 0, 0, WIDTH, HEIGHT, {
            zoom: 1.12,
            ox: 0.5 + 0.02 * Math.sin(t * 0.1),
            oy: 0.5 + 0.015 * Math.cos(t * 0.08)
        });
        ctx.restore();
        ctx.fillStyle = 'rgba(14,22,33,.78)';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    drawWaDoodle(ctx);
    const kick = energyAt(meta, t, 'k');
    const glow = ctx.createRadialGradient(WIDTH / 2, 120, 20, WIDTH / 2, 120, WIDTH * 0.7);
    glow.addColorStop(0, rgba('#2AABEE', 0.12 + 0.05 * kick));
    glow.addColorStop(1, rgba('#2AABEE', 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const headerH = 98;
    ctx.fillStyle = '#17212B';
    ctx.fillRect(0, 0, WIDTH, headerH);
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    ctx.fillRect(0, headerH - 1, WIDTH, 1);
    drawIcon(ctx, 'back', 34, 49, 27, '#FFFFFF', { lineWidth: 2.3 });
    if (meta.artImg && coverDraw(ctx, meta.artImg, 64, 24, 50, 50, { radius: 25, zoom: 1.06 })) {
        /* avatar */
    } else {
        ctx.fillStyle = '#2B5278';
        ctx.beginPath();
        ctx.arc(89, 49, 25, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, (meta.handle[0] || 'M').toUpperCase(), 89, 50, { size: 23, family: BOLD, weight: 700, align: 'center' });
    }
    drawText(ctx, clipText(meta.contactName, 22), 128, 39, { size: 24, family: BOLD, weight: 700, color: '#FFFFFF' });
    drawText(ctx, 'online', 128, 64, { size: 15, family: SANS, color: '#7D8E98' });
    drawIcon(ctx, 'search', 606, 49, 25, '#FFFFFF', { lineWidth: 2 });
    drawIcon(ctx, 'phone', 670, 49, 23, '#FFFFFF', { lineWidth: 2 });

    drawPill(ctx, WIDTH / 2 - 46, 114, 92, 27, { fill: 'rgba(23,33,43,.92)', radius: 8 });
    drawText(ctx, 'Hari ini', WIDTH / 2, 127.5, { size: 13, family: SANS, weight: 600, color: '#7D8E98', align: 'center' });

    const clipTop = 152;
    const clipBottom = HEIGHT - 96;
    const bubbles = scene.bubbles || [];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, clipTop, WIDTH, clipBottom - clipTop);
    ctx.clip();
    const visible = bubbles.filter((b) => t >= b.start);
    let yBottom = clipBottom - 4;
    const ys = new Map();
    for (let i = visible.length - 1; i >= 0; i--) {
        const b = visible[i];
        yBottom -= b.h;
        ys.set(b, yBottom);
        yBottom -= 11;
    }
    let nextBubble = null;
    for (const b of bubbles) {
        if (t < b.start) { nextBubble = b; break; }
    }
    const showTyping = nextBubble && nextBubble.start - t <= 0.5 && nextBubble.start - t > 0.02;
    for (let i = 0; i < visible.length; i++) {
        const b = visible[i];
        let push = 0;
        for (let j = i + 1; j < visible.length; j++) {
            const later = visible[j];
            push += (later.h + 11) * (1 - easeOutQuint(clamp((t - later.start) / 0.36)));
        }
        const local = t - b.start;
        const appear = easeOutQuint(clamp(local / 0.22));
        const scale = 0.78 + 0.22 * springOut(clamp(local / 0.4));
        const rise = (1 - appear) * 22;
        const x = b.side === 'left' ? 14 : WIDTH - 14 - b.w;
        const y = ys.get(b) + push + rise;
        const anchorX = b.side === 'left' ? x + 28 : x + b.w - 28;
        ctx.save();
        ctx.globalAlpha = clamp(local / 0.12);
        ctx.translate(anchorX, y + b.h);
        ctx.scale(scale, scale);
        ctx.translate(-anchorX, -(y + b.h));
        drawTelegramBubble(ctx, b, x, y);
        ctx.restore();
    }
    if (showTyping) {
        const side = nextBubble.side;
        const w = 70;
        const h = 44;
        const x = side === 'left' ? 14 : WIDTH - 14 - w;
        const y = clipBottom - 4 - h;
        const fill = side === 'right' ? '#2B5278' : '#182533';
        const radii = side === 'right' ? [18, 18, 5, 18] : [18, 18, 18, 5];
        ctx.save();
        ctx.globalAlpha = clamp((0.5 - (nextBubble.start - t)) / 0.16) * 0.94;
        ctx.fillStyle = fill;
        roundRectPath(ctx, x, y, w, h, radii);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.86)';
        for (let d = 0; d < 3; d++) {
            const bounce = Math.max(0, Math.sin((t * 7 + d * 0.6) % (Math.PI * 2))) * 3.3;
            ctx.beginPath();
            ctx.arc(x + 24 + d * 11, y + h / 2 - bounce, 4, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }
    ctx.restore();

    const barTop = HEIGHT - 86;
    ctx.fillStyle = '#17212B';
    ctx.fillRect(0, barTop, WIDTH, HEIGHT - barTop);
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    ctx.fillRect(0, barTop, WIDTH, 1);
    drawIcon(ctx, 'plus', 32, barTop + 42, 26, '#7D8E98', { lineWidth: 2 });
    const pillX = 60;
    const pillY = barTop + 16;
    const pillW = WIDTH - 60 - 76;
    const pillH = 48;
    drawPill(ctx, pillX, pillY, pillW, pillH, { fill: '#242F3D', radius: 24 });
    drawText(ctx, 'Message', pillX + 22, pillY + 25, { size: 18, family: SANS, color: '#7D8E98' });
    drawIcon(ctx, 'emoji', pillX + pillW - 58, pillY + 24, 23, '#7D8E98');
    drawIcon(ctx, 'mic', pillX + pillW - 24, pillY + 24, 23, '#7D8E98', { lineWidth: 1.8 });
    drawIcon(ctx, 'camera', 688, barTop + 42, 25, '#7D8E98', { lineWidth: 1.8 });
}

function drawDiscord(ctx, t, scene, meta) {
    const kick = energyAt(meta, t, 'k');
    ctx.fillStyle = '#313338';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = '#1E1F22';
    ctx.fillRect(0, 0, 64, HEIGHT);
    ctx.fillStyle = '#2B2D31';
    ctx.fillRect(64, 0, 148, HEIGHT);

    drawPill(ctx, 15, 24, 40, 40, { fill: '#313338', radius: 14 });
    drawIcon(ctx, 'discord', 35, 44, 25, '#FFFFFF', { lineWidth: 1.8 });
    ctx.fillStyle = 'rgba(255,255,255,.08)';
    ctx.fillRect(18, 74, 32, 1);
    drawPill(ctx, 0, 94, 4, 30, { fill: '#FFFFFF', radius: 2 });
    drawPill(ctx, 12, 90, 44, 44, { fill: '#5865F2', radius: 15 });
    drawIcon(ctx, 'music', 34, 112, 23, '#FFFFFF', { lineWidth: 2 });
    drawPill(ctx, 12, 150, 44, 44, { fill: '#36393F', radius: 15 });
    drawText(ctx, 'I', 34, 172, { size: 19, family: BOLD, weight: 700, color: '#DCDDDE', align: 'center' });
    drawPill(ctx, 12, 210, 44, 44, { fill: '#2B2D31', radius: 22 });
    drawIcon(ctx, 'plus', 34, 232, 21, '#3BA55D', { lineWidth: 2.2 });

    drawText(ctx, 'IsseiMD Server', 78, 32, { size: 15, family: BOLD, weight: 700, color: '#F2F3F5' });
    ctx.strokeStyle = '#949BA4';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(188, 27);
    ctx.lineTo(194, 33);
    ctx.lineTo(188, 39);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    ctx.fillRect(78, 54, 118, 1);
    drawText(ctx, 'INFORMASI', 80, 76, { size: 11, family: SANS, weight: 700, color: '#949BA4' });
    const channels = [
        { name: 'umum', y: 102 },
        { name: 'musik', y: 138, active: true },
        { name: 'request', y: 174 },
        { name: 'lirik', y: 210 }
    ];
    for (const c of channels) {
        if (c.active) drawPill(ctx, 70, c.y - 16, 136, 32, { fill: 'rgba(255,255,255,.09)', radius: 5 });
        drawText(ctx, '#', 86, c.y, { size: 17, family: SANS, weight: 600, color: c.active ? '#FFFFFF' : '#949BA4' });
        drawText(ctx, c.name, 104, c.y, { size: 15, family: SANS, weight: c.active ? 600 : 500, color: c.active ? '#FFFFFF' : '#949BA4' });
    }
    drawText(ctx, 'VOICE', 80, 262, { size: 11, family: SANS, weight: 700, color: '#949BA4' });
    drawIcon(ctx, 'music', 90, 292, 14, '#949BA4');
    drawText(ctx, 'Musik 24/7', 102, 292, { size: 14, family: SANS, color: '#949BA4' });
    drawIcon(ctx, 'music', 90, 322, 14, '#949BA4');
    drawText(ctx, 'Lounge', 102, 322, { size: 14, family: SANS, color: '#949BA4' });

    ctx.fillStyle = '#232428';
    ctx.fillRect(64, 488, 148, 64);
    if (meta.artImg && coverDraw(ctx, meta.artImg, 78, 500, 36, 36, { radius: 18, zoom: 1.06 })) {
        /* user avatar */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(96, 518, 18, 0, Math.PI * 2);
        ctx.fill();
    }
    drawText(ctx, meta.brandWord || 'IsseiMD', 122, 512, { size: 13, family: BOLD, weight: 700, color: '#F2F3F5' });
    drawText(ctx, '#1234', 122, 529, { size: 11, family: SANS, color: '#949BA4' });
    drawIcon(ctx, 'mic', 174, 519, 17, '#949BA4', { lineWidth: 1.7 });
    drawIcon(ctx, 'menu', 198, 519, 17, '#949BA4', { lineWidth: 1.7 });

    ctx.fillStyle = '#313338';
    ctx.fillRect(212, 0, WIDTH - 212, HEIGHT);
    drawText(ctx, '#', 230, 27, { size: 21, family: SANS, weight: 600, color: '#949BA4' });
    drawText(ctx, 'musik', 246, 27, { size: 17, family: BOLD, weight: 700, color: '#F2F3F5' });
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(302, 17, 1, 20);
    drawText(ctx, 'mendengarkan bareng', 314, 27, { size: 14, family: SANS, color: '#949BA4' });
    drawIcon(ctx, 'bell', 626, 27, 21, '#B5BAC1', { lineWidth: 1.8 });
    drawIcon(ctx, 'bookmark', 666, 27, 21, '#B5BAC1', { lineWidth: 1.8 });
    drawIcon(ctx, 'search', 700, 27, 20, '#B5BAC1', { lineWidth: 2 });
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.fillRect(212, 54, WIDTH - 212, 1);

    if (meta.artImg && coverDraw(ctx, meta.artImg, 234, 78, 42, 42, { radius: 21, zoom: 1.06 })) {
        /* bot avatar */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(255, 99, 21, 0, Math.PI * 2);
        ctx.fill();
    }
    drawText(ctx, 'Mograph', 288, 88, { size: 16, family: BOLD, weight: 700, color: '#F2F3F5' });
    ctx.font = `700 16px ${BOLD}`;
    const botW = ctx.measureText('Mograph').width;
    drawPill(ctx, 288 + botW + 8, 79, 36, 17, { fill: '#5865F2', radius: 4 });
    drawText(ctx, 'BOT', 288 + botW + 26, 87.5, { size: 10, family: BOLD, weight: 700, color: '#FFFFFF', align: 'center' });
    drawText(ctx, 'Hari ini pukul 20.14', 288 + botW + 52, 88, { size: 12, family: SANS, color: '#949BA4' });
    drawText(ctx, 'Sekarang memutar:', 288, 112, { size: 14, family: SANS, color: '#DCDDDE' });
    drawIcon(ctx, 'music', 678, 88, 18, '#949BA4', { lineWidth: 1.7 });

    const ex = 288;
    const ey = 132;
    const ew = 396;
    const eh = 284;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.28)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = '#2B2D31';
    roundRectPath(ctx, ex, ey, ew, eh, 6);
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRectPath(ctx, ex, ey, ew, eh, 6);
    ctx.clip();
    ctx.fillStyle = meta.accent;
    ctx.fillRect(ex, ey, 4, eh);
    ctx.restore();
    drawText(ctx, 'NOW PLAYING', ex + 18, ey + 18, { size: 11, family: BOLD, weight: 700, color: meta.accent });
    ctx.save();
    ctx.beginPath();
    ctx.rect(ex + 18, ey + 30, 278, 58);
    ctx.clip();
    drawText(ctx, meta.displayTitle || meta.brandWord, ex + 18, ey + 44, { size: 18, family: BOLD, weight: 700, color: '#FFFFFF' });
    drawText(ctx, meta.displayArtist || 'IsseiMD', ex + 18, ey + 66, { size: 13, family: SANS, color: '#B5BAC1' });
    ctx.restore();
    drawText(ctx, 'Single · 2026', ex + 18, ey + 86, { size: 12, family: SANS, color: '#949BA4' });
    if (meta.artImg && coverDraw(ctx, meta.artImg, ex + ew - 88, ey + 16, 72, 72, { radius: 6, zoom: 1.05 })) {
        /* embed thumbnail */
    } else {
        ctx.fillStyle = meta.accent;
        roundRectPath(ctx, ex + ew - 88, ey + 16, 72, 72, 6);
        ctx.fill();
    }
    drawLyricCrossfade(ctx, scene, t, {
        cx: ex + ew / 2,
        cy: ey + 168,
        align: 'center',
        mode: 'reveal',
        accent: meta.accent,
        color: '#FFFFFF',
        glow: 12,
        echo: null,
        pop: 0.045
    });
    const prog = clipProgressAt(meta, t);
    drawProgressLine(ctx, ex + 18, ey + 242, ew - 36, prog, meta.accent, 'rgba(255,255,255,.16)', 4);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(ex + 18 + (ew - 36) * prog, ey + 244, 4.5 + 1.5 * kick, 0, Math.PI * 2);
    ctx.fill();
    const cur = (meta.clipOffset || 0) + t;
    const total = meta.clipEnd || cur;
    drawText(ctx, bv.formatClock(cur), ex + 18, ey + 260, { size: 11, family: SANS, color: '#949BA4' });
    drawText(ctx, bv.formatClock(total), ex + ew - 18, ey + 260, { size: 11, family: SANS, color: '#949BA4', align: 'right' });

    drawPill(ctx, ex, 430, 84, 28, { fill: '#2B2D31', radius: 8, stroke: 'rgba(255,255,255,.06)', lineWidth: 1 });
    drawIcon(ctx, 'heart', ex + 18, 444, 15, '#EB459E');
    drawText(ctx, '24', ex + 34, 444, { size: 13, family: SANS, weight: 600, color: '#DCDDDE' });
    drawPill(ctx, ex + 92, 430, 76, 28, { fill: '#2B2D31', radius: 8, stroke: 'rgba(255,255,255,.06)', lineWidth: 1 });
    drawIcon(ctx, 'comment', ex + 110, 444, 14, '#949BA4');
    drawText(ctx, '6', ex + 126, 444, { size: 13, family: SANS, weight: 600, color: '#DCDDDE' });

    ctx.fillStyle = '#383A40';
    roundRectPath(ctx, 228, 486, 462, 44, 8);
    ctx.fill();
    drawIcon(ctx, 'plus', 252, 508, 20, '#B5BAC1', { lineWidth: 2 });
    drawText(ctx, 'Kirim pesan ke #musik', 274, 508, { size: 14, family: SANS, color: '#949BA4' });
    drawIcon(ctx, 'emoji', 640, 508, 20, '#B5BAC1');
    drawIcon(ctx, 'mic', 672, 508, 19, '#B5BAC1', { lineWidth: 1.8 });
}

function drawApple(ctx, t, scene, meta) {
    const kick = energyAt(meta, t, 'k');
    const accent = meta.customAccent ? meta.accent : '#FA243C';
    ctx.fillStyle = '#0A0A0C';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (meta.artBlur) {
        ctx.save();
        ctx.globalAlpha = 0.82;
        coverDraw(ctx, meta.artBlur, 0, 0, WIDTH, HEIGHT, {
            zoom: 1.16 + 0.025 * Math.sin(t * 0.16),
            ox: 0.5 + 0.025 * Math.sin(t * 0.13),
            oy: 0.5 + 0.02 * Math.cos(t * 0.11)
        });
        ctx.restore();
    }
    const shade = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    shade.addColorStop(0, 'rgba(8,8,12,.62)');
    shade.addColorStop(0.45, 'rgba(8,8,12,.38)');
    shade.addColorStop(1, 'rgba(8,8,12,.86)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const glow = ctx.createRadialGradient(WIDTH / 2, 260, 40, WIDTH / 2, 260, 380);
    glow.addColorStop(0, rgba(accent, 0.1 + 0.04 * kick));
    glow.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (meta.artImg && coverDraw(ctx, meta.artImg, 30, 24, 32, 32, { radius: 7, zoom: 1.05 })) {
        /* mini art */
    } else {
        ctx.fillStyle = accent;
        roundRectPath(ctx, 30, 24, 32, 32, 7);
        ctx.fill();
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(74, 14, 500, 44);
    ctx.clip();
    drawText(ctx, meta.displayTitle || meta.brandWord, 74, 33, { size: 14, family: BOLD, weight: 700, color: '#FFFFFF' });
    drawText(ctx, meta.displayArtist || 'IsseiMD', 74, 50, { size: 12, family: SANS, color: 'rgba(255,255,255,.62)' });
    ctx.restore();
    drawText(ctx, 'Lyrics', 688, 39, { size: 14, family: BOLD, weight: 700, color: accent, align: 'right' });

    const { index } = activeLyricOf(scene, t);
    const lyrics = scene.lyrics || [];
    const drawContextLine = (L, cy, alpha) => {
        if (!L) return;
        ctx.save();
        ctx.font = `600 21px ${SANS}`;
        const lines = wrapText(ctx, L.text, 600).slice(0, 2);
        ctx.restore();
        lines.forEach((ln, i) => {
            drawText(ctx, ln, WIDTH / 2, cy + (i - (lines.length - 1) / 2) * 27, {
                size: 21,
                family: SANS,
                weight: 600,
                color: '#FFFFFF',
                align: 'center',
                alpha
            });
        });
    };
    drawContextLine(lyrics[index - 1], 132, 0.34);
    drawContextLine(lyrics[index + 1], 386, 0.34);
    drawLyricCrossfade(ctx, scene, t, {
        cx: WIDTH / 2,
        cy: 260,
        align: 'center',
        mode: 'karaoke',
        accent,
        color: '#FFFFFF',
        glow: 18,
        dim: 0.28,
        pop: 0.045,
        underline: false
    });

    const prog = clipProgressAt(meta, t);
    const px = 70;
    const pw = WIDTH - 140;
    const py = 452;
    drawProgressLine(ctx, px, py, pw, prog, 'rgba(255,255,255,.9)', 'rgba(255,255,255,.24)', 4);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(px + pw * prog, py + 2, 6.5 + 1.5 * kick, 0, Math.PI * 2);
    ctx.fill();
    const cur = (meta.clipOffset || 0) + t;
    const total = meta.clipEnd || cur;
    drawText(ctx, bv.formatClock(cur), px, py + 20, { size: 12, family: SANS, color: 'rgba(255,255,255,.58)' });
    drawText(ctx, `-${bv.formatClock(Math.max(0, total - cur))}`, px + pw, py + 20, { size: 12, family: SANS, color: 'rgba(255,255,255,.58)', align: 'right' });

    const cy = 512;
    drawIcon(ctx, 'shuffle', 178, cy, 24, 'rgba(255,255,255,.72)', { lineWidth: 2.1 });
    drawIcon(ctx, 'prev', 268, cy, 31, '#FFFFFF', { lineWidth: 2.4 });
    ctx.save();
    ctx.shadowColor = rgba(accent, 0.55);
    ctx.shadowBlur = 24;
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(360, cy, 31 + 1.5 * kick, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(352, cy - 12);
    ctx.lineTo(372, cy);
    ctx.lineTo(352, cy + 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    drawIcon(ctx, 'next', 452, cy, 31, '#FFFFFF', { lineWidth: 2.4 });
    drawIcon(ctx, 'repeat', 542, cy, 24, 'rgba(255,255,255,.72)', { lineWidth: 2.1 });
}

function drawSoundcloud(ctx, t, scene, meta) {
    const kick = energyAt(meta, t, 'k');
    const orange = '#FF5500';
    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (meta.artBlur) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        coverDraw(ctx, meta.artBlur, 0, 0, WIDTH, HEIGHT, {
            zoom: 1.12 + 0.02 * Math.sin(t * 0.12),
            ox: 0.5 + 0.02 * Math.sin(t * 0.15)
        });
        ctx.restore();
        ctx.fillStyle = 'rgba(17,17,17,.84)';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    const glow = ctx.createRadialGradient(640, 20, 10, 640, 20, 460);
    glow.addColorStop(0, rgba(orange, 0.16 + 0.05 * kick));
    glow.addColorStop(1, rgba(orange, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawIcon(ctx, 'soundcloud', 38, 28, 25, orange, { lineWidth: 1.9 });
    drawText(ctx, 'SoundCloud', 58, 28, { size: 17, family: BOLD, weight: 700, color: '#FFFFFF' });
    drawText(ctx, 'Home', 278, 28, { size: 14, family: SANS, weight: 600, color: '#FFFFFF' });
    drawPill(ctx, 278, 46, 38, 2, { fill: orange, radius: 1 });
    drawText(ctx, 'Feed', 340, 28, { size: 14, family: SANS, color: '#9A9A9A' });
    drawText(ctx, 'Library', 394, 28, { size: 14, family: SANS, color: '#9A9A9A' });
    drawIcon(ctx, 'search', 602, 28, 23, '#BDBDBD', { lineWidth: 2 });
    if (meta.artImg && coverDraw(ctx, meta.artImg, 662, 14, 28, 28, { radius: 14, zoom: 1.05 })) {
        /* avatar */
    } else {
        ctx.fillStyle = orange;
        ctx.beginPath();
        ctx.arc(676, 28, 14, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.09)';
    ctx.fillRect(0, 56, WIDTH, 1);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.58)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 10;
    if (!(meta.artImg && coverDraw(ctx, meta.artImg, 50, 88, 182, 182, { radius: 8, zoom: 1.04 + 0.015 * kick }))) {
        ctx.fillStyle = '#242424';
        roundRectPath(ctx, 50, 88, 182, 182, 8);
        ctx.fill();
        drawIcon(ctx, 'music', 141, 179, 60, orange, { lineWidth: 2 });
    }
    ctx.restore();

    drawText(ctx, 'TRACK', 254, 102, { size: 11, family: BOLD, weight: 700, color: orange });
    ctx.save();
    ctx.beginPath();
    ctx.rect(254, 110, 408, 36);
    ctx.clip();
    drawText(ctx, meta.displayTitle || meta.brandWord, 254, 126, { size: 27, family: BOLD, weight: 700, color: '#FFFFFF' });
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.rect(254, 142, 408, 26);
    ctx.clip();
    drawText(ctx, meta.displayArtist || 'IsseiMD', 254, 154, { size: 17, family: SANS, weight: 500, color: '#FF7700' });
    ctx.restore();
    drawText(ctx, `${formatCompact(scene.plays)} plays · ${formatCompact(scene.likes)} suka · 2 jam`, 254, 180, { size: 13, family: SANS, color: '#9A9A9A' });

    ctx.save();
    ctx.shadowColor = rgba(orange, 0.45);
    ctx.shadowBlur = 18;
    ctx.fillStyle = orange;
    ctx.beginPath();
    ctx.arc(282, 220, 25 + 1.5 * kick, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(276, 210);
    ctx.lineTo(293, 220);
    ctx.lineTo(276, 230);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    drawIcon(ctx, 'heart', 344, 220, 23, orange);
    drawText(ctx, formatCompact(scene.likes), 360, 221, { size: 13, family: SANS, color: '#C4C4C4' });
    drawIcon(ctx, 'comment', 444, 220, 22, '#BDBDBD', { lineWidth: 1.9 });
    drawText(ctx, formatCompact(scene.comments), 460, 221, { size: 13, family: SANS, color: '#C4C4C4' });
    drawIcon(ctx, 'repeat', 540, 220, 22, '#BDBDBD', { lineWidth: 1.9 });
    drawText(ctx, formatCompact(scene.reposts), 556, 221, { size: 13, family: SANS, color: '#C4C4C4' });
    drawIcon(ctx, 'share', 628, 220, 22, '#BDBDBD', { lineWidth: 1.9 });
    drawIcon(ctx, 'dots', 676, 220, 22, '#BDBDBD');

    const rng = brat.mulberry32(hashOf(`${meta.displayTitle}|soundcloud-wave`));
    const bars = 96;
    const bx = 54;
    const bw = 4;
    const gap = 3;
    const cy = 284;
    const prog = clipProgressAt(meta, t);
    for (let i = 0; i < bars; i++) {
        const h = 7 + rng() * 28 + Math.max(0, Math.sin(i * 0.29)) * 7 + kick * 3;
        const played = (i + 0.5) / bars <= prog;
        ctx.fillStyle = played ? orange : '#444444';
        roundRectPath(ctx, bx + i * (bw + gap), cy - h / 2, bw, h, bw / 2);
        ctx.fill();
    }
    const cur = (meta.clipOffset || 0) + t;
    const total = meta.clipEnd || cur;
    drawText(ctx, bv.formatClock(cur), 54, 320, { size: 12, family: SANS, color: '#9A9A9A' });
    drawText(ctx, bv.formatClock(total), 666, 320, { size: 12, family: SANS, color: '#9A9A9A', align: 'right' });

    drawLyricCrossfade(ctx, scene, t, {
        cx: WIDTH / 2,
        cy: 392,
        align: 'center',
        mode: 'reveal',
        accent: orange,
        color: '#FFFFFF',
        glow: 12,
        echo: 'rgba(255,119,0,.55)',
        pop: 0.045
    });

    ctx.fillStyle = 'rgba(255,255,255,.08)';
    ctx.fillRect(0, 462, WIDTH, 1);
    if (meta.artImg && coverDraw(ctx, meta.artImg, 38, 492, 34, 34, { radius: 17, zoom: 1.06 })) {
        /* commenter avatar */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(55, 509, 17, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.fillStyle = '#1A1A1A';
    roundRectPath(ctx, 84, 488, 482, 42, 21);
    ctx.fill();
    ctx.strokeStyle = '#303030';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, 84, 488, 482, 42, 21);
    ctx.stroke();
    drawText(ctx, 'Add a comment', 106, 509, { size: 15, family: SANS, color: '#777777' });
    drawPill(ctx, 578, 488, 88, 42, { fill: orange, radius: 21 });
    drawText(ctx, 'Post', 622, 509, { size: 14, family: BOLD, weight: 700, color: '#FFFFFF', align: 'center' });
}

function drawThreads(ctx, t, scene, meta) {
    const kick = energyAt(meta, t, 'k');
    ctx.fillStyle = '#FAFAFA';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const tint = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    tint.addColorStop(0, 'rgba(255,255,255,0)');
    tint.addColorStop(1, rgba(meta.accent, 0.045));
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawIcon(ctx, 'threads', 38, 33, 25, '#101010');
    drawText(ctx, 'For you', 76, 34, { size: 16, family: BOLD, weight: 700, color: '#101010' });
    drawPill(ctx, 164, 27, 9, 9, { fill: '#101010', radius: 5 });
    drawIcon(ctx, 'search', 640, 34, 24, '#101010', { lineWidth: 2 });
    drawIcon(ctx, 'menu', 686, 34, 23, '#101010', { lineWidth: 2.1 });
    ctx.fillStyle = 'rgba(0,0,0,.09)';
    ctx.fillRect(0, 62, WIDTH, 1);

    const avX = 60;
    const avY = 110;
    if (meta.artImg && coverDraw(ctx, meta.artImg, avX - 25, avY - 25, 50, 50, { radius: 25, zoom: 1.06 + 0.015 * kick })) {
        /* avatar */
    } else {
        ctx.fillStyle = meta.accent;
        ctx.beginPath();
        ctx.arc(avX, avY, 25, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, (meta.handle[0] || 'M').toUpperCase(), avX, avY + 1, { size: 22, family: BOLD, weight: 700, align: 'center' });
    }
    drawText(ctx, meta.handle || 'isseimd', 98, 98, { size: 19, family: BOLD, weight: 700, color: '#101010' });
    ctx.font = `700 19px ${BOLD}`;
    const nameW = ctx.measureText(meta.handle || 'isseimd').width;
    drawVerifiedBadge(ctx, 98 + nameW + 15, 98, 15, '#0095F6');
    drawText(ctx, '2j', 684, 100, { size: 14, family: SANS, color: '#737373', align: 'right' });
    drawText(ctx, `@${meta.handle}`, 98, 122, { size: 14, family: SANS, color: '#737373' });

    drawLyricCrossfade(ctx, scene, t, {
        cx: 98,
        cy: 246,
        align: 'left',
        mode: 'reveal',
        accent: meta.accent,
        color: '#101010',
        glow: 0,
        echo: null,
        pop: 0.025
    });

    const actions = [
        { icon: 'heart', x: 116, color: '#FF3040', count: formatCompact(scene.likes) },
        { icon: 'comment', x: 258, color: '#101010', count: formatCompact(scene.replies) },
        { icon: 'repeat', x: 400, color: '#101010', count: formatCompact(scene.reposts) },
        { icon: 'share', x: 542, color: '#101010', count: null }
    ];
    for (const a of actions) {
        ctx.save();
        ctx.translate(a.x, 392);
        ctx.scale(1 + 0.055 * kick, 1 + 0.055 * kick);
        drawIcon(ctx, a.icon, 0, 0, 24, a.color, { lineWidth: 2 });
        ctx.restore();
        if (a.count) drawText(ctx, a.count, a.x + 20, 393, { size: 13, family: SANS, weight: 500, color: '#737373' });
    }
    ctx.fillStyle = 'rgba(0,0,0,.08)';
    ctx.fillRect(98, 446, 586, 1);
    drawIcon(ctx, 'threads', 56, 490, 19, '#737373');
    drawText(ctx, `Balas @${meta.handle}...`, 86, 490, { size: 15, family: SANS, color: '#9A9A9A' });
    drawIcon(ctx, 'camera', 662, 490, 22, '#737373', { lineWidth: 1.8 });
    drawIcon(ctx, 'mic', 694, 490, 21, '#737373', { lineWidth: 1.8 });
    ctx.fillStyle = 'rgba(0,0,0,.05)';
    ctx.fillRect(0, 532, WIDTH, 1);
}

function drawOutro(ctx, t, scene, meta) {
    const local = t - scene.start;
    if (t < scene.glitchEnd) {
        const span = Math.max(0.3, scene.glitchEnd - scene.start);
        const p = clamp(local / span);
        drawArtBackdrop(ctx, meta, t, { dim: 0.78, accentGlow: 0.16 });
        drawParticles(ctx, meta, t, { alpha: 0.35 });
        ctx.fillStyle = 'rgba(0,0,0,.34)';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
        const word = scene.brandWord;
        const size = fitSingleLine(ctx, word, { family: ITALIC, weight: 700, maxWidth: 600, maxSize: 132, minSize: 60 });
        const zoomIn = easeOutCubic(clamp(p / 0.35));
        const zoomOut = 1 - 0.12 * easeInCubic(clamp((p - 0.55) / 0.45));
        const scale = (0.5 + 0.5 * zoomIn) * zoomOut;
        const jitterAmp = 5 + (p > 0.86 ? 14 : p < 0.12 ? 10 : 0);
        const fr = Math.round(t * 30);
        const jr = brat.mulberry32(hashOf(`${word}|${fr}`));
        const jx = (jr() * 2 - 1) * jitterAmp;
        const jy = (jr() * 2 - 1) * jitterAmp * 0.6;
        const cx = WIDTH / 2;
        const cy = HEIGHT / 2;
        const glow = ctx.createRadialGradient(cx, cy, 20, cx, cy, 300);
        glow.addColorStop(0, `rgba(255,255,255,${0.1 + 0.06 * Math.sin(t * 14)})`);
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);

        ctx.save();
        ctx.translate(cx + jx, cy + jy);
        ctx.scale(scale, scale);
        ctx.rotate(-0.035);
        const split = 4 + 6 * (1 - clamp(local / 0.3)) + (p > 0.82 ? 10 : 0);
        ctx.font = `italic 700 ${size}px ${ITALIC}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(0,225,255,.85)';
        ctx.fillText(word, -split, 0);
        ctx.fillStyle = 'rgba(255,40,40,.85)';
        ctx.fillText(word, split, 0);
        ctx.save();
        ctx.shadowColor = meta.accent;
        ctx.shadowBlur = 26;
        ctx.lineWidth = 7;
        ctx.strokeStyle = meta.accent;
        ctx.strokeText(word, 0, 0);
        ctx.restore();
        const gr = ctx.createLinearGradient(0, -size * 0.55, 0, size * 0.55);
        gr.addColorStop(0, '#FFFFFF');
        gr.addColorStop(0.45, '#E3E6EC');
        gr.addColorStop(0.62, '#9AA0AB');
        gr.addColorStop(0.8, '#F4F5F8');
        gr.addColorStop(1, '#B9BEC8');
        ctx.fillStyle = gr;
        ctx.fillText(word, 0, 0);
        const sliceRand = brat.mulberry32(hashOf(`slice|${fr}`));
        if (p < 0.2 || p > 0.82) {
            for (let s = 0; s < 3; s++) {
                const sy = (sliceRand() * 2 - 1) * size * 0.42;
                const sh = 4 + sliceRand() * 9;
                const dx = (sliceRand() * 2 - 1) * 34;
                ctx.save();
                ctx.beginPath();
                ctx.rect(-180, sy, 360, sh);
                ctx.clip();
                ctx.drawImage(ctx.canvas, 0, 0, WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT);
                ctx.restore();
                ctx.save();
                ctx.globalAlpha = 0.9;
                ctx.fillStyle = s % 2 === 0 ? meta.accent : '#00E1FF';
                ctx.fillRect(-160 + dx, sy, 320, sh);
                ctx.restore();
            }
        }
        ctx.restore();

        const slash = easeOutCubic(clamp((p - 0.42) / 0.22));
        if (slash > 0) {
            ctx.save();
            ctx.translate(cx, cy + size * 0.52);
            ctx.rotate(-0.09);
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = meta.accent;
            roundRectPath(ctx, -size * 2.3 * slash, -5, size * 4.6 * slash, 10, 5);
            ctx.fill();
            ctx.restore();
        }
        if (local < 0.1) {
            ctx.save();
            ctx.globalAlpha = (1 - local / 0.1) * 0.5;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
            ctx.restore();
        }
        return;
    }

    const local2 = t - scene.glitchEnd;
    drawArtBackdrop(ctx, meta, t, { dim: 0.62, accentGlow: 0.18 });
    drawParticles(ctx, meta, t, { alpha: 0.45 });
    const kick = energyAt(meta, t, 'k');
    const cx = WIDTH / 2;
    const inP = springOut(clamp(local2 / 0.55));
    const av = 128;
    const ay = 138 + (1 - inP) * 22;
    ctx.save();
    ctx.translate(cx, ay);
    ctx.scale(Math.max(0.001, inP), Math.max(0.001, inP));
    ctx.shadowColor = rgba(meta.accent, 0.6);
    ctx.shadowBlur = 34;
    ctx.fillStyle = '#101016';
    ctx.beginPath();
    ctx.arc(0, 0, av / 2 + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    if (!(meta.artImg && coverDraw(ctx, meta.artImg, -av / 2, -av / 2, av, av, { radius: av / 2, zoom: 1.05 + 0.02 * kick }))) {
        const g = ctx.createLinearGradient(-av / 2, -av / 2, av / 2, av / 2);
        g.addColorStop(0, meta.accent);
        g.addColorStop(1, '#1A1016');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, av / 2, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, (scene.brandWord[0] || 'M').toUpperCase(), 0, 2, { size: 56, family: ITALIC, weight: 700, align: 'center' });
    }
    ctx.strokeStyle = meta.accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, av / 2 + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const a1 = easeOutCubic(clamp((local2 - 0.1) / 0.35));
    if (a1 > 0) {
        const nameSize = fitSingleLine(ctx, scene.brandWord, { family: BOLD, weight: 700, maxWidth: 600, maxSize: 46, minSize: 28 });
        drawText(ctx, scene.brandWord, cx, 246 + (1 - a1) * 16, {
            size: nameSize,
            family: BOLD,
            weight: 700,
            color: '#FFFFFF',
            align: 'center',
            alpha: a1,
            glow: 16,
            glowColor: meta.accent
        });
    }
    drawText(ctx, `@${scene.handle}`, cx, 286, {
        size: 19,
        family: MONO,
        color: 'rgba(255,255,255,.68)',
        align: 'center',
        alpha: clamp((local2 - 0.18) / 0.35)
    });

    const sp = easeOutCubic(clamp((local2 - 0.28) / 0.38));
    if (sp > 0.01) {
        const barW = 540;
        const barH = 62;
        const barX = cx - barW / 2;
        const barY = 318 + (1 - sp) * 18;
        ctx.save();
        ctx.globalAlpha = sp;
        ctx.shadowColor = 'rgba(0,0,0,.5)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 8;
        ctx.fillStyle = 'rgba(255,255,255,.07)';
        roundRectPath(ctx, barX, barY, barW, barH, barH / 2);
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = sp;
        ctx.strokeStyle = 'rgba(255,255,255,.88)';
        ctx.lineWidth = 2.6;
        roundRectPath(ctx, barX, barY, barW, barH, barH / 2);
        ctx.stroke();
        drawIcon(ctx, 'search', barX + 40, barY + barH / 2, 25, '#FFFFFF', { lineWidth: 2.2 });
        const handleFull = `@${scene.handle}`;
        const typed = handleFull.slice(0, Math.max(0, Math.ceil(handleFull.length * clamp((local2 - 0.52) / 0.55))));
        drawText(ctx, typed, barX + 70, barY + barH / 2 + 1, { size: 26, family: SANS, weight: 500, color: '#FFFFFF' });
        if (typed.length < handleFull.length && Math.floor(t * 3) % 2 === 0) {
            ctx.font = `500 26px ${SANS}`;
            const tw = ctx.measureText(typed).width;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(barX + 72 + tw, barY + 18, 2.5, 26);
        }
        const badge = 42;
        ctx.fillStyle = meta.accent;
        roundRectPath(ctx, barX + barW - 10 - badge, barY + (barH - badge) / 2, badge, badge, 13);
        ctx.fill();
        drawText(ctx, (scene.brandWord[0] || 'M').toUpperCase(), barX + barW - 10 - badge / 2, barY + barH / 2 + 1, {
            size: 22,
            family: ITALIC,
            weight: 700,
            align: 'center'
        });
        ctx.restore();
    }

    const cp = easeOutCubic(clamp((local2 - 0.5) / 0.4));
    if (cp > 0.01) {
        ctx.save();
        ctx.font = `600 12px ${BOLD}`;
        const gap = 8;
        const chipH = 30;
        const rowGap = 7;
        const perRow = 6;
        const items = PLATFORMS.map((p) => {
            const tw = ctx.measureText(p.label).width;
            return { ...p, w: Math.ceil(42 + tw) };
        });
        const rows = [];
        for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow));
        const rowHeights = rows.map((row) => row.reduce((a, b) => a + b.w, 0) + gap * Math.max(0, row.length - 1));
        const maxRowW = Math.max(...rowHeights, 0);
        const startY = 400 + (1 - cp) * 12;
        for (let ri = 0; ri < rows.length; ri++) {
            const row = rows[ri];
            const rowP = easeOutCubic(clamp((local2 - 0.5 - ri * 0.07) / 0.4));
            if (rowP <= 0.01) continue;
            const rowW = row.reduce((a, b) => a + b.w, 0) + gap * Math.max(0, row.length - 1);
            let x = cx - rowW / 2;
            const chipY = startY + ri * (chipH + rowGap);
            for (const it of row) {
                ctx.save();
                ctx.globalAlpha = rowP;
                drawPill(ctx, x, chipY - chipH / 2, it.w, chipH, {
                    fill: 'rgba(255,255,255,.09)',
                    stroke: 'rgba(255,255,255,.16)',
                    radius: 15
                });
                drawIcon(ctx, it.icon, x + 18, chipY, 15, it.color || '#FFFFFF');
                drawText(ctx, it.label, x + 31, chipY + 0.5, { size: 12, family: BOLD, weight: 600, color: 'rgba(255,255,255,.9)' });
                ctx.restore();
                x += it.w + gap;
            }
        }
        ctx.restore();
    }

    const cta = easeOutCubic(clamp((local2 - 0.7) / 0.4));
    if (cta > 0) {
        drawText(ctx, 'Follow untuk video lainnya', cx, 478, {
            size: 21,
            family: SANS,
            weight: 500,
            color: 'rgba(255,255,255,.82)',
            align: 'center',
            alpha: cta
        });
        drawText(ctx, `mograph • ${meta.botName}   •   ig / tiktok / spotify / yt / wa / x`, cx, 516, {
            size: 13,
            family: MONO,
            color: 'rgba(255,255,255,.4)',
            align: 'center',
            alpha: cta
        });
    }
}

function prepareSegments({ syncedLyrics, plainLyrics, lyricsText = '', title, offsetSec = 0, clipStart = 0, duration, probed }) {
    const timedLyrics = Boolean(syncedLyrics) || /\[\d{1,2}:\d{2}/.test(lyricsText);
    if (timedLyrics && (clipStart > 0.001 || duration < probed - 0.001)) {
        const full = bv.buildSegments({ syncedLyrics, plainLyrics, lyricsText, durationSec: probed, title, offsetSec });
        const clipped = bv.clipSegments(full, clipStart, clipStart + duration);
        if (clipped.length) return clipped;
        return [{ start: 0, end: duration, text: bv.songTitleOnly(title) || '♪', intro: true }];
    }
    return bv.buildSegments({ syncedLyrics, plainLyrics, lyricsText, durationSec: duration, title, offsetSec });
}

function planScenes({ segments, duration, title, artist = '', botName = 'Mograph', accent = null }) {
    const handle = String(botName || 'mograph').toLowerCase().replace(/[^a-z0-9._]/g, '') || 'mograph';
    const brandWord = String(botName || 'Mograph').trim() || 'Mograph';
    const displayTitle = clipText(bv.songTitleOnly(title, artist) || title || 'mograph', 28);

    const firstReal = segments.find((s) => !s.intro)?.start ?? segments[0]?.start ?? Math.min(4, duration * 0.24);
    const realLines = segments.filter((s) => !s.intro);
    const lastLyricStart = realLines.reduce((mx, s) => Math.max(mx, s.start), 0);
    let introEnd;
    let outroLen;
    if (duration < 9) {
        introEnd = Math.max(1.1, duration * 0.27);
        outroLen = Math.max(1.6, duration * 0.32);
    } else {
        introEnd = clamp(firstReal - 0.02, 0.9, 4.0);
        outroLen = clamp(duration * 0.13, 2.8, 4.4);
        introEnd = Math.min(introEnd, duration * 0.24);
    }
    if (firstReal > 0.25 && introEnd > firstReal - 0.02) {
        introEnd = Math.max(0.25, Math.min(introEnd, firstReal - 0.02));
    }
    let outroStart = Math.max(introEnd + 1.2, duration - outroLen);
    if (outroStart > duration - 1.5) outroStart = Math.max(introEnd + 0.8, duration - 1.5);
    if (lastLyricStart > outroStart + 0.05 && lastLyricStart <= duration - 1.4) {
        outroStart = Math.min(duration - 0.8, Math.max(outroStart, lastLyricStart + 1.2));
    }
    if (outroStart <= introEnd + 0.6) outroStart = introEnd + 0.6;

    const introItems = [`@${handle}`, displayTitle, 'present', 'NOW!!!'];
    const gap = Math.max(0.2, (introEnd - 0.55) / 4);
    const intro = {
        type: 'intro',
        start: 0,
        end: introEnd,
        items: introItems.map((text, i) => ({ text, at: 0.2 + i * gap }))
    };

    const rawMid = bv.clipSegments(segments.filter((s) => !s.intro), introEnd, outroStart).map((s) => ({
        start: s.start + introEnd,
        end: s.end + introEnd,
        text: clipText(s.text, 120),
        intro: s.intro
    }));
    let mid = rawMid.filter((s) => s.end - s.start > 0.08 && s.text);
    if (!mid.length) {
        mid = [{ start: introEnd, end: outroStart, text: displayTitle || '♪' }];
    }

    const target = clamp(duration / 8, 3.9, 5.4);
    const groups = [];
    let cur = [];
    for (const seg of mid) {
        if (cur.length && seg.end - cur[0].start > target + 1.4) {
            groups.push(cur);
            cur = [];
        }
        cur.push(seg);
        if (cur.length >= 4 || cur[cur.length - 1].end - cur[0].start >= target) {
            groups.push(cur);
            cur = [];
        }
    }
    if (cur.length) {
        if (groups.length && cur.length === 1 && cur[0].end - cur[0].start < 2.4) groups[groups.length - 1].push(...cur);
        else groups.push(cur);
    }

    const pool = ['tiktok', 'ig', 'x', 'spotify', 'wa', 'yt', 'telegram', 'discord', 'apple', 'soundcloud', 'comments', 'chat', 'threads'];
    const rotate = hashOf(`${title}|${artist}|${Math.round(duration)}`) % pool.length;
    const scenes = [];
    for (let i = 0; i < groups.length; i++) {
        const lines = groups[i];
        let type = i === 0 ? 'stack' : pool[(rotate + i - 1) % pool.length];
        if (type === 'comments' && lines.length < 2) type = 'x';
        const start = i === 0 ? introEnd : lines[0].start;
        const end = i + 1 < groups.length ? groups[i + 1][0].start : outroStart;
        if (end - start < 0.4) continue;
        scenes.push({ type, start, end, lines });
    }
    if (!scenes.length) {
        scenes.push({
            type: 'stack',
            start: introEnd,
            end: outroStart,
            lines: [{ start: introEnd, end: outroStart, text: displayTitle || '♪' }]
        });
    }

    const glitchLen = Math.min(1.8, Math.max(0.9, (duration - outroStart) * 0.46));
    const outro = {
        type: 'outro',
        start: outroStart,
        end: duration,
        glitchEnd: outroStart + glitchLen,
        brandWord,
        handle
    };

    return { intro, scenes, outro, meta: { handle, brandWord, displayTitle, displayArtist: artist || '' } };
}

const LYRIC_PLATFORM_OPTS = {
    ig: { maxWidth: 540, maxLines: 2, preferredLines: 2, maxSize: 46, minSize: 24 },
    yt: { maxWidth: 610, maxLines: 2, preferredLines: 2, maxSize: 44, minSize: 24 },
    spotify: { maxWidth: 590, maxLines: 2, preferredLines: 2, maxSize: 34, minSize: 20 },
    tiktok: { maxWidth: 478, maxLines: 3, preferredLines: 2, maxSize: 46, minSize: 22 },
    x: { maxWidth: 620, maxLines: 3, preferredLines: 2, maxSize: 38, minSize: 21 },
    discord: { maxWidth: 344, maxLines: 3, preferredLines: 2, maxSize: 30, minSize: 18 },
    apple: { maxWidth: 600, maxLines: 3, preferredLines: 2, maxSize: 42, minSize: 22 },
    soundcloud: { maxWidth: 600, maxLines: 2, preferredLines: 2, maxSize: 38, minSize: 22 },
    threads: { maxWidth: 580, maxLines: 3, preferredLines: 2, maxSize: 34, minSize: 21 }
};

function prepareScenes(plan, measure, meta) {
    for (const scene of plan.scenes) {
        if (scene.type === 'stack') {
            scene.lyrics = scene.lines.map((l) => buildTimedLyric(measure, clipText(l.text, 120), l.start, l.end, {
                maxWidth: WIDTH - 124,
                maxLines: 3,
                preferredLines: 2,
                maxSize: 86,
                minSize: 30
            }));
        } else if (scene.type === 'chat' || scene.type === 'wa' || scene.type === 'telegram') {
            const liquid = scene.type === 'wa' || scene.type === 'telegram';
            const telegram = scene.type === 'telegram';
            const bubbles = [];
            for (const line of scene.lines) {
                const parts = splitBubbles(tidyLyric(line.text), liquid ? 6 : 5);
                const step = Math.min(liquid ? 0.46 : 0.5, Math.max(0.22, (line.end - line.start) * 0.42));
                parts.forEach((text, k) => {
                    bubbles.push({
                        text,
                        start: Math.min(scene.end - 0.08, line.start + k * step),
                        end: line.end
                    });
                });
            }
            bubbles.sort((a, b) => a.start - b.start);
            const baseHour = telegram ? 20 : 19;
            const baseMinute = baseHour * 60 + 12 + (hashOf(`${meta.displayTitle}|${scene.type}|${scene.start}`) % 28);
            bubbles.forEach((b, i) => {
                b.side = liquid ? (i % 2 === 0 ? 'right' : 'left') : (Math.floor(i / 2) % 2 === 0 ? 'left' : 'right');
                const fontPx = scene.type === 'wa' ? 29 : telegram ? 28 : 30;
                const lineH = scene.type === 'wa' ? 37 : telegram ? 36 : 39;
                const maxW = scene.type === 'chat' ? 410 : 430;
                b.fontPx = fontPx;
                b.lineH = lineH;
                measure.save();
                measure.font = `500 ${fontPx}px ${SANS}`;
                b.lines = wrapText(measure, b.text, maxW);
                const wMax = b.lines.reduce((m, l) => Math.max(m, measure.measureText(l).width), 10);
                measure.restore();
                if (liquid) {
                    b.w = Math.ceil(wMax + 40);
                    b.h = Math.ceil(15 + b.lines.length * lineH + 22);
                    const m = baseMinute + i;
                    b.time = `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
                } else {
                    b.kind = b.side === 'left' ? 'light' : 'dark';
                    b.w = Math.ceil(wMax + 46);
                    b.h = Math.ceil(15 + b.lines.length * lineH + 15);
                }
            });
            scene.bubbles = bubbles;
        } else if (scene.type === 'comments') {
            const head = scene.lines[0];
            scene.headLayout = buildTimedLyric(measure, clipText(tidyLyric(head.text), 110), head.start, head.end, {
                maxWidth: 620,
                maxLines: 2,
                preferredLines: 2,
                maxSize: 40,
                minSize: 22
            });
            const rest = scene.lines.length > 1 ? scene.lines.slice(1) : [head];
            const seed = hashOf(head.text || 'x');
            scene.totalComments = 18 + (seed % 47);
            scene.comments = rest.map((l, i) => {
                const text = clipText(tidyLyric(l.text), 150);
                const fontPx = 25;
                const lineH = 33;
                measure.save();
                measure.font = `400 ${fontPx}px ${SANS}`;
                const lines = wrapBalanced(measure, text, 470, 2).slice(0, 2);
                measure.restore();
                const likes = 6 + ((seed + i * 37) % 180);
                return {
                    text,
                    start: l.start,
                    end: l.end,
                    name: COMMENT_NAMES[(seed + i * 3) % COMMENT_NAMES.length],
                    hue: (seed + i * 71) % 360,
                    lines,
                    fontPx,
                    lineH,
                    time: ['1j', '2j', '3j', '4j', '5j'][i % 5],
                    likes,
                    rowH: 66 + (lines.length - 1) * lineH
                };
            });
        } else if (LYRIC_PLATFORM_OPTS[scene.type]) {
            const opts = LYRIC_PLATFORM_OPTS[scene.type];
            scene.seed = hashOf(`${meta.displayTitle}|${scene.type}|${scene.start}`);
            scene.lyrics = scene.lines.map((l) => buildTimedLyric(measure, clipText(l.text, 110), l.start, l.end, opts));
            const seed = scene.seed;
            if (scene.type === 'ig') {
                scene.likes = 1200 + (seed % 48000);
                const cap = `${meta.displayArtist ? `${meta.displayArtist} — ` : ''}${meta.displayTitle || meta.brandWord}`;
                measure.save();
                measure.font = `400 17px ${SANS}`;
                let capText = cap;
                while (capText.length > 1 && measure.measureText(capText).width > WIDTH - 96 - 150) capText = capText.slice(0, -1);
                measure.restore();
                scene.captionText = capText.trim();
            } else if (scene.type === 'yt') {
                scene.views = 38000 + (seed % 1200000);
                scene.likes = 900 + (seed % 42000);
                scene.subs = 18000 + (seed % 240000);
                scene.age = ['2 jam lalu', '5 jam lalu', '1 hari lalu', '3 hari lalu'][seed % 4];
            } else if (scene.type === 'tiktok') {
                scene.likes = 12000 + (seed % 90000);
                scene.comments = 180 + (seed % 4200);
                scene.saves = 900 + (seed % 18000);
                scene.shares = 300 + (seed % 6000);
            } else if (scene.type === 'x') {
                scene.replies = 48 + (seed % 380);
                scene.reposts = 210 + (seed % 3400);
                scene.likes = 1600 + (seed % 14000);
                scene.views = 12000 + (seed % 180000);
            } else if (scene.type === 'soundcloud') {
                scene.plays = 12000 + (seed % 160000);
                scene.likes = 800 + (seed % 9000);
                scene.reposts = 90 + (seed % 1500);
                scene.comments = 30 + (seed % 400);
            } else if (scene.type === 'threads') {
                scene.replies = 120 + (seed % 900);
                scene.reposts = 300 + (seed % 3500);
                scene.likes = 900 + (seed % 12000);
            } else if (scene.type === 'discord') {
                scene.members = 120 + (seed % 2400);
                scene.online = 30 + (seed % 280);
            }
        }
    }
}

function drawScene(ctx, t, scene, meta) {
    switch (scene.type) {
        case 'intro': drawIntro(ctx, t, scene, meta); break;
        case 'stack': drawStack(ctx, t, scene, meta); break;
        case 'chat': drawChat(ctx, t, scene, meta); break;
        case 'wa': drawWa(ctx, t, scene, meta); break;
        case 'ig': drawIg(ctx, t, scene, meta); break;
        case 'yt': drawYt(ctx, t, scene, meta); break;
        case 'spotify': drawSpotify(ctx, t, scene, meta); break;
        case 'comments': drawComments(ctx, t, scene, meta); break;
        case 'tiktok': drawTiktok(ctx, t, scene, meta); break;
        case 'x': drawX(ctx, t, scene, meta); break;
        case 'telegram': drawTelegram(ctx, t, scene, meta); break;
        case 'discord': drawDiscord(ctx, t, scene, meta); break;
        case 'apple': drawApple(ctx, t, scene, meta); break;
        case 'soundcloud': drawSoundcloud(ctx, t, scene, meta); break;
        case 'threads': drawThreads(ctx, t, scene, meta); break;
        case 'outro': drawOutro(ctx, t, scene, meta); break;
        default: drawArtBackdrop(ctx, meta, t, {}); break;
    }
}

function pickScene(plan, t) {
    const { intro, scenes, outro } = plan;
    if (t < intro.end) return intro;
    if (t >= outro.start) return outro;
    for (const s of scenes) if (t >= s.start && t < s.end) return s;
    return scenes[scenes.length - 1] || intro;
}

const UI_SCENES = new Set(['chat', 'wa', 'ig', 'yt', 'spotify', 'comments', 'tiktok', 'x', 'telegram', 'discord', 'apple', 'soundcloud', 'threads']);

function transitionStyleFor(type) {
    return TRANSITION_BY_SCENE[type] || 'fade';
}

function transitionDurationFor(style, scene) {
    const base = TRANSITION_DURATIONS[style] || 0.54;
    const len = Math.max(0.2, Number(scene?.end || 0) - Number(scene?.start || 0));
    return Math.min(base, Math.max(0.22, len * 0.44));
}

function drawTransitionLayer(ctx, img, opts = {}) {
    if (!img) return;
    const { alpha = 1, scale = 1, tx = 0, ty = 0, filter = null } = opts;
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    ctx.translate(WIDTH / 2 + tx, HEIGHT / 2 + ty);
    ctx.scale(scale, scale);
    ctx.translate(-WIDTH / 2, -HEIGHT / 2);
    if (filter && 'filter' in ctx) ctx.filter = filter;
    ctx.drawImage(img, 0, 0, WIDTH, HEIGHT);
    ctx.restore();
}

function drawTransitionFrame(ctx, oldCanvas, newCanvas, p, style, meta, scene) {
    if (!oldCanvas || !newCanvas) {
        drawTransitionLayer(ctx, newCanvas || oldCanvas, { alpha: 1 });
        return;
    }
    const W = WIDTH;
    const H = HEIGHT;
    const prog = clamp(p);
    const e = easeInOutCubic(prog);
    const inn = easeOutCubic(prog);
    const mood = SCENE_MOODS[scene?.type] || meta.accent || DEFAULT_ACCENT;
    const from = meta.transitionFrom || 'intro';
    const to = scene?.type || 'scene';

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    if ('filter' in ctx) ctx.filter = 'none';

    const revealNew = (buildPath) => {
        ctx.save();
        ctx.beginPath();
        buildPath();
        ctx.clip();
        ctx.drawImage(newCanvas, 0, 0, W, H);
        ctx.restore();
    };

    switch (style) {
        case 'zoom': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 - 0.18 * e, scale: 1 + 0.18 * e });
            drawTransitionLayer(ctx, newCanvas, { alpha: inn, scale: 1.16 - 0.16 * inn });
            const fl = Math.pow(Math.sin(Math.PI * prog), 2) * 0.22;
            if (fl > 0.005) {
                ctx.fillStyle = `rgba(255,255,255,${fl.toFixed(3)})`;
                ctx.fillRect(0, 0, W, H);
            }
            break;
        }
        case 'flash': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 });
            drawTransitionLayer(ctx, newCanvas, { alpha: inn, scale: 1.07 - 0.07 * inn });
            const fl = Math.pow(Math.sin(Math.PI * prog), 2);
            const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.72);
            g.addColorStop(0, `rgba(255,255,255,${(0.58 * fl).toFixed(3)})`);
            g.addColorStop(0.42, rgba(mood, 0.3 * fl));
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, W, H);
            break;
        }
        case 'slash': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 });
            const edge = -W * 0.38 + e * W * 1.76;
            const skew = H * 0.3;
            revealNew(() => {
                ctx.moveTo(-W, 0);
                ctx.lineTo(edge + skew, 0);
                ctx.lineTo(edge - skew, H);
                ctx.lineTo(-W, H);
                ctx.closePath();
            });
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            ctx.strokeStyle = rgba(mood, 0.55 * (1 - 0.45 * prog));
            ctx.lineWidth = 22 * (1 - 0.45 * prog) + 4;
            ctx.beginPath();
            ctx.moveTo(edge + skew, 0);
            ctx.lineTo(edge - skew, H);
            ctx.stroke();
            ctx.strokeStyle = `rgba(255,255,255,${(0.72 * (1 - prog)).toFixed(3)})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(edge + skew, 0);
            ctx.lineTo(edge - skew, H);
            ctx.stroke();
            ctx.restore();
            break;
        }
        case 'orbit': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 });
            const r = easeInOutCubic(prog) * 520;
            if (r > 0.5) {
                revealNew(() => {
                    ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2);
                });
                ctx.save();
                ctx.strokeStyle = rgba(mood, 0.8 * (1 - 0.55 * prog));
                ctx.lineWidth = 7 * (1 - 0.6 * prog) + 2;
                ctx.shadowColor = rgba(mood, 0.8);
                ctx.shadowBlur = 18 * (1 - prog);
                ctx.beginPath();
                ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            break;
        }
        case 'slide-up': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 - 0.28 * e, ty: -H * 0.14 * e });
            drawTransitionLayer(ctx, newCanvas, { alpha: 1, ty: H * (1 - inn) });
            const gy = H * (1 - inn) - 30;
            if (inn < 0.99) {
                const g = ctx.createLinearGradient(0, gy, 0, gy + 60);
                g.addColorStop(0, rgba(mood, 0.25));
                g.addColorStop(1, rgba(mood, 0));
                ctx.fillStyle = g;
                ctx.fillRect(0, gy, W, 60);
            }
            break;
        }
        case 'cinema': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 });
            const band = H * e;
            if (band > 0.5) {
                revealNew(() => {
                    ctx.rect(0, (H - band) / 2, W, band);
                });
                ctx.save();
                ctx.fillStyle = rgba(mood, 0.72 * (1 - 0.4 * prog));
                ctx.fillRect(0, (H - band) / 2 - 1.5, W, 3);
                ctx.fillRect(0, (H + band) / 2 - 1.5, W, 3);
                ctx.restore();
            }
            break;
        }
        case 'plane': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 });
            const d = e * (W + H + 70);
            if (d > 0.5) {
                revealNew(() => {
                    ctx.moveTo(W, 0);
                    ctx.lineTo(W - d, 0);
                    ctx.lineTo(W, d);
                    ctx.closePath();
                });
                ctx.save();
                ctx.strokeStyle = rgba(mood, 0.78 * (1 - 0.45 * prog));
                ctx.lineWidth = 9 * (1 - 0.55 * prog) + 2;
                ctx.beginPath();
                ctx.moveTo(W - d, 0);
                ctx.lineTo(W, d);
                ctx.stroke();
                ctx.strokeStyle = `rgba(255,255,255,${(0.6 * (1 - prog)).toFixed(3)})`;
                ctx.lineWidth = 2.5;
                ctx.stroke();
                const ga = Math.sin(Math.PI * prog);
                if (ga > 0.05) {
                    ctx.globalAlpha = ga;
                    drawIcon(ctx, 'telegram', W - d / 2, d / 2, 40, '#FFFFFF');
                }
                ctx.restore();
            }
            break;
        }
        case 'pixel': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 });
            const cols = 10;
            const rows = 7;
            const cw = W / cols;
            const ch = H / rows;
            const rnd = brat.mulberry32(hashOf(`pixel|${from}|${to}`));
            const blocks = [];
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) blocks.push({ c, r, k: rnd() });
            }
            revealNew(() => {
                for (const b of blocks) {
                    if (prog * 1.28 > b.k) ctx.rect(b.c * cw, b.r * ch, cw + 0.8, ch + 0.8);
                }
            });
            const ga = (1 - prog) * 0.18;
            if (ga > 0.01) {
                ctx.save();
                ctx.strokeStyle = rgba(mood, ga);
                ctx.lineWidth = 1;
                for (let c = 1; c < cols; c++) {
                    ctx.beginPath();
                    ctx.moveTo(c * cw, 0);
                    ctx.lineTo(c * cw, H);
                    ctx.stroke();
                }
                for (let r = 1; r < rows; r++) {
                    ctx.beginPath();
                    ctx.moveTo(0, r * ch);
                    ctx.lineTo(W, r * ch);
                    ctx.stroke();
                }
                ctx.restore();
            }
            break;
        }
        case 'wave': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 });
            const top = H + 120 - e * (H + 240);
            const wavePath = (offset, amp, phase) => {
                const baseY = top + offset;
                ctx.moveTo(0, H);
                for (let x = 0; x <= W; x += 16) {
                    const y = baseY + Math.sin(x * 0.021 + phase) * amp;
                    ctx.lineTo(x, y);
                }
                ctx.lineTo(W, H);
                ctx.closePath();
            };
            revealNew(() => wavePath(0, 18, prog * Math.PI * 5));
            ctx.save();
            ctx.strokeStyle = rgba(mood, 0.75 * (1 - 0.35 * prog));
            ctx.lineWidth = 4;
            ctx.shadowColor = rgba(mood, 0.7);
            ctx.shadowBlur = 14;
            ctx.beginPath();
            wavePath(0, 18, prog * Math.PI * 5);
            ctx.stroke();
            ctx.strokeStyle = `rgba(255,255,255,${(0.38 * (1 - prog)).toFixed(3)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            wavePath(-16, 12, prog * Math.PI * 5 + 1.2);
            ctx.stroke();
            ctx.restore();
            break;
        }
        case 'focus': {
            const ob = (2.4 * e);
            const nb = (3 * (1 - inn));
            drawTransitionLayer(ctx, oldCanvas, {
                alpha: 1 - 0.24 * e,
                scale: 1 + 0.045 * e,
                filter: ob > 0.08 ? `blur(${ob.toFixed(1)}px)` : null
            });
            drawTransitionLayer(ctx, newCanvas, {
                alpha: inn,
                scale: 1.08 - 0.08 * inn,
                filter: nb > 0.08 ? `blur(${nb.toFixed(1)}px)` : null
            });
            const lx = -W * 0.4 + e * W * 1.8;
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            const g = ctx.createLinearGradient(lx - 130, 0, lx + 130, H);
            g.addColorStop(0, 'rgba(255,255,255,0)');
            g.addColorStop(0.5, rgba(mood, 0.26 * (1 - 0.5 * prog)));
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(lx, 0);
            ctx.lineTo(lx + 130, 0);
            ctx.lineTo(lx - 50, H);
            ctx.lineTo(lx - 180, H);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
            break;
        }
        case 'panel': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 });
            const y = H * (1 - inn);
            if (inn < 0.999) {
                revealNew(() => {
                    ctx.rect(0, y, W, H - y + 1);
                });
            } else {
                drawTransitionLayer(ctx, newCanvas, { alpha: 1 });
            }
            ctx.fillStyle = rgba(mood, 0.72 * (1 - 0.3 * prog));
            ctx.fillRect(0, y - 1.5, W, 3);
            break;
        }
        case 'pop': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 - 0.45 * e });
            const sc = 0.84 + 0.16 * springOut(clamp(prog * 1.25));
            drawTransitionLayer(ctx, newCanvas, { alpha: Math.min(1, prog * 2.2), scale: sc });
            const ringP = (prog * 2) % 1;
            if (prog < 0.75) {
                ctx.save();
                ctx.strokeStyle = rgba(mood, 0.45 * (1 - ringP));
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(W / 2, H / 2, 80 + 190 * easeOutCubic(ringP), 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            break;
        }
        case 'strip': {
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 - 0.3 * e, tx: -W * 0.08 * e });
            const bands = 6;
            const bh = H / bands;
            revealNew(() => {
                for (let i = 0; i < bands; i++) {
                    const k = clamp((prog * 1.35 - (i / bands) * 0.3) / 0.7);
                    const vw = W * easeOutCubic(k);
                    if (vw > 0.5) ctx.rect(W - vw, i * bh, vw, bh + 0.8);
                }
            });
            const sx = -90 + e * (W + 180);
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            const g = ctx.createLinearGradient(sx - 70, 0, sx + 70, 0);
            g.addColorStop(0, 'rgba(255,255,255,0)');
            g.addColorStop(0.5, rgba(mood, 0.28 * (1 - 0.4 * prog)));
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(sx - 70, 0, 140, H);
            ctx.restore();
            break;
        }
        case 'glitch':
        default: {
            if (style === 'fade') {
                drawTransitionLayer(ctx, oldCanvas, { alpha: 1 - prog });
                drawTransitionLayer(ctx, newCanvas, { alpha: prog });
                break;
            }
            drawTransitionLayer(ctx, oldCanvas, { alpha: 1 });
            const slices = 14;
            const sh = H / slices;
            const phase = Math.floor(prog * 16);
            const rnd = brat.mulberry32(hashOf(`glitch|${from}|${to}|${phase}`));
            for (let i = 0; i < slices; i++) {
                const order = rnd();
                const dx = (rnd() * 2 - 1) * (1 - prog) * 48;
                const appear = clamp((prog * 1.5 - order * 0.45) / 0.55);
                if (appear <= 0.01) continue;
                ctx.save();
                ctx.beginPath();
                ctx.rect(0, i * sh, W, sh + 1);
                ctx.clip();
                ctx.globalAlpha = appear;
                ctx.drawImage(newCanvas, dx, 0, W, H);
                ctx.restore();
            }
            const fx = brat.mulberry32(hashOf(`glitch-fx|${from}|${to}|${phase}`));
            const cuts = 8;
            for (let i = 0; i < cuts; i++) {
                const y = fx() * H;
                const h = 2 + fx() * 9;
                ctx.fillStyle = i % 2 === 0 ? rgba(mood, 0.24 * (1 - prog * 0.35)) : `rgba(255,255,255,${(0.16 * (1 - prog * 0.4)).toFixed(3)})`;
                ctx.fillRect(0, y, W, h);
            }
            break;
        }
    }
    ctx.restore();
}

function drawFrame(ctx, t, plan, meta) {
    const scene = pickScene(plan, t);
    const prevScene = meta.lastRenderScene;
    const sceneChanged = Boolean(prevScene) && prevScene !== scene;
    if (sceneChanged && meta.fadeCanvas && meta.fadeCtx) {
        const fctx = meta.fadeCtx;
        fctx.save();
        fctx.setTransform(1, 0, 0, 1, 0, 0);
        fctx.globalAlpha = 1;
        fctx.filter = 'none';
        fctx.clearRect(0, 0, WIDTH, HEIGHT);
        fctx.drawImage(ctx.canvas, 0, 0, WIDTH, HEIGHT);
        fctx.restore();
        meta.fadeActive = true;
        meta.transitionFrom = prevScene.type;
        meta.transitionKind = transitionStyleFor(scene.type);
        meta.transitionStart = t;
        meta.transitionDur = transitionDurationFor(meta.transitionKind, scene);
    }
    if (meta.lastRenderScene !== scene) meta.lastRenderScene = scene;

    const sctx = meta.sceneCtx;
    const sc = meta.sceneCanvas;
    if (sctx && sc) {
        sctx.save();
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.globalAlpha = 1;
        sctx.filter = 'none';
        sctx.globalCompositeOperation = 'source-over';
        sctx.shadowBlur = 0;
        sctx.shadowOffsetX = 0;
        sctx.shadowOffsetY = 0;
        sctx.clearRect(0, 0, WIDTH, HEIGHT);
        drawScene(sctx, t, scene, meta);
        drawAppBadge(sctx, t, scene, meta);
        sctx.restore();
    } else {
        drawScene(ctx, t, scene, meta);
        drawAppBadge(ctx, t, scene, meta);
    }

    const ui = UI_SCENES.has(scene.type);
    const isIntro = scene.type === 'intro';
    const enabledTransitions = Boolean(meta.fadeActive) && Boolean(meta.fadeCanvas);
    const transStart = Number(meta.transitionStart || 0);
    const transDur = Math.max(0.01, Number(meta.transitionDur || 0.32));
    const entering = !isIntro && enabledTransitions && (t - transStart) < transDur;
    const transP = entering ? clamp((t - transStart) / transDur) : 1;
    const introRaw = isIntro ? clamp((t + 0.12) / 0.42) : 1;
    const introE = easeOutCubic(introRaw);
    const zoom = isIntro ? 1 + 0.03 * (1 - introE) : 1;
    const camScale = 1.006 + 0.006 * Math.sin(t * 0.21);
    const dx = Math.sin(t * 0.31) * (ui ? 1.2 : 2.6);
    const dy = Math.cos(t * 0.23) * (ui ? 0.9 : 1.9);
    const rot = ui ? 0 : Math.sin(t * 0.17) * 0.0035;
    const blur = isIntro ? 2.5 * (1 - introE) : 0;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.filter = 'none';
    ctx.fillStyle = '#050507';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.restore();

    if (sc) {
        if (entering) {
            drawTransitionFrame(ctx, meta.fadeCanvas, sc, transP, meta.transitionKind || transitionStyleFor(scene.type), meta, scene);
        } else {
            ctx.save();
            ctx.globalAlpha = isIntro ? easeOutCubic(clamp(t / 0.38)) : 1;
            ctx.translate(WIDTH / 2 + dx, HEIGHT / 2 + dy);
            ctx.rotate(rot);
            ctx.scale(zoom * camScale, zoom * camScale);
            ctx.translate(-WIDTH / 2, -HEIGHT / 2);
            if (blur > 0.12 && 'filter' in ctx) ctx.filter = `blur(${blur.toFixed(1)}px)`;
            ctx.drawImage(sc, 0, 0, WIDTH, HEIGHT);
            ctx.restore();
        }
    }

    if (meta.fadeActive && !entering) meta.fadeActive = false;

    const lightScene = scene.type === 'chat' || scene.type === 'threads';
    if (!entering && scene.type !== 'intro' && scene.type !== 'outro') {
        drawSceneAtmosphere(ctx, t, scene, meta, lightScene);
    }

    const noises = meta.noise || [];
    if (noises.length) {
        const n = noises[Math.floor(t * 12) % noises.length];
        if (n) {
            ctx.save();
            ctx.globalAlpha = lightScene ? 0.18 : 0.5;
            ctx.drawImage(n, 0, 0, WIDTH, HEIGHT);
            ctx.restore();
        }
    }
    drawVignette(ctx, lightScene ? 0.12 : 0.42);
}

async function renderFrames({ tempDir, plan, meta, duration, fps, audioPath, audioStartSec, thumbTime, outPath }) {
    const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
    const thumbW = 320;
    const thumbH = Math.round((thumbW * HEIGHT) / WIDTH);
    const thumbCanvas = A.makeCanvas(thumbW, thumbH);
    let thumbnail = null;
    const totalFrames = Math.max(1, Math.round(duration * fps));
    const thumbFrame = Math.max(0, Math.min(totalFrames - 1, Math.round((Number(thumbTime) || 0) * fps)));
    const ffmpeg = spawn('ffmpeg', [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${WIDTH}x${HEIGHT}`, '-r', String(fps), '-i', '-',
        '-ss', String(Math.max(0, Number(audioStartSec) || 0)),
        '-i', audioPath,
        '-map', '0:v:0', '-map', '1:a:0',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
        '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2', '-af', 'aresample=async=1:first_pts=0',
        '-t', duration.toFixed(3), '-movflags', '+faststart',
        outPath
    ], { cwd: tempDir, stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    ffmpeg.stderr.on('data', (d) => { stderr += d; if (stderr.length > 12000) stderr = stderr.slice(-6000); });
    ffmpeg.stdin.on('error', () => {});
    const done = new Promise((resolve, reject) => {
        const timer = setTimeout(() => { try { ffmpeg.kill('SIGKILL'); } catch { /* abaikan */ } reject(new Error('ffmpeg timeout')); }, 360000);
        ffmpeg.on('error', (e) => { clearTimeout(timer); reject(e); });
        ffmpeg.on('close', (code) => {
            clearTimeout(timer);
            if (code === 0) resolve();
            else reject(new Error(stderr.trim().split('\n').slice(-4).join(' | ') || `ffmpeg keluar ${code}`));
        });
    });
    done.catch(() => {});
    try {
        for (let f = 0; f < totalFrames && ffmpeg.exitCode === null; f++) {
            const t = f / fps;
            drawFrame(ctx, t, plan, meta);
            if (f === thumbFrame) {
                try {
                    thumbCanvas.ctx.drawImage(canvas, 0, 0, thumbW, thumbH);
                    thumbnail = thumbCanvas.canvas.toBuffer('image/jpeg', 76);
                } catch { thumbnail = null; }
            }
            if (!ffmpeg.stdin.write(Buffer.from(canvas.data()))) {
                await Promise.race([new Promise((r) => ffmpeg.stdin.once('drain', r)), done]);
            }
            if ((f & 15) === 0) await new Promise((r) => setImmediate(r));
        }
        ffmpeg.stdin.end();
        await done;
        return { thumbnail };
    } finally {
        try { ffmpeg.kill(); } catch { /* abaikan */ }
    }
}

async function makeMographVideoInline({
    audioBuffer, audioExt = 'mp3', lyricsText = '', syncedLyrics = '', plainLyrics = '',
    title = '', artist = '', accent = null, offsetSec = 0, startSec = 0, endSec = null, botName = null
} = {}) {
    if (!audioBuffer?.length) throw new Error('Audio kosong.');
    const maxBytes = Number(config.bratVideo?.maxAudioBytes) || 25 * 1024 * 1024;
    const maxDuration = Math.max(30, Number(config.bratVideo?.maxDurationSec) || 600);
    if (audioBuffer.length > maxBytes) throw new Error(`Ukuran audio terlalu besar (maks ${Math.round(maxBytes / 1024 / 1024)} MB).`);
    if (accent && !brat.parseColor(accent)) throw new Error(`Warna aksen tidak valid: ${accent}`);
    registerMographFonts();
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mograph-'));
    try {
        const ext = String(audioExt || 'mp3').replace(/[^a-z0-9]/gi, '') || 'mp3';
        const audioPath = path.join(tempDir, `audio.${ext}`);
        fs.writeFileSync(audioPath, audioBuffer);
        const probed = await bv.probeDuration(audioPath);
        const clipStart = Math.max(0, Number(startSec) || 0);
        if (clipStart > probed - 0.1) throw new Error(`Waktu mulai melebihi durasi lagu (${bv.formatClock(probed)}).`);
        let clipEnd = endSec === null || endSec === undefined || endSec === '' ? probed : Math.max(0, Number(endSec));
        if (!Number.isFinite(clipEnd) || clipEnd <= clipStart) throw new Error('Waktu selesai harus lebih besar dari waktu mulai.');
        clipEnd = Math.min(clipEnd, probed);
        const duration = Math.min(clipEnd - clipStart, maxDuration);
        if (duration < 0.5) throw new Error('Durasi potongan terlalu pendek (minimal 0,5 detik).');

        const segments = prepareSegments({ syncedLyrics, plainLyrics, lyricsText, title, offsetSec, clipStart, duration, probed });
        if (!segments.length) throw new Error('Lirik kosong atau tidak valid.');

        const parsedAccent = brat.parseColor(accent) || null;
        const mographAccent = parsedAccent || DEFAULT_ACCENT;
        const botNameFinal = String(botName || config.botName || 'Mograph').trim() || 'Mograph';
        const displayTitle = bv.songTitleOnly(title, artist) || bv.songTitleOnly(title) || 'Untitled';
        const displayArtist = bv.artistFromTitle(title, artist) || artist || '';
        const plan = planScenes({
            segments,
            duration,
            title,
            artist: displayArtist || artist,
            botName: botNameFinal,
            accent: parsedAccent
        });
        const measure = A.makeCanvas(WIDTH, HEIGHT).ctx;
        const fps = Math.max(12, Math.min(30, Number(config.bratVideo?.fps) || FPS));
        const meta = {
            accent: mographAccent,
            customAccent: Boolean(parsedAccent),
            handle: plan.meta.handle,
            brandWord: plan.meta.brandWord,
            displayTitle,
            displayArtist,
            contactName: displayArtist || `@${plan.meta.handle}`,
            botName: botNameFinal,
            clipOffset: clipStart,
            clipEnd: clipStart + duration,
            durationSec: duration,
            artImg: null,
            artBlur: null,
            sceneCanvas: null,
            sceneCtx: null,
            fadeCanvas: null,
            fadeCtx: null,
            lastRenderScene: null,
            fadeActive: false,
            transitionFrom: null,
            transitionKind: null,
            transitionStart: 0,
            transitionDur: 0.32,
            noise: [],
            particles: makeParticles(34),
            energy: null,
            seed: hashOf(`${displayTitle}|${displayArtist}|${botNameFinal}`)
        };
        prepareScenes(plan, measure, meta);

        const L = A.loadCanvas();
        meta.artImg = await loadArtImage(L);
        meta.artBlur = meta.artImg ? await makeBlurredArt(L, meta.artImg) : null;
        const sceneCv = A.makeCanvas(WIDTH, HEIGHT);
        meta.sceneCanvas = sceneCv.canvas;
        meta.sceneCtx = sceneCv.ctx;
        const fadeCv = A.makeCanvas(WIDTH, HEIGHT);
        meta.fadeCanvas = fadeCv.canvas;
        meta.fadeCtx = fadeCv.ctx;
        meta.noise = [
            await L.loadImage(makeNoisePng(101)),
            await L.loadImage(makeNoisePng(202))
        ];
        meta.energy = await analyzeEnergy(audioPath, clipStart, duration, fps);

        const firstLyricScene = plan.scenes.find((s) => ['ig', 'chat', 'wa'].includes(s.type)) || plan.scenes[0];
        let thumbTime = duration * 0.35;
        if (firstLyricScene?.lines?.[0]) {
            const l = firstLyricScene.lines[0];
            thumbTime = l.start + Math.min(1.4, Math.max(0.45, (l.end - l.start) * 0.6));
        } else if (firstLyricScene) {
            thumbTime = firstLyricScene.start + 0.7;
        }
        thumbTime = clamp(thumbTime, 0.05, Math.max(0.06, duration - 0.05));

        const outPath = path.join(tempDir, 'mograph.mp4');
        const { thumbnail } = await renderFrames({
            tempDir, plan, meta, duration, fps, audioPath, audioStartSec: clipStart, thumbTime, outPath
        });
        const buffer = fs.readFileSync(outPath);
        if (!buffer.length) throw new Error('Hasil video kosong.');
        const sceneSummary = [
            { type: 'intro', start: 0, end: plan.intro.end },
            ...plan.scenes.map((s) => ({ type: s.type, start: s.start, end: s.end })),
            { type: 'outro', start: plan.outro.start, end: duration }
        ];
        return {
            buffer,
            durationSec: duration,
            probedSec: probed,
            trimmed: probed > duration + 0.05,
            clipStart,
            clipEnd: clipStart + duration,
            clipped: clipStart > 0.001 || duration < probed - 0.05,
            segments: segments.map(({ start, end, text }) => ({ start, end, text })),
            scenes: sceneSummary,
            title: displayTitle,
            artist: displayArtist,
            accent: mographAccent,
            fps,
            width: WIDTH,
            height: HEIGHT,
            size: WIDTH,
            handle: plan.meta.handle,
            hasArt: Boolean(meta.artImg),
            thumbnail
        };
    } finally {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* abaikan */ }
    }
}

async function makeMographVideo(args = {}) {
    return require('./mediaRenderWorker').runMediaRender('mograph', args);
}

module.exports = {
    WIDTH, HEIGHT, FPS, DEFAULT_ACCENT, CHAT_BLUE, SPOTIFY_GREEN,
    registerMographFonts, prepareSegments, planScenes, prepareScenes, drawScene, drawFrame, splitBubbles,
    makeMographVideo, makeMographVideoInline
};





