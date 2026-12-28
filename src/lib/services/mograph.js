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
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeInCubic = (x) => Math.pow(clamp(x), 3);
const easeOutBack = (x) => {
    const xc = clamp(x);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(xc - 1, 3) + c1 * Math.pow(xc - 1, 2);
};

function rgba(hex, a) {
    const { r, g, b } = brat.hexToRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
}

function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Array.isArray(r) ? r : [r, r, r, r];
    const [tl, tr, br, bl] = rr.map((v) => Math.max(0, Math.min(v, Math.min(w, h) / 2)));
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

function fitSingleLine(ctx, text, { family, weight = 700, maxWidth, maxSize, minSize = 22 }) {
    const t = String(text || '');
    let size = maxSize;
    for (; size > minSize; size -= 2) {
        ctx.font = `${weight} ${size}px ${family}`;
        if (ctx.measureText(t).width <= maxWidth) break;
    }
    return Math.max(minSize, size);
}

function fitWrapped(ctx, text, { family, weight = 700, maxWidth, maxSize, minSize = 22, maxLines = 2 }) {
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

function makeWordLayout(ctx, size, text, { family = ITALIC, weight = 700 } = {}) {
    ctx.font = `${weight} ${size}px ${family}`;
    const words = [];
    let x = 0;
    for (const w of String(text || '').split(/\s+/).filter(Boolean)) {
        const wd = ctx.measureText(w).width;
        const gap = size * 0.27;
        words.push({ text: w, x, w: wd });
        x += wd + gap;
    }
    const width = words.length ? words[words.length - 1].x + words[words.length - 1].w : 0;
    return { words, width, size };
}

function splitBubbles(text, maxWords = 5) {
    const words = String(text || '').replace(/\s+/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    if (words.length <= maxWords + 1) return [words.join(' ')];
    const chunks = Math.ceil(words.length / maxWords);
    const per = Math.ceil(words.length / chunks);
    const out = [];
    for (let i = 0; i < words.length; i += per) out.push(words.slice(i, i + per).join(' '));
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

    let introEnd;
    let outroLen;
    if (duration < 9) {
        introEnd = Math.max(1.1, duration * 0.27);
        outroLen = Math.max(1.6, duration * 0.32);
    } else {
        const firstStart = segments[0]?.start ?? 4;
        introEnd = clamp(firstStart + 0.15, 2.0, 4.0);
        outroLen = clamp(duration * 0.13, 2.8, 4.4);
        introEnd = Math.min(introEnd, duration * 0.24);
    }
    let outroStart = Math.max(introEnd + 1.2, duration - outroLen);
    if (outroStart > duration - 1.5) outroStart = Math.max(introEnd + 0.8, duration - 1.5);
    if (outroStart <= introEnd + 0.6) outroStart = introEnd + 0.6;

    const introItems = [`@${handle}`, displayTitle, 'present', 'NOW!!!'];
    const gap = Math.max(0.24, (introEnd - 0.55) / 4);
    const intro = {
        type: 'intro',
        start: 0,
        end: introEnd,
        items: introItems.map((text, i) => ({ text, at: 0.2 + i * gap }))
    };

    const rawMid = bv.clipSegments(segments, introEnd, outroStart).map((s) => ({
        start: s.start + introEnd,
        end: s.end + introEnd,
        text: clipText(s.text, 120),
        intro: s.intro
    }));
    let mid = rawMid.filter((s) => s.end - s.start > 0.08 && s.text);
    if (!mid.length) {
        mid = [{ start: introEnd, end: outroStart, text: displayTitle || '♪' }];
    }

    const target = clamp(duration / 7, 4.0, 5.8);
    const groups = [];
    let cur = [];
    for (const seg of mid) {
        if (cur.length && seg.end - cur[0].start > target + 1.6) {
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

    const types = ['stack', 'chat', 'player', 'stack', 'comments', 'chat'];
    const scenes = [];
    let typeIdx = 0;
    for (let i = 0; i < groups.length; i++) {
        const lines = groups[i];
        let type = types[typeIdx % types.length];
        typeIdx++;
        if (lines.length < 2 && type === 'comments') type = 'stack';
        if (scenes.length && scenes[scenes.length - 1].type === type) {
            type = type === 'stack' ? 'chat' : 'stack';
        }
        const start = i === 0 ? introEnd : lines[0].start;
        const end = i + 1 < groups.length ? groups[i + 1][0].start : outroStart;
        if (end - start < 0.4) continue;
        scenes.push({ type, start, end, lines });
    }
    if (!scenes.length) {
        scenes.push({ type: 'stack', start: introEnd, end: outroStart, lines: [{ start: introEnd, end: outroStart, text: displayTitle || '♪' }] });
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

function prepareScenes(plan, measure, meta) {
    const { scenes } = plan;
    for (const scene of scenes) {
        if (scene.type === 'stack') {
            const texts = scene.lines.map((l) => clipText(l.text, 52));
            let size = 94;
            let widths = [];
            let totalH = 0;
            for (; size >= 26; size -= 2) {
                measure.font = `italic 700 ${size}px ${ITALIC}`;
                widths = texts.map((t) => measure.measureText(t).width);
                totalH = texts.length * size * 1.14;
                if (Math.max(...widths) <= WIDTH * 0.88 && totalH <= HEIGHT * 0.72) break;
            }
            size = Math.max(26, size);
            const lineH = size * 1.14;
            scene.layout = {
                size,
                lineH,
                items: scene.lines.map((l, i) => ({
                    ...l,
                    display: texts[i],
                    width: widths[i] || 0,
                    words: makeWordLayout(measure, size, texts[i]),
                    jitter: ((hashOf(texts[i]) % 21) - 10) * 0.9
                }))
            };
        } else if (scene.type === 'chat') {
            const bubbles = [];
            for (const line of scene.lines) {
                const parts = splitBubbles(line.text, 5);
                parts.forEach((text, k) => {
                    bubbles.push({
                        text,
                        start: Math.min(scene.end - 0.12, line.start + k * 0.52),
                        end: line.end
                    });
                });
            }
            bubbles.sort((a, b) => a.start - b.start);
            bubbles.forEach((b, i) => {
                b.side = Math.floor(i / 2) % 2 === 0 ? 'left' : 'right';
                b.kind = b.side === 'left' ? 'light' : 'dark';
                const fontPx = 32;
                measure.font = `500 ${fontPx}px ${SANS}`;
                b.fontPx = fontPx;
                b.lines = wrapText(measure, b.text, 410);
                const maxW = Math.max(...b.lines.map((l) => measure.measureText(l).width), 10);
                b.w = Math.ceil(maxW + 46);
                b.h = Math.ceil(b.lines.length * 40 + 32);
            });
            scene.bubbles = bubbles;
        } else if (scene.type === 'comments') {
            const head = scene.lines[0];
            const fit = fitWrapped(measure, head.text, { family: ITALIC, weight: 700, maxWidth: 620, maxSize: 46, minSize: 26, maxLines: 2 });
            scene.layout = { head, headSize: fit.size, headLines: fit.lines };
            const rest = scene.lines.length > 1 ? scene.lines.slice(1) : [head];
            const seed = hashOf(head.text || 'x');
            scene.comments = rest.map((l, i) => {
                measure.font = `400 28px ${SANS}`;
                const lines = wrapText(measure, l.text, 500).slice(0, 2);
                const name = COMMENT_NAMES[(seed + i * 3) % COMMENT_NAMES.length];
                return {
                    text: l.text,
                    start: l.start,
                    end: l.end,
                    name,
                    hue: (seed + i * 71) % 360,
                    lines,
                    rowH: 38 + lines.length * 36 + 20
                };
            });
        } else if (scene.type === 'player') {
            const seed = hashOf(scene.lines[0]?.text || 'p');
            scene.tracks = scene.lines.map((l, i) => {
                const text = clipText(l.text, 64);
                const fontPx = fitSingleLine(measure, text, { family: ITALIC, weight: 700, maxWidth: 620, maxSize: 42, minSize: 22 });
                measure.font = `italic 700 ${fontPx}px ${ITALIC}`;
                const width = measure.measureText(text).width;
                return { ...l, text, fontPx, width };
            });
            scene.hueShift = seed % 40;
        }
    }
    void meta;
}

function makeGrainImage() {
    const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
    ctx.fillStyle = '#08080A';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const g = ctx.createRadialGradient(WIDTH * 0.5, HEIGHT * 0.46, 60, WIDTH * 0.5, HEIGHT * 0.5, WIDTH * 0.95);
    g.addColorStop(0, 'rgba(255,255,255,.035)');
    g.addColorStop(0.6, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,.22)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const rnd = brat.mulberry32(98765);
    for (let i = 0; i < 5200; i++) {
        const x = rnd() * WIDTH;
        const y = rnd() * HEIGHT;
        ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.18)';
        ctx.fillRect(x, y, 1.4, 1.4);
    }
    return A.toPng(canvas);
}

function makeLightImage() {
    const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
    const g = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    g.addColorStop(0, '#FBFBFD');
    g.addColorStop(0.55, '#F2F2F6');
    g.addColorStop(1, '#EDEDF2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    return A.toPng(canvas);
}

function drawDarkBase(ctx, bgImg, t, accent, glow = 0.14) {
    if (bgImg) ctx.drawImage(bgImg, 0, 0, WIDTH, HEIGHT);
    else { ctx.fillStyle = '#08080A'; ctx.fillRect(0, 0, WIDTH, HEIGHT); }
    const cx = WIDTH * 0.5 + Math.sin(t * 0.55) * 120;
    const cy = HEIGHT * 0.48 + Math.cos(t * 0.7) * 70;
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, WIDTH * 0.78);
    g.addColorStop(0, rgba(accent, glow));
    g.addColorStop(0.55, rgba(accent, glow * 0.35));
    g.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function drawGlowWord(ctx, text, x, y, { size, family = ITALIC, weight = 700, color = '#FFFFFF', glowColor = '#FFFFFF', glow = 24, alpha = 1, blur = 0, letter = 0 }) {
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    if (blur > 0.05 && 'filter' in ctx) ctx.filter = `blur(${blur.toFixed(1)}px)`;
    if (glow > 0) {
        ctx.shadowColor = glowColor;
        ctx.shadowBlur = glow;
        ctx.fillText(text, x, y);
        ctx.fillText(text, x, y);
    }
    ctx.shadowBlur = 0;
    ctx.fillText(text, x, y);
    ctx.restore();
    void letter;
}

function drawIntro(ctx, t, scene) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const items = scene.items;
    let idx = -1;
    for (let i = 0; i < items.length; i++) if (t >= items[i].at) idx = i;
    if (idx < 0) return;
    const item = items[idx];
    const nextAt = idx + 1 < items.length ? items[idx + 1].at : scene.end;
    const local = t - item.at;
    const span = Math.max(0.22, nextAt - item.at);
    const aIn = easeOutCubic(clamp(local / 0.24));
    const aOut = idx + 1 < items.length ? clamp((span - local) / 0.15) : 1;
    const alpha = Math.min(aIn, aOut);
    if (alpha <= 0.001) return;
    const size = fitSingleLine(ctx, item.text, { family: ITALIC, weight: 700, maxWidth: WIDTH * 0.8, maxSize: 66, minSize: 34 });
    const scale = 0.84 + 0.16 * easeOutBack(clamp(local / 0.36)) + 0.02 * clamp(local / span);
    const blur = (1 - easeOutCubic(clamp(local / 0.3))) * 8;
    const cx = WIDTH / 2;
    const cy = HEIGHT / 2;
    const rg = ctx.createRadialGradient(cx, cy, 8, cx, cy, 300);
    rg.addColorStop(0, `rgba(255,255,255,${0.13 * alpha})`);
    rg.addColorStop(0.45, `rgba(255,255,255,${0.04 * alpha})`);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    drawGlowWord(ctx, item.text, 0, 0, { size, glow: 26, alpha, blur });
    ctx.restore();
}

function drawStack(ctx, t, scene, meta) {
    drawDarkBase(ctx, meta.bgDark, t, meta.accent, 0.08);
    const L = scene.layout;
    const items = L.items;
    let activeIdx = -1;
    for (let i = 0; i < items.length; i++) if (t >= items[i].start) activeIdx = i;
    if (activeIdx < 0) return;
    const stackH = items.length * L.lineH;
    const top = HEIGHT / 2 - stackH / 2;
    const sceneProgress = clamp((t - scene.start) / Math.max(0.2, scene.end - scene.start));
    ctx.save();
    const drift = 1.04 - 0.04 * easeOutCubic(sceneProgress);
    ctx.translate(WIDTH / 2, HEIGHT / 2);
    ctx.scale(drift, drift);
    ctx.translate(-WIDTH / 2, -HEIGHT / 2);

    for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (t < it.start) continue;
        const local = t - it.start;
        const active = i === activeIdx;
        const appear = easeOutCubic(clamp(local / 0.2));
        const y = top + i * L.lineH + L.lineH / 2 + (1 - appear) * 18 + Math.sin(t * 1.2 + i) * 1.5;
        const x = WIDTH / 2 + it.jitter;
        const scale = active ? 1 + 0.05 * (1 - easeOutCubic(clamp(local / 0.3))) : 0.985;
        const alpha = (active ? 1 : 0.42) * appear;
        const blur = active ? (1 - easeOutCubic(clamp(local / 0.24))) * 7 : 0;
        const wordLayout = it.words;
        const baseX = x - wordLayout.width / 2;

        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        ctx.translate(-x, -y);
        ctx.font = `italic 700 ${L.size}px ${ITALIC}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';

        if (active) {
            const segDur = Math.max(0.3, it.end - it.start);
            const gapT = Math.min(0.13, (segDur * 0.45) / Math.max(1, wordLayout.words.length));
            for (let wi = 0; wi < wordLayout.words.length; wi++) {
                const w = wordLayout.words[wi];
                const wa = clamp((local - wi * gapT) / 0.14);
                if (wa <= 0) continue;
                ctx.save();
                ctx.globalAlpha = alpha * wa;
                if (blur > 0.05) ctx.filter = `blur(${blur.toFixed(1)}px)`;
                ctx.shadowColor = meta.accent;
                ctx.shadowBlur = 26;
                ctx.fillStyle = '#FFFFFF';
                ctx.fillText(w.text, baseX + w.x, y);
                ctx.shadowBlur = 0;
                ctx.fillText(w.text, baseX + w.x, y);
                ctx.restore();
                ctx.save();
                ctx.globalAlpha = alpha * wa * 0.35;
                ctx.fillStyle = meta.accent;
                const streak = 5 + 4 * Math.sin(t * 17 + wi);
                ctx.fillText(w.text, baseX + w.x + streak, y);
                ctx.restore();
            }
        } else {
            ctx.globalAlpha = alpha;
            drawGlowWord(ctx, it.display, x, y, { size: L.size, glow: 9, color: 'rgba(255,255,255,.92)', alpha: 1 });
        }
        ctx.restore();
    }
    ctx.restore();
}

function drawChatBubble(ctx, bubble, x, y, accent) {
    const isLight = bubble.kind === 'light';
    const fill = isLight ? accent : '#2A2A30';
    const r = 26;
    const corner = 9;
    const radii = bubble.side === 'left' ? [r, r, r, corner] : [r, r, corner, r];
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.22)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = fill;
    roundRectPath(ctx, x, y, bubble.w, bubble.h, radii);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `500 ${bubble.fontPx}px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < bubble.lines.length; i++) {
        ctx.fillText(bubble.lines[i], x + 23, y + 16 + 20 + i * 40);
    }
    ctx.restore();
    void isLight;
}

function drawChatIcon(ctx, type, x, y, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (type === 'chevron') {
        ctx.beginPath();
        ctx.moveTo(x + 6, y - 11);
        ctx.lineTo(x - 5, y);
        ctx.lineTo(x + 6, y + 11);
        ctx.stroke();
    } else if (type === 'phone') {
        ctx.beginPath();
        ctx.arc(x, y, 10, Math.PI * 0.75, Math.PI * 1.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + 3, y + 4);
        ctx.lineTo(x + 8, y + 9);
        ctx.stroke();
    } else if (type === 'video') {
        roundRectPath(ctx, x - 12, y - 8, 17, 16, 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x + 5, y - 2);
        ctx.lineTo(x + 12, y - 7);
        ctx.lineTo(x + 12, y + 7);
        ctx.lineTo(x + 5, y + 2);
        ctx.closePath();
        ctx.fill();
    } else if (type === 'plus') {
        ctx.beginPath();
        ctx.arc(x, y, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - 7, y);
        ctx.lineTo(x + 7, y);
        ctx.moveTo(x, y - 7);
        ctx.lineTo(x, y + 7);
        ctx.stroke();
    } else if (type === 'mic') {
        roundRectPath(ctx, x - 4, y - 12, 8, 15, 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y - 3, 9, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y + 6);
        ctx.lineTo(x, y + 11);
        ctx.stroke();
    } else if (type === 'camera') {
        roundRectPath(ctx, x - 12, y - 9, 24, 18, 5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();
}

function drawChat(ctx, t, scene, meta) {
    const bgLight = meta.bgLight;
    if (bgLight) ctx.drawImage(bgLight, 0, 0, WIDTH, HEIGHT);
    else { ctx.fillStyle = '#F2F2F6'; ctx.fillRect(0, 0, WIDTH, HEIGHT); }

    const blue = meta.customAccent ? meta.accent : CHAT_BLUE;
    const headerH = 112;

    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.fillRect(0, 0, WIDTH, headerH);
    ctx.restore();
    ctx.save();
    ctx.fillStyle = 'rgba(10,10,20,.08)';
    ctx.fillRect(0, headerH, WIDTH, 1);
    ctx.restore();

    drawChatIcon(ctx, 'chevron', 34, 54, '#141418');
    ctx.save();
    const ag = ctx.createLinearGradient(64, 30, 112, 78);
    ag.addColorStop(0, blue);
    ag.addColorStop(1, '#8A4DFF');
    ctx.fillStyle = ag;
    ctx.beginPath();
    ctx.arc(88, 54, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 24px ${BOLD}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((meta.handle[0] || 'M').toUpperCase(), 88, 55);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#0B0B0F';
    ctx.font = `700 26px ${SANS}`;
    ctx.fillText(clipText(meta.contactName, 22), 124, 44);
    ctx.fillStyle = '#8A8A93';
    ctx.font = `400 18px ${SANS}`;
    ctx.fillText('Active now', 124, 72);
    ctx.restore();
    drawChatIcon(ctx, 'phone', WIDTH - 86, 54, '#141418');
    drawChatIcon(ctx, 'video', WIDTH - 40, 54, '#141418');

    const bottomBarY = HEIGHT - 96;
    const clipTop = headerH + 8;
    const clipBottom = bottomBarY - 4;
    const bubbles = scene.bubbles;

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
            push += (later.h + 10) * (1 - easeOutCubic(clamp((t - later.start) / 0.3)));
        }
        const local = t - b.start;
        const appear = easeOutCubic(clamp(local / 0.2));
        const scale = 0.7 + 0.3 * easeOutBack(clamp(local / 0.28));
        const rise = (1 - appear) * 22;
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
        const fill = side === 'left' ? blue : '#2A2A30';
        const radii = side === 'left' ? [26, 26, 26, 9] : [26, 26, 9, 26];
        ctx.save();
        ctx.globalAlpha = clamp((0.42 - (nextBubble.start - t)) / 0.14) * 0.92;
        ctx.fillStyle = fill;
        roundRectPath(ctx, x, y, w, h, radii);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.9)';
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
    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,10,20,.12)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 24);
    ctx.stroke();
    drawChatIcon(ctx, 'plus', pillX + 34, pillY + 24, '#6E6E78');
    drawChatIcon(ctx, 'camera', pillX + 76, pillY + 24, '#6E6E78');
    ctx.fillStyle = '#A0A0AA';
    ctx.font = `400 24px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Message', pillX + 108, pillY + 25);
    drawChatIcon(ctx, 'mic', pillX + pillW - 34, pillY + 24, '#6E6E78');
    ctx.restore();
}

function drawComments(ctx, t, scene, meta) {
    drawDarkBase(ctx, meta.bgDark, t, meta.accent, 0.07);
    const L = scene.layout;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `italic 700 ${L.headSize}px ${ITALIC}`;
    const lineH = L.headSize * 1.14;
    const startY = 112 - ((L.headLines.length - 1) * lineH) / 2;
    for (let i = 0; i < L.headLines.length; i++) {
        const local = t - scene.start;
        const a = easeOutCubic(clamp((local - i * 0.08) / 0.25));
        drawGlowWord(ctx, L.headLines[i], WIDTH / 2, startY + i * lineH, {
            size: L.headSize,
            glow: 20,
            alpha: a,
            blur: (1 - a) * 6
        });
    }
    ctx.restore();

    const panelTop = 214;
    const panelIn = easeOutCubic(clamp((t - scene.start - 0.12) / 0.5));
    const slide = (1 - panelIn) * 260;
    ctx.save();
    ctx.translate(0, slide);
    ctx.fillStyle = '#141416';
    roundRectPath(ctx, 18, panelTop, WIDTH - 36, HEIGHT - panelTop + 40, [30, 30, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(48, panelTop + 0.75);
    ctx.lineTo(WIDTH - 48, panelTop + 0.75);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 32px ${BOLD}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('Comments', 52, panelTop + 46);
    ctx.strokeStyle = '#A1A1AA';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(WIDTH - 74, panelTop + 36);
    ctx.lineTo(WIDTH - 58, panelTop + 52);
    ctx.moveTo(WIDTH - 58, panelTop + 36);
    ctx.lineTo(WIDTH - 74, panelTop + 52);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, 52, panelTop + 82, 108, 40, 20);
    ctx.fill();
    ctx.fillStyle = '#111114';
    ctx.font = `700 20px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('Teratas', 106, panelTop + 103);
    ctx.fillStyle = '#A1A1AA';
    ctx.textAlign = 'left';
    ctx.fillText('Terbaru', 180, panelTop + 103);

    const listTop = panelTop + 142;
    const listClipBottom = HEIGHT - 14;
    const comments = scene.comments;
    const visible = comments.filter((c) => t >= c.start);
    let totalH = 0;
    for (const c of visible) totalH += c.rowH + 10;
    const visibleH = listClipBottom - listTop;
    const scroll = Math.max(0, totalH - visibleH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, listTop - 6, WIDTH, visibleH + 6);
    ctx.clip();
    let y = listTop - scroll;
    for (let i = 0; i < visible.length; i++) {
        const c = visible[i];
        const local = t - c.start;
        const appear = easeOutCubic(clamp(local / 0.22));
        const rowY = y + (1 - appear) * 14;
        const cy = rowY + 24;
        ctx.save();
        ctx.globalAlpha = appear;
        const ag = ctx.createLinearGradient(52 - 22, cy - 22, 52 + 22, cy + 22);
        ag.addColorStop(0, `hsl(${c.hue},72%,62%)`);
        ag.addColorStop(1, `hsl(${(c.hue + 48) % 360},68%,44%)`);
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.arc(52, cy, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 19px ${BOLD}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((c.name[0] || '?').toUpperCase(), 52, cy + 1);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#9A9AA3';
        ctx.font = `400 18px ${SANS}`;
        ctx.fillText(`@${c.name.toLowerCase()} • now`, 88, rowY + 16);

        const segDur = Math.max(0.35, c.end - c.start);
        const typeP = clamp(local / Math.max(0.45, segDur * 0.72));
        const fullText = c.lines.join(' ');
        const chars = Math.floor(fullText.length * typeP);
        let used = 0;
        ctx.fillStyle = '#F5F5F7';
        ctx.font = `400 28px ${SANS}`;
        for (let li = 0; li < c.lines.length; li++) {
            const line = c.lines[li];
            const show = clamp(chars - used, 0, line.length);
            used += line.length + 1;
            if (show > 0) ctx.fillText(line.slice(0, show), 88, rowY + 48 + li * 36);
        }
        const barY = rowY + 48 + (c.lines.length - 1) * 36 + 24;
        const barX = 88;
        const barW = Math.min(520, WIDTH - barX - 40);
        ctx.fillStyle = 'rgba(255,255,255,.12)';
        roundRectPath(ctx, barX, barY, barW, 4, 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        roundRectPath(ctx, barX, barY, barW * clamp(local / segDur), 4, 2);
        ctx.fill();
        ctx.restore();
        y += c.rowH + 10;
    }
    ctx.restore();
    ctx.restore();
}

function drawPlayer(ctx, t, scene, meta) {
    drawDarkBase(ctx, meta.bgDark, t, meta.accent, 0.12);
    const sceneProgress = clamp((t - scene.start) / Math.max(0.2, scene.end - scene.start));
    ctx.save();

    const artSize = 212;
    const artX = WIDTH / 2 - artSize / 2;
    const artY = 58;
    ctx.save();
    ctx.shadowColor = rgba(meta.accent, 0.55);
    ctx.shadowBlur = 46;
    const ag = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    ag.addColorStop(0, meta.accent);
    ag.addColorStop(0.55, '#3A1E2A');
    ag.addColorStop(1, '#16161C');
    ctx.fillStyle = ag;
    roundRectPath(ctx, artX, artY, artSize, artSize, 34);
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, artX, artY, artSize, artSize, 34);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.14)';
    ctx.lineWidth = 2;
    for (let r = 30; r < artSize * 0.9; r += 34) {
        ctx.beginPath();
        ctx.arc(WIDTH / 2, artY + artSize * 0.52, r + Math.sin(t * 1.4 + r) * 3, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    const noteX = WIDTH / 2;
    const noteY = artY + artSize / 2 + Math.sin(t * 2.2) * 3;
    ctx.beginPath();
    ctx.ellipse(noteX - 16, noteY + 22, 16, 11, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(noteX + 26, noteY + 12, 16, 11, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(noteX - 4, noteY - 36, 5, 58);
    ctx.fillRect(noteX + 38, noteY - 46, 5, 58);
    ctx.beginPath();
    ctx.moveTo(noteX - 4, noteY - 36);
    ctx.lineTo(noteX + 43, noteY - 46);
    ctx.lineTo(noteX + 43, noteY - 32);
    ctx.lineTo(noteX - 4, noteY - 22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const title = clipText(meta.displayTitle || 'Untitled', 30);
    const titleSize = fitSingleLine(ctx, title, { family: BOLD, weight: 700, maxWidth: 600, maxSize: 34, minSize: 22 });
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${titleSize}px ${BOLD}`;
    ctx.fillText(title, WIDTH / 2, 320);
    ctx.fillStyle = '#A2A2AC';
    ctx.font = `400 21px ${SANS}`;
    ctx.fillText(clipText(meta.displayArtist || `@${meta.handle}`, 36), WIDTH / 2, 356);

    const barX = 96;
    const barW = WIDTH - barX * 2;
    const barY = 398;
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    roundRectPath(ctx, barX, barY, barW, 5, 2.5);
    ctx.fill();
    const fillW = Math.max(10, barW * sceneProgress);
    ctx.fillStyle = meta.accent;
    roundRectPath(ctx, barX, barY, fillW, 5, 2.5);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(barX + fillW, barY + 2.5, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    const cur = Math.max(0, (meta.clipOffset || 0) + t);
    ctx.fillStyle = '#8C8C96';
    ctx.font = `400 17px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(bv.formatClock(cur), barX, barY + 28);
    ctx.textAlign = 'right';
    ctx.fillText(bv.formatClock((meta.clipOffset || 0) + scene.end), barX + barW, barY + 28);

    const tracks = scene.tracks;
    let activeTrack = tracks[0];
    for (const tr of tracks) if (t >= tr.start) activeTrack = tr;
    if (activeTrack) {
        const segDur = Math.max(0.3, activeTrack.end - activeTrack.start);
        const p = clamp((t - activeTrack.start) / segDur);
        const ty = 482;
        ctx.save();
        ctx.font = `italic 700 ${activeTrack.fontPx}px ${ITALIC}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tx = WIDTH / 2;
        ctx.fillStyle = 'rgba(255,255,255,.28)';
        ctx.fillText(activeTrack.text, tx, ty);
        ctx.save();
        ctx.beginPath();
        const left = tx - activeTrack.width / 2;
        ctx.rect(left - 4, ty - activeTrack.fontPx, activeTrack.width * p + 8, activeTrack.fontPx * 2);
        ctx.clip();
        ctx.shadowColor = meta.accent;
        ctx.shadowBlur = 18;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(activeTrack.text, tx, ty);
        ctx.restore();
        ctx.restore();
    }
    ctx.restore();
}

function drawOutro(ctx, t, scene, meta) {
    const local = t - scene.start;
    if (t < scene.glitchEnd) {
        const span = Math.max(0.3, scene.glitchEnd - scene.start);
        const p = clamp(local / span);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
        const word = scene.brandWord;
        const size = fitSingleLine(ctx, word, { family: ITALIC, weight: 700, maxWidth: 600, maxSize: 136, minSize: 64 });
        const zoomIn = easeOutBack(clamp(p / 0.35));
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
        glow.addColorStop(0, `rgba(255,255,255,${0.10 + 0.06 * Math.sin(t * 14)})`);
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
        ctx.lineJoin = 'round';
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
    drawDarkBase(ctx, meta.bgDark, t, meta.accent, 0.1);
    const p = easeOutCubic(clamp(local2 / 0.32));
    const slide = (1 - p) * 42;
    ctx.save();
    ctx.globalAlpha = clamp(local2 / 0.24);

    const markSize = 112;
    const markY = 96 + slide;
    const markX = WIDTH / 2 - markSize / 2;
    const mg = ctx.createLinearGradient(markX, markY, markX + markSize, markY + markSize);
    mg.addColorStop(0, meta.accent);
    mg.addColorStop(1, '#7A1620');
    ctx.save();
    ctx.shadowColor = rgba(meta.accent, 0.6);
    ctx.shadowBlur = 34;
    ctx.fillStyle = mg;
    roundRectPath(ctx, markX, markY, markSize, markSize, 30);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `italic 700 66px ${ITALIC}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((scene.brandWord[0] || 'M').toUpperCase(), WIDTH / 2, markY + markSize / 2 + 3);

    const nameSize = fitSingleLine(ctx, scene.brandWord, { family: BOLD, weight: 700, maxWidth: 600, maxSize: 60, minSize: 32 });
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${nameSize}px ${BOLD}`;
    ctx.fillText(scene.brandWord, WIDTH / 2, 262 + slide);

    const barW = 540;
    const barH = 66;
    const barX = WIDTH / 2 - barW / 2;
    const barY = 318 + slide;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.5)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = 'rgba(255,255,255,.05)';
    roundRectPath(ctx, barX, barY, barW, barH, barH / 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = 3;
    roundRectPath(ctx, barX, barY, barW, barH, barH / 2);
    ctx.stroke();

    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(barX + 38, barY + barH / 2 - 2, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(barX + 46, barY + barH / 2 + 6);
    ctx.lineTo(barX + 54, barY + barH / 2 + 14);
    ctx.stroke();
    ctx.restore();

    const handleFull = `@${scene.handle}`;
    const typed = handleFull.slice(0, Math.max(0, Math.ceil(handleFull.length * clamp((local2 - 0.18) / 0.42))));
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `500 28px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(typed, barX + 76, barY + barH / 2 + 1);
    if (typed.length < handleFull.length && Math.floor(t * 3) % 2 === 0) {
        const tw = ctx.measureText(typed).width;
        ctx.fillRect(barX + 80 + tw, barY + 20, 2.5, 26);
    }
    const badge = 42;
    ctx.fillStyle = meta.accent;
    roundRectPath(ctx, barX + barW - 12 - badge, barY + (barH - badge) / 2, badge, badge, 12);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `italic 700 24px ${ITALIC}`;
    ctx.textAlign = 'center';
    ctx.fillText((scene.brandWord[0] || 'M').toUpperCase(), barX + barW - 12 - badge / 2, barY + barH / 2 + 1);

    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.font = `400 22px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('Follow untuk video lainnya', WIDTH / 2, 438 + slide);
    ctx.fillStyle = 'rgba(255,255,255,.34)';
    ctx.font = `400 16px ${MONO}`;
    ctx.fillText('mograph • ' + meta.botName, WIDTH / 2, 476 + slide);
    ctx.restore();
}

function pickScene(plan, t) {
    const { intro, scenes, outro } = plan;
    if (t < intro.end) return intro;
    if (t >= outro.start) return outro;
    for (const s of scenes) if (t >= s.start && t < s.end) return s;
    return scenes[scenes.length - 1] || intro;
}

function drawFrame(ctx, t, plan, meta) {
    const scene = pickScene(plan, t);
    ctx.save();
    ctx.globalAlpha = 1;
    if (scene.type !== 'chat' && scene.type !== 'intro' && scene.type !== 'outro') {
        const local = t - scene.start;
        const s = 1 + 0.028 * (1 - easeOutCubic(clamp(local / 0.32)));
        ctx.translate(WIDTH / 2, HEIGHT / 2);
        ctx.scale(s, s);
        ctx.translate(-WIDTH / 2, -HEIGHT / 2);
    }
    switch (scene.type) {
        case 'intro': drawIntro(ctx, t, scene); break;
        case 'stack': drawStack(ctx, t, scene, meta); break;
        case 'chat': drawChat(ctx, t, scene, meta); break;
        case 'comments': drawComments(ctx, t, scene, meta); break;
        case 'player': drawPlayer(ctx, t, scene, meta); break;
        case 'outro': drawOutro(ctx, t, scene, meta); break;
        default: drawDarkBase(ctx, meta.bgDark, t, meta.accent, 0.12);
    }
    ctx.restore();

    if (scene.type !== 'outro' && scene.type !== 'intro') {
        const localStart = t - scene.start;
        const localEnd = scene.end - t;
        let fade = 0;
        if (localStart < 0.1) fade = Math.max(fade, 1 - localStart / 0.1);
        if (localEnd < 0.1) fade = Math.max(fade, 1 - localEnd / 0.1);
        if (fade > 0) {
            ctx.save();
            ctx.globalAlpha = fade * 0.9;
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, WIDTH, HEIGHT);
            ctx.restore();
        }
    }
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

async function makeMographVideo({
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
        let clipStart = Math.max(0, Number(startSec) || 0);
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
        const plan = planScenes({ segments, duration, title, artist: displayArtist || artist, botName: botNameFinal, accent: parsedAccent });
        const measure = A.makeCanvas(WIDTH, HEIGHT).ctx;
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
            bgDark: null,
            bgLight: null
        };
        prepareScenes(plan, measure, meta);

        const L = A.loadCanvas();
        meta.bgDark = await L.loadImage(makeGrainImage());
        meta.bgLight = await L.loadImage(makeLightImage());

        const firstLyricScene = plan.scenes.find((s) => s.type === 'chat') || plan.scenes[0];
        let thumbTime = duration * 0.35;
        if (firstLyricScene) {
            if (firstLyricScene.type === 'chat') thumbTime = firstLyricScene.start + Math.min(1.5, (firstLyricScene.end - firstLyricScene.start) * 0.55);
            else thumbTime = firstLyricScene.lines[0].start + 0.55;
        }
        thumbTime = clamp(thumbTime, 0.05, Math.max(0.06, duration - 0.05));

        const fps = Math.max(12, Math.min(30, Number(config.bratVideo?.fps) || FPS));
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
            thumbnail
        };
    } finally {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* abaikan */ }
    }
}

module.exports = {
    WIDTH, HEIGHT, FPS, DEFAULT_ACCENT, CHAT_BLUE,
    registerMographFonts, prepareSegments, planScenes, prepareScenes, drawFrame, splitBubbles, makeMographVideo
};
