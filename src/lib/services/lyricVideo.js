const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const config = require('../../config');
const A = require('../core/aurora');
const brat = require('./brat');
const bv = require('./bratVideo');

const WIDTH = 720;
const HEIGHT = 720;
const FPS = 30;
const MAX_REVEAL_SEC = 6;
const DEFAULT_ACCENT = '#B3203A';

const SANS = '"Kinetic Sans", "Arial", "Helvetica Neue", "Noto Color Emoji", "DejaVu Sans", sans-serif';
const NARROW = '"Kinetic Narrow", "Kinetic Sans", "Arial Narrow", "Noto Color Emoji", sans-serif';
const GOTHIC = '"Kinetic Gothic", "Kinetic Sans", "Arial", "Noto Color Emoji", sans-serif';
const SERIF = '"Kinetic Serif", "FreeSerif", Georgia, "Noto Color Emoji", serif';
const MONO = '"Kinetic Mono", "DejaVu Sans Mono", "Noto Color Emoji", monospace';
const SCRIPT = '"Kinetic Script", "Kinetic Serif", cursive';

const FONT_STYLES = [
    { stack: SANS, weight: 700, factor: 1.00 },
    { stack: NARROW, weight: 700, factor: 0.96 },
    { stack: GOTHIC, weight: 700, factor: 1.02 },
    { stack: SERIF, weight: 700, factor: 0.98 },
    { stack: MONO, weight: 700, factor: 0.84 },
    { stack: SCRIPT, weight: 400, factor: 1.02 }
];

const STOPWORDS = new Set([
    'i', 'a', 'an', 'the', 'to', 'of', 'in', 'on', 'at', 'for', 'and', 'or', 'but', 'so', 'is', 'are', 'was', 'were',
    'be', 'it', 'if', 'me', 'my', 'you', 'your', 'we', 'us', 'he', 'she', 'they', 'that', 'this', 'than', 'then',
    'ya', 'que', 'un', 'una', 'de', 'la', 'el', 'en', 'no', 'oh', 'yang', 'ke', 'di', 'dan', 'aku', 'ku', 'tak'
]);

const THEMES = {
    light: {
        bg: '#F3F0E9', spot: 'rgba(255,255,255,1)', mid: 'rgba(255,255,255,0)',
        edge: 'rgba(22,22,28,.13)', ink: '#141416', muted: '#6D6B72', accent: DEFAULT_ACCENT,
        accent2: '#E0455F', coverBorder: '#FFFFFF', dark: false
    },
    dark: {
        bg: '#0A0A0D', spot: 'rgba(255,255,255,.10)', mid: 'rgba(255,255,255,0)',
        edge: 'rgba(0,0,0,.46)', ink: '#F6F3EC', muted: '#A6A3AB', accent: '#E54864',
        accent2: '#FB7185', coverBorder: '#F7F4EE', dark: true
    }
};

const FONT_FILES = {
    'Kinetic Sans': ['/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
    'Kinetic Narrow': ['/usr/share/fonts/opentype/urw-base35/NimbusSansNarrow-Bold.otf', '/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf'],
    'Kinetic Gothic': ['/usr/share/fonts/opentype/urw-base35/URWGothic-Demi.otf', '/usr/share/fonts/opentype/urw-base35/URWGothic-Book.otf'],
    'Kinetic Serif': ['/usr/share/fonts/opentype/urw-base35/C059-Bold.otf', '/usr/share/fonts/opentype/urw-base35/P052-Bold.otf'],
    'Kinetic Mono': ['/usr/share/fonts/opentype/urw-base35/NimbusMonoPS-Bold.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'],
    'Kinetic Script': ['/usr/share/fonts/opentype/urw-base35/Z003-MediumItalic.otf', '/usr/share/fonts/opentype/urw-base35/C059-Italic.otf'],
    'Noto Color Emoji': ['/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf']
};

let fontsReady = false;
function registerKineticFonts() {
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
const easeOutBack = (x) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);

function splitWords(input) {
    const text = brat.normalizeText(input);
    if (!text) return [];
    if (brat.isSymbolOnly(text)) {
        const compact = text.replace(/\s+/g, '');
        try {
            return Array.from(new Intl.Segmenter('id', { granularity: 'grapheme' }).segment(compact), (s) => s.segment).filter(Boolean);
        } catch {
            return Array.from(compact);
        }
    }
    return text.split(/\s+/).filter(Boolean);
}

function styleForWord(word, index, total, seed, longestIdx) {
    const h = brat.hashSeed(`${seed}:${index}:${word}`);
    const lower = word.toLowerCase();
    const stop = STOPWORDS.has(lower);
    const sizeJitter = (((h >> 3) % 11) - 5) * 0.012;
    const factor = (stop ? 0.72 : (index === longestIdx ? 1.18 : 1.0)) + sizeJitter;
    let font = FONT_STYLES[0];
    if (h % 11 === 0) font = FONT_STYLES[5];
    else if (h % 7 === 0) font = FONT_STYLES[4];
    else if (h % 5 === 0) font = FONT_STYLES[3];
    else if (h % 3 === 0) font = FONT_STYLES[2];
    else if (h % 2 === 0) font = FONT_STYLES[1];
    if (stop && (font === FONT_STYLES[5] || font === FONT_STYLES[3])) font = FONT_STYLES[1];
    const hit = h % 100;
    let tone = 0;
    if (hit < 32) tone = 1;
    else if (hit < 45) tone = 2;
    if (stop && tone !== 0 && h % 2 === 0) tone = 0;
    return { font, factor, tone };
}

function buildKineticLayout(ctx, input, seed = '') {
    registerKineticFonts();
    const words = splitWords(input);
    if (!words.length) return null;
    const longestIdx = words.reduce((best, w, i) => (w.length > words[best].length ? i : best), 0);
    const styles = words.map((w, i) => styleForWord(w, i, words.length, seed, longestIdx));
    if (!styles.some((st) => st.tone !== 0)) styles[brat.hashSeed(seed) % words.length].tone = 1;

    const maxW = WIDTH * 0.80;
    const maxH = HEIGHT * 0.68;
    let chosen = null;
    for (let base = 200; base >= 24; base -= 2) {
        const gap = Math.max(8, base * 0.16);
        const lineGap = Math.max(4, base * 0.06);
        const lines = [];
        let cur = [];
        let curW = 0;
        let bad = false;
        for (let i = 0; i < words.length; i++) {
            const st = styles[i];
            const size = Math.max(18, Math.round(base * st.factor));
            const font = `${st.font.weight} ${size}px ${st.font.stack}`;
            ctx.font = font;
            const width = ctx.measureText(words[i]).width;
            if (width > maxW) { bad = true; break; }
            if (cur.length && curW + gap + width > maxW) {
                lines.push({ items: cur, width: curW });
                cur = [];
                curW = 0;
            }
            if (cur.length) curW += gap;
            cur.push({ text: words[i], size, font, width, style: st });
            curW += width;
        }
        if (bad) continue;
        if (cur.length) lines.push({ items: cur, width: curW });
        if (!lines.length) continue;
        const totalH = lines.reduce((sum, line) => sum + Math.max(...line.items.map((it) => it.size)) * 0.98, 0) + lineGap * (lines.length - 1);
        if (totalH <= maxH) {
            chosen = { base, lines, lineGap, totalH, gap };
            break;
        }
    }
    if (!chosen) {
        const base = 24;
        const gap = 8;
        const lineGap = 4;
        const items = words.map((text, i) => ({ text, size: 24, font: `700 24px ${styles[i].font.stack}`, width: 0, style: styles[i] }));
        chosen = { base, lines: [{ items, width: 0 }], lineGap, totalH: 24, gap };
    }

    const variant = brat.hashSeed(seed) % 3;
    const positioned = [];
    let top = HEIGHT * 0.5 - chosen.totalH / 2 + (variant === 1 ? -8 : variant === 2 ? 8 : 0);
    for (const line of chosen.lines) {
        const lineH = Math.max(...line.items.map((it) => it.size)) * 0.98;
        let x = variant === 1
            ? WIDTH * 0.09
            : variant === 2
                ? WIDTH * 0.91 - line.width
                : (WIDTH - line.width) / 2;
        for (const item of line.items) {
            const h = brat.hashSeed(`${seed}:${item.text}:${positioned.length}`);
            const rot = ((h % 11) - 5) * 0.85;
            const dx = (((h >> 4) % 25) - 12) * 3.4;
            const dy = (((h >> 9) % 21) - 10) * 3.2;
            positioned.push({
                text: item.text,
                x: x + item.width / 2,
                y: top + lineH / 2,
                size: item.size,
                font: item.font,
                width: item.width,
                rot,
                tone: item.style.tone,
                dx,
                dy,
                rotIn: (h % 2 ? 1 : -1) * (11 + (h % 6)),
                phase: (h % 628) / 100
            });
            x += item.width + chosen.gap;
        }
        top += lineH + chosen.lineGap;
    }
    return { text: brat.normalizeText(input), words: positioned, fontSize: chosen.base, lineCount: chosen.lines.length, variant };
}

function themeSet(accent = null) {
    const custom = accent ? brat.parseColor(accent) : null;
    return {
        light: { ...THEMES.light, accent: custom || THEMES.light.accent },
        dark: { ...THEMES.dark, accent: custom || THEMES.dark.accent }
    };
}

function makeBackground(theme) {
    const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const g = ctx.createRadialGradient(WIDTH * 0.5, HEIGHT * 0.48, WIDTH * 0.22, WIDTH * 0.5, HEIGHT * 0.5, WIDTH * 0.80);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.68, 'rgba(0,0,0,0)');
    g.addColorStop(1, theme.dark ? 'rgba(0,0,0,.46)' : 'rgba(22,22,28,.11)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const rnd = brat.mulberry32(theme.bg === THEMES.dark.bg ? 67890 : 12345);
    const grains = Math.round(WIDTH * HEIGHT * 0.0014);
    for (let i = 0; i < grains; i++) {
        const x = rnd() * WIDTH;
        const y = rnd() * HEIGHT;
        const light = rnd() > 0.5;
        ctx.fillStyle = theme.bg === THEMES.dark.bg
            ? (light ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.10)')
            : (light ? 'rgba(255,255,255,.10)' : 'rgba(20,20,25,.035)');
        ctx.fillRect(x, y, 1.6, 1.6);
    }
    return A.toPng(canvas);
}

function drawBackground(ctx, bgImg, themeName, t, theme) {
    ctx.drawImage(bgImg, 0, 0, WIDTH, HEIGHT);
    const cx = WIDTH * 0.5 + Math.sin(t * 0.65) * 70;
    const cy = HEIGHT * 0.42 + Math.cos(t * 0.8) * 42;
    const g = ctx.createRadialGradient(cx, cy, WIDTH * 0.03, cx, cy, WIDTH * 0.72);
    if (themeName === 'light') {
        g.addColorStop(0, 'rgba(255,255,255,.96)');
        g.addColorStop(0.48, 'rgba(255,255,255,.16)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
        g.addColorStop(0, 'rgba(255,255,255,.12)');
        g.addColorStop(0.52, 'rgba(255,255,255,.025)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const ax = WIDTH * 0.78 + Math.cos(t * 0.5) * 80;
    const ay = HEIGHT * 0.72 + Math.sin(t * 0.6) * 50;
    const g2 = ctx.createRadialGradient(ax, ay, 0, ax, ay, WIDTH * 0.52);
    g2.addColorStop(0, theme.dark ? 'rgba(229,72,100,.10)' : 'rgba(224,69,95,.06)');
    g2.addColorStop(1, 'rgba(224,69,95,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (let i = 0; i < 6; i++) {
        const px = ((i * 137 + t * (10 + i * 2)) % (WIDTH + 40)) - 20;
        const py = HEIGHT * 0.16 + ((i * 193) % Math.round(HEIGHT * 0.68)) + Math.sin(t * (0.5 + i * 0.13) + i) * 14;
        const pr = 2 + (i % 3);
        ctx.fillStyle = theme.dark ? 'rgba(255,255,255,.10)' : 'rgba(20,20,22,.07)';
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawZigzag(ctx, y, amplitude, step, color, offset = 0) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    for (let x = -step; x <= WIDTH + step; x += step) {
        const shift = ((x + offset) / step) | 0;
        const yy = y + (Math.abs(shift) % 2 ? -amplitude : amplitude);
        if (x === -step) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
    ctx.restore();
}

function drawVinyl(ctx, cx, cy, r, rot, theme) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = '#0A0A0D';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.10)';
    ctx.lineWidth = 1;
    for (let rr = r * 0.38; rr < r; rr += r * 0.12) {
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.stroke();
    }
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.34);
    g.addColorStop(0, theme.accent);
    g.addColorStop(1, '#141018');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, r * 0.055), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function drawSparkle(ctx, x, y, r, fill) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = fill;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.28;
        const a = i * Math.PI / 4 - Math.PI / 2;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function drawMarquee(ctx, text, y, fontSize, color, offsetX) {
    const t = String(text || '').trim();
    if (!t) return;
    ctx.save();
    ctx.font = `700 ${fontSize}px ${SANS}`;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const unit = `${t}   ✦   `;
    const unitW = Math.max(20, ctx.measureText(unit).width);
    let start = (offsetX % unitW);
    if (start > 0) start -= unitW;
    for (let x = start; x < WIDTH + unitW; x += unitW) ctx.fillText(unit, x, y);
    ctx.restore();
}

function drawAlbumScene(ctx, t, seg, coverImg, title, artist, accent) {
    const T = THEMES.light;
    const local = Math.max(0, t - seg.start);
    const outAlpha = (seg.end - t) < 0.10 ? Math.max(0, (seg.end - t) / 0.10) : 1;
    ctx.save();
    ctx.globalAlpha = outAlpha;

    const titleLine = String(title || '').toLowerCase();
    drawMarquee(ctx, titleLine, 78, 54, 'rgba(20,20,22,.08)', local * 44 + titleLine.length * 19);
    drawMarquee(ctx, titleLine, HEIGHT - 66, 54, 'rgba(20,20,22,.08)', -local * 44);
    drawZigzag(ctx, 48, 15, 28, 'rgba(20,20,22,.16)', local * 22);
    drawZigzag(ctx, HEIGHT - 40, 15, 28, 'rgba(20,20,22,.16)', -local * 22);

    const rnd = brat.mulberry32(brat.hashSeed(`${title}|${artist}`));
    for (let i = 0; i < 10; i++) {
        const x = 60 + rnd() * (WIDTH - 120);
        const y = 100 + rnd() * (HEIGHT - 200);
        if (Math.abs(x - WIDTH / 2) < 190 && Math.abs(y - HEIGHT * 0.44) < 190) continue;
        const r = 5 + rnd() * 9;
        const tw = 0.35 + 0.35 * Math.sin(local * (1.2 + rnd() * 1.5) + i);
        drawSparkle(ctx, x, y, r, i % 3 === 0 ? accent : (i % 5 === 0 ? T.accent2 : `rgba(20,20,22,${Math.max(0.08, tw).toFixed(2)})`));
    }

    const size = Math.min(330, WIDTH * 0.47);
    drawVinyl(ctx, WIDTH / 2 + size * 0.33, HEIGHT * 0.44 + Math.sin(local * 1.4) * 5, size * 0.42, local * 1.6, T);
    const appear = clamp(local / 0.45);
    const sc = 0.92 + 0.08 * easeOutCubic(appear);
    const tilt = (-2.2 + Math.sin(local * 1.4) * 0.7) * Math.PI / 180;
    const bob = Math.sin(local * 1.8) * 4;
    ctx.save();
    ctx.translate(WIDTH / 2, HEIGHT * 0.44 + bob);
    ctx.rotate(tilt);
    ctx.scale(sc, sc);
    ctx.shadowColor = 'rgba(10,10,15,.30)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 16;
    ctx.fillStyle = T.coverBorder;
    A.rounded(ctx, -size / 2 - 10, -size / 2 - 10, size + 20, size + 20, 12);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.save();
    A.rounded(ctx, -size / 2, -size / 2, size, size, 5);
    ctx.clip();
    if (coverImg) {
        ctx.drawImage(coverImg, -size / 2, -size / 2, size, size);
    } else {
        ctx.fillStyle = '#171824';
        ctx.fillRect(-size / 2, -size / 2, size, size);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(size * 0.15)}px ${SANS}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((title || '♪').slice(0, 16), 0, 0);
    }
    ctx.restore();
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = `700 18px ${SANS}`;
    ctx.fillText(String(title || '').toUpperCase().slice(0, 38), WIDTH / 2, HEIGHT * 0.79);
    ctx.fillStyle = T.muted;
    ctx.font = `600 12px ${SANS}`;
    ctx.fillText(String(artist || '').toUpperCase().slice(0, 42), WIDTH / 2, HEIGHT * 0.79 + 28);
    ctx.restore();
    ctx.restore();
}

function drawKineticLine(ctx, layout, t, wordTimes, theme, accent, outAlpha, glitch = 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < layout.words.length; i++) {
        const word = layout.words[i];
        const at = wordTimes[i];
        if (t < at) continue;
        const age = t - at;
        const p = clamp(age / 0.36);
        const ease = easeOutBack(p);
        const nextAt = i + 1 < wordTimes.length ? wordTimes[i + 1] : Infinity;
        const activeSpan = Math.max(0.18, Math.min(0.55, nextAt - at));
        const burst = clamp(1 - age / activeSpan);
        const activeScale = 1 + 0.12 * easeOutCubic(burst);
        const idle = Math.sin(t * 2.1 + (word.phase || 0));
        const scale = (0.32 + 0.68 * ease) * activeScale * (1 + idle * 0.018);
        const alpha = (0.25 + 0.75 * p) * outAlpha;
        const dx = (1 - p) * word.dx + Math.sin(t * 1.4 + (word.phase || 0)) * 6;
        const dy = (1 - p) * word.dy + Math.cos(t * 1.7 + (word.phase || 0)) * 6;
        const rot = (word.rot + (1 - p) * word.rotIn + Math.sin(t * 1.6 + (word.phase || 0)) * 1.5) * Math.PI / 180;
        const color = word.tone === 1 ? accent : (word.tone === 2 ? theme.accent2 : theme.ink);
        ctx.save();
        ctx.translate(word.x + dx, word.y + dy);
        ctx.rotate(rot);
        ctx.scale(scale, scale);
        ctx.font = word.font;
        if (glitch > 0) {
            ctx.globalAlpha = clamp(alpha * 0.42 * glitch);
            ctx.fillStyle = '#00E5FF';
            ctx.fillText(word.text, -9 * glitch, 0);
            ctx.fillStyle = accent;
            ctx.fillText(word.text, 9 * glitch, 0);
        }
        ctx.globalAlpha = clamp(alpha);
        ctx.fillStyle = color;
        if (theme.dark && word.tone === 1) {
            ctx.shadowColor = accent;
            ctx.shadowBlur = 20;
        }
        ctx.fillText(word.text, 0, 0);
        ctx.restore();
    }
    ctx.restore();
}

function computeWordTimes(words, seg) {
    const duration = Math.max(0.1, seg.end - seg.start);
    const revealSpan = Math.min(Math.max(0.12, duration - 0.04), MAX_REVEAL_SEC);
    const weights = words.map((w) => brat.syllableWeight(w.text));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    return words.map((_, i) => {
        const at = seg.start + revealSpan * (acc / total);
        acc += weights[i];
        return at;
    });
}

async function fetchCover(song) {
    const urls = [];
    if (song?.thumbnail) urls.push(song.thumbnail);
    if (song?.videoId) {
        urls.push(`https://i.ytimg.com/vi/${song.videoId}/maxresdefault.jpg`);
        urls.push(`https://i.ytimg.com/vi/${song.videoId}/hqdefault.jpg`);
    }
    const unique = [...new Set(urls.filter(Boolean))];
    for (const url of unique) {
        try {
            const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
            if (!res.ok) continue;
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length > 1000) return buf;
        } catch { /* coba berikutnya */ }
    }
    return null;
}

function prepareSegments({ syncedLyrics, plainLyrics, lyricsText, title, offsetSec, clipStart, duration, probed }) {
    const timedLyrics = Boolean(syncedLyrics) || /\[\d{1,2}:\d{2}/.test(lyricsText);
    if (timedLyrics && (clipStart > 0.001 || duration < probed - 0.001)) {
        const full = bv.buildSegments({ syncedLyrics, plainLyrics, lyricsText, durationSec: probed, title, offsetSec });
        const clipped = bv.clipSegments(full, clipStart, clipStart + duration);
        if (clipped.length) return clipped;
        return [{ start: 0, end: duration, text: bv.songTitleOnly(title) || '♪', intro: true }];
    }
    return bv.buildSegments({ syncedLyrics, plainLyrics, lyricsText, durationSec: duration, title, offsetSec });
}

async function makeLyricVideoInline({
    audioBuffer, audioExt = 'mp3', lyricsText = '', syncedLyrics = '', plainLyrics = '',
    title = '', artist = '', coverBuffer = null, accent = null,
    offsetSec = 0, startSec = 0, endSec = null
} = {}) {
    if (!audioBuffer?.length) throw new Error('Audio kosong.');
    const maxBytes = Number(config.bratVideo?.maxAudioBytes) || 25 * 1024 * 1024;
    const maxDuration = Math.max(30, Number(config.bratVideo?.maxDurationSec) || 600);
    if (audioBuffer.length > maxBytes) throw new Error(`Ukuran audio terlalu besar (maks ${Math.round(maxBytes / 1024 / 1024)} MB).`);
    if (accent && !brat.parseColor(accent)) throw new Error(`Warna aksen tidak valid: ${accent}`);
    registerKineticFonts();
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lyricvideo-'));
    try {
        const ext = String(audioExt || 'mp3').replace(/[^a-z0-9]/gi, '') || 'mp3';
        const audioPath = path.join(tempDir, `audio.${ext}`);
        fs.writeFileSync(audioPath, audioBuffer);
        const probed = await bv.probeDuration(audioPath);
        let clipStart = Math.max(0, Number(startSec) || 0);
        if (clipStart > probed - 0.1) throw new Error(`Waktu mulai melebihi durasi lagu (${bv.formatClock(probed)}).`);
        let clipEnd = endSec === null || endSec === undefined || endSec === '' ? probed : Math.max(0, Number(endSec));
        if (!Number.isFinite(clipEnd) || clipEnd <= clipStart) throw new Error('Waktu selesai harus lebih besar dari waktu mulai.');
        clipEnd = Math.min(clipEnd, probed);
        const duration = Math.min(clipEnd - clipStart, maxDuration);
        if (duration < 0.2) throw new Error('Durasi potongan terlalu pendek (minimal 0,2 detik).');
        const segments = prepareSegments({ syncedLyrics, plainLyrics, lyricsText, title, offsetSec, clipStart, duration, probed });
        if (!segments.length) throw new Error('Lirik kosong atau tidak valid.');

        const themes = themeSet(accent);
        const bgPng = { light: makeBackground(themes.light), dark: makeBackground(themes.dark) };
        const measuring = A.makeCanvas(WIDTH, HEIGHT).ctx;
        const displayTitle = bv.songTitleOnly(title, artist) || bv.songTitleOnly(title) || 'lagu';
        const displayArtist = bv.artistFromTitle(title, artist) || artist || '';
        let coverImg = null;
        const hasIntro = segments.some((s) => s.intro);
        if (hasIntro) {
            let cb = coverBuffer;
            if (!cb) {
                try {
                    const res = await brat.renderBrat(displayTitle, { size: 600, bg: '#141622', ink: '#FFFFFF', blur: 0.3 });
                    cb = res.buffer;
                } catch { cb = null; }
            }
            if (cb) {
                try { coverImg = await A.loadCanvas().loadImage(cb); } catch { coverImg = null; }
            }
        }

        let lyricCount = 0;
        const files = [];
        const layoutCache = new Map();
        for (const seg of segments) {
            const themeName = seg.intro ? 'light' : (Math.floor(lyricCount / 2) % 2 === 0 ? 'light' : 'dark');
            if (!seg.intro) lyricCount++;
            const file = { ...seg, themeName };
            if (!seg.intro) {
                const key = `${themeName}|${seg.text}`;
                let layout = layoutCache.get(key);
                if (!layout) {
                    layout = buildKineticLayout(measuring, seg.text, `${file.start.toFixed(2)}|${seg.text}`);
                    layoutCache.set(key, layout);
                }
                file.layout = layout;
                file.wordTimes = computeWordTimes(layout.words, seg);
            }
            files.push(file);
        }

        const L = A.loadCanvas();
        const bgImg = {
            light: await L.loadImage(bgPng.light),
            dark: await L.loadImage(bgPng.dark)
        };
        const outPath = path.join(tempDir, 'lyricvideo.mp4');
        const fps = Math.max(12, Math.min(30, Number(config.bratVideo?.fps) || FPS));
        const firstLyric = files.find((f) => !f.intro);
        const thumbTime = files[0]?.intro
            ? Math.min(Math.max(0.05, duration - 0.05), 0.6)
            : Math.min(Math.max(0.05, duration - 0.05), (firstLyric?.start || 0) + 0.8);
        const { thumbnail } = await renderFrames({ tempDir, files, themes, bgImg, coverImg, displayTitle, displayArtist, accent: brat.parseColor(accent) || null, duration, fps, audioPath, audioStartSec: clipStart, thumbTime, outPath });
        const buffer = fs.readFileSync(outPath);
        if (!buffer.length) throw new Error('Hasil video kosong.');
        return {
            buffer, durationSec: duration, probedSec: probed, trimmed: probed > duration + 0.05,
            clipStart, clipEnd: clipStart + duration, clipped: clipStart > 0.001 || duration < probed - 0.05,
            segments: files.map(({ start, end, text }) => ({ start, end, text })),
            title: displayTitle, artist: displayArtist,
            accent: brat.parseColor(accent) || themes.light.accent,
            fps, size: WIDTH, coverUsed: Boolean(coverImg), thumbnail
        };
    } finally {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* abaikan */ }
    }
}

async function renderFrames({ tempDir, files, themes, bgImg, coverImg, displayTitle, displayArtist, accent, duration, fps, audioPath, audioStartSec, thumbTime = 0, outPath }) {
    const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
    const thumbCanvas = A.makeCanvas(320, 320);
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
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-tune', 'stillimage',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
        '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2', '-af', 'aresample=async=1:first_pts=0',
        '-t', duration.toFixed(3), '-movflags', '+faststart',
        outPath
    ], { cwd: tempDir, stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    ffmpeg.stderr.on('data', (d) => { stderr += d; if (stderr.length > 12000) stderr = stderr.slice(-6000); });
    ffmpeg.stdin.on('error', () => {});
    const done = new Promise((resolve, reject) => {
        const timer = setTimeout(() => { try { ffmpeg.kill('SIGKILL'); } catch {} reject(new Error('ffmpeg timeout')); }, 360000);
        ffmpeg.on('error', (e) => { clearTimeout(timer); reject(e); });
        ffmpeg.on('close', (code) => {
            clearTimeout(timer);
            if (code === 0) resolve();
            else reject(new Error(stderr.trim().split('\n').slice(-4).join(' | ') || `ffmpeg keluar ${code}`));
        });
    });
    done.catch(() => {});
    try {
        let curIdx = 0;
        for (let f = 0; f < totalFrames && ffmpeg.exitCode === null; f++) {
            const t = f / fps;
            while (curIdx + 1 < files.length && files[curIdx + 1].start <= t) curIdx++;
            const seg = files[curIdx];
            const T = themes[seg.themeName] || themes.light;
            const accentColor = accent || T.accent;
            ctx.globalAlpha = 1;
            drawBackground(ctx, bgImg[seg.themeName] || bgImg.light, seg.themeName, t, T);
            const outAlpha = (curIdx + 1 < files.length && (files[curIdx + 1].start - t) < 0.08)
                ? Math.max(0, (files[curIdx + 1].start - t) / 0.08)
                : 1;
            if (seg.intro) {
                drawAlbumScene(ctx, t, seg, coverImg, displayTitle, displayArtist, accentColor);
            } else {
                const elapsed = t - seg.start;
                const progress = clamp(elapsed / Math.max(0.1, seg.end - seg.start));
                const dir = (curIdx % 2 === 0) ? 1 : -1;
                const punch = elapsed < 0.35 ? 1 + 0.10 * (1 - easeOutCubic(elapsed / 0.35)) : 1;
                const zoom = (1.06 - 0.06 * easeOutCubic(progress)) * punch;
                const shake = Math.max(0, 1 - elapsed / 0.22);
                const panX = Math.sin(progress * Math.PI) * 10 * dir + Math.sin(t * 95) * 6 * shake;
                const panY = Math.cos(progress * Math.PI) * 6 + Math.cos(t * 118) * 6 * shake;
                const tilt = Math.sin(progress * Math.PI) * 0.9 * dir + Math.sin(t * 70) * 1.1 * shake;
                const glitch = Math.max(0, 1 - elapsed / 0.20);
                ctx.save();
                ctx.translate(WIDTH / 2 + panX, HEIGHT / 2 + panY);
                ctx.rotate(tilt * Math.PI / 180);
                ctx.scale(zoom, zoom);
                ctx.translate(-WIDTH / 2, -HEIGHT / 2);
                drawKineticLine(ctx, seg.layout, t, seg.wordTimes, T, accentColor, outAlpha, glitch);
                ctx.restore();
                const flash = Math.max(0, 1 - elapsed / 0.14);
                if (flash > 0) {
                    ctx.save();
                    ctx.globalAlpha = flash * 0.07;
                    ctx.fillStyle = accentColor;
                    ctx.fillRect(0, 0, WIDTH, HEIGHT);
                    ctx.restore();
                }
            }
            if (f === thumbFrame) {
                try {
                    thumbCanvas.ctx.drawImage(canvas, 0, 0, 320, 320);
                    thumbnail = thumbCanvas.canvas.toBuffer('image/jpeg', 72);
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

async function makeLyricVideo(args = {}) {
    return require('./mediaRenderWorker').runMediaRender('lyricVideo', args);
}

module.exports = {
    WIDTH, HEIGHT, FPS, MAX_REVEAL_SEC, DEFAULT_ACCENT, THEMES,
    registerKineticFonts, splitWords, buildKineticLayout, themeSet, makeBackground, drawBackground, drawZigzag, drawVinyl,
    drawSparkle, drawMarquee, drawAlbumScene, drawKineticLine, computeWordTimes,
    fetchCover, prepareSegments, makeLyricVideo, makeLyricVideoInline
};
