const fs = require('fs');
const path = require('path');
const A = require('../core/aurora');
const brat = require('./brat');
const bv = require('./bratVideo');
const sc = require('./soundcloud');

const WIDTH = 1080;
const HEIGHT = 1080;
const ACCENT = '#FF5500';
const ART_FILE = path.join(__dirname, '..', '..', '..', 'assets', 'issei-art.jpg');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const FONT_FILES = {
    'Lyric Sans': ['/usr/share/fonts/opentype/urw-base35/NimbusSans-Regular.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'],
    'Lyric Bold': ['/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'],
    'Lyric Italic': ['/usr/share/fonts/opentype/urw-base35/NimbusSans-BoldItalic.otf', '/usr/share/fonts/opentype/urw-base35/NimbusRoman-BoldItalic.otf'],
    'Lyric Mono': ['/usr/share/fonts/opentype/urw-base35/NimbusMonoPS-Regular.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf']
};
const SANS = '"Lyric Sans", "DejaVu Sans", sans-serif';
const BOLD = '"Lyric Bold", "Lyric Sans", "DejaVu Sans", sans-serif';
const ITALIC = '"Lyric Italic", "Lyric Bold", "DejaVu Sans", sans-serif';
const MONO = '"Lyric Mono", "DejaVu Sans Mono", monospace';

let fontsReady = false;
function registerFonts() {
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

function rgba(hex, alpha) {
    const h = brat.parseColor(hex) || hex;
    const { r, g, b } = brat.hexToRgb(h);
    return `rgba(${r},${g},${b},${alpha})`;
}

function roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(Number(r) || 0, Math.min(w, h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
}

function clipText(text, max = 80) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    return value.length > max ? `${value.slice(0, max - 1).trim()}…` : value;
}

function fitSingleLine(ctx, text, { family = BOLD, weight = 700, maxWidth, maxSize = 62, minSize = 24 }) {
    let value = String(text || '').replace(/\s+/g, ' ').trim();
    let size = maxSize;
    for (; size > minSize; size -= 2) {
        ctx.font = `${weight} ${size}px ${family}`;
        if (ctx.measureText(value).width <= maxWidth) break;
    }
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(value).width > maxWidth) {
        while (value.length > 2 && ctx.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1).trim();
        value = `${value}…`;
    }
    return { text: value, size: Math.max(minSize, size) };
}

function drawText(ctx, text, x, y, opts = {}) {
    const {
        size = 20,
        family = SANS,
        weight = 500,
        color = '#FFFFFF',
        align = 'center',
        alpha = 1,
        glow = 0,
        glowColor = null
    } = opts;
    const value = String(text || '');
    if (!value) return;
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    if (glow > 0) {
        ctx.shadowColor = glowColor || color;
        ctx.shadowBlur = glow;
    }
    ctx.fillText(value, x, y);
    ctx.restore();
}

function cleanLine(line) {
    return String(line || '')
        .replace(/^\s*\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*/, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeLines(lines) {
    const out = [];
    for (const raw of lines || []) {
        const line = cleanLine(raw);
        if (!line) continue;
        if (/^\[(verse|chorus|pre-chorus|prechorus|bridge|intro|outro|hook|refrain|interlude|instrumental).*\]$/i.test(line)) continue;
        if (/^\(?(instrumental|musik|interlude|music)\)?$/i.test(line)) continue;
        out.push(line);
    }
    return out;
}

function splitManual(raw) {
    const text = String(raw || '');
    if (!text.includes('|') && !/\r?\n/.test(text)) return null;
    const parts = text.split(/\s*\|\s*|\r?\n/).map((s) => s.trim());
    const title = parts[0];
    const lines = normalizeLines(parts.slice(1));
    if (!lines.length) return null;
    return { title, lines };
}

function pickLyricLines(lines, max = 6) {
    if (lines.length <= max) return lines.slice();
    const keyOf = (line) => String(line || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
    const counts = new Map();
    for (const line of lines) {
        const key = keyOf(line);
        counts.set(key, (counts.get(key) || 0) + 1);
    }
    let anchor = lines.findIndex((line) => (counts.get(keyOf(line)) || 0) >= 2);
    if (anchor < 0) anchor = Math.max(0, Math.floor((lines.length - max) / 2));
    const out = [];
    for (let i = anchor; i < lines.length && out.length < max; i++) out.push(lines[i]);
    for (let i = 0; i < anchor && out.length < max; i++) out.push(lines[i]);
    return out;
}

function artworkCandidates(url) {
    const raw = String(url || '').trim();
    if (!raw) return [];
    const out = [];
    const hi = raw
        .replace(/-large\.(jpg|jpeg|png|webp)/i, '-t500x500.$1')
        .replace(/-t300x300\.(jpg|jpeg|png|webp)/i, '-t500x500.$1');
    if (hi !== raw) out.push(hi);
    out.push(raw);
    return [...new Set(out)];
}

async function loadImageFromUrl(L, url) {
    const res = await fetch(url, {
        headers: { 'User-Agent': UA, Referer: 'https://soundcloud.com/' },
        signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 12 * 1024 * 1024) throw new Error('Ukuran artwork tidak valid.');
    return await L.loadImage(buf);
}

async function loadArtwork(L, artworkUrl) {
    for (const url of artworkCandidates(artworkUrl)) {
        try {
            return await loadImageFromUrl(L, url);
        } catch { /* coba kandidat berikutnya */ }
    }
    try {
        if (fs.existsSync(ART_FILE)) return await L.loadImage(fs.readFileSync(ART_FILE));
    } catch { /* pakai gradient */ }
    return null;
}

function coverDraw(ctx, img, x, y, w, h, { zoom = 1, ox = 0.5, oy = 0.5, radius = 0 } = {}) {
    if (!img) return false;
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
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
    return true;
}

function drawBackground(ctx, artwork, seed = 1) {
    const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bg.addColorStop(0, '#180B0D');
    bg.addColorStop(0.5, '#0D0C13');
    bg.addColorStop(1, '#090910');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (artwork) {
        ctx.save();
        ctx.globalAlpha = 0.7;
        coverDraw(ctx, artwork, 0, 0, WIDTH, HEIGHT, { zoom: 1.16, ox: 0.5, oy: 0.42 });
        ctx.restore();
        const shade = ctx.createLinearGradient(0, 0, 0, HEIGHT);
        shade.addColorStop(0, 'rgba(7,7,12,.58)');
        shade.addColorStop(0.45, 'rgba(7,7,12,.46)');
        shade.addColorStop(1, 'rgba(7,7,12,.88)');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }

    A.glow(ctx, WIDTH * 0.14, HEIGHT * 0.1, 460, rgba(ACCENT, 0.28));
    A.glow(ctx, WIDTH * 0.88, HEIGHT * 0.84, 520, rgba('#8B5CF6', 0.18));
    A.glow(ctx, WIDTH * 0.5, HEIGHT * 0.5, 380, 'rgba(255,255,255,0.035)');

    const rnd = brat.mulberry32(0x51C0 + seed);
    ctx.save();
    for (let i = 0; i < 1200; i++) {
        const x = rnd() * WIDTH;
        const y = rnd() * HEIGHT;
        const a = 0.015 + rnd() * 0.035;
        ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
        ctx.fillRect(x, y, 1 + rnd() * 1.5, 1 + rnd() * 1.5);
    }
    ctx.restore();

    drawBackgroundWaves(ctx, seed);
}

function drawBackgroundWaves(ctx, seed = 1) {
    ctx.save();
    for (let band = 0; band < 3; band++) {
        ctx.beginPath();
        const base = HEIGHT * (0.72 + band * 0.055);
        const amp = 22 + band * 8;
        ctx.moveTo(0, HEIGHT);
        ctx.lineTo(0, base);
        for (let x = 0; x <= WIDTH; x += 18) {
            const y = base + Math.sin(x * 0.011 + band * 1.7 + seed * 0.2) * amp + Math.sin(x * 0.024 + band) * amp * 0.35;
            ctx.lineTo(x, y);
        }
        ctx.lineTo(WIDTH, HEIGHT);
        ctx.closePath();
        ctx.fillStyle = rgba(band === 0 ? ACCENT : '#8B5CF6', 0.055 - band * 0.012);
        ctx.fill();
    }
    for (let line = 0; line < 2; line++) {
        ctx.beginPath();
        const base = HEIGHT * (0.77 + line * 0.045);
        ctx.moveTo(0, base);
        for (let x = 0; x <= WIDTH; x += 14) {
            const y = base + Math.sin(x * 0.012 + line * 2.1 + seed * 0.17) * (18 + line * 8);
            ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rgba(line === 0 ? ACCENT : '#C4B5FD', 0.14);
        ctx.lineWidth = 2;
        ctx.stroke();
    }
    ctx.restore();
}

function drawGlassCard(ctx) {
    const x = 76;
    const y = 112;
    const w = WIDTH - 152;
    const h = HEIGHT - 224;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.6)';
    ctx.shadowBlur = 56;
    ctx.shadowOffsetY = 24;
    ctx.fillStyle = 'rgba(9,9,15,.55)';
    roundRectPath(ctx, x, y, w, h, 46);
    ctx.fill();
    ctx.restore();

    ctx.save();
    const glass = ctx.createLinearGradient(x, y, x + w, y + h);
    glass.addColorStop(0, 'rgba(36,24,30,.78)');
    glass.addColorStop(0.48, 'rgba(12,12,19,.70)');
    glass.addColorStop(1, 'rgba(18,13,26,.78)');
    ctx.fillStyle = glass;
    roundRectPath(ctx, x, y, w, h, 46);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.17)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, x, y, w, h, 46);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    const edge = ctx.createLinearGradient(x + 80, y, x + w - 80, y);
    edge.addColorStop(0, 'rgba(255,255,255,0)');
    edge.addColorStop(0.5, 'rgba(255,255,255,.36)');
    edge.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x + 90, y + 2);
    ctx.lineTo(x + w - 90, y + 2);
    ctx.stroke();
    ctx.restore();

    return { x, y, w, h };
}

function drawTopChip(ctx, x, y) {
    const label = 'LYRIC CANVAS';
    ctx.save();
    ctx.font = `700 18px ${MONO}`;
    const tw = ctx.measureText(label).width;
    const w = Math.ceil(tw + 64);
    const h = 46;
    ctx.shadowColor = rgba(ACCENT, 0.35);
    ctx.shadowBlur = 16;
    ctx.fillStyle = rgba(ACCENT, 0.16);
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgba(ACCENT, 0.58);
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.stroke();
    ctx.fillStyle = ACCENT;
    ctx.beginPath();
    ctx.arc(x + 26, y + h / 2, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawText(ctx, label, x + 42, y + h / 2 + 1, { size: 18, family: MONO, weight: 700, color: '#FFE5D5', align: 'left' });
}

function drawLyricCard(ctx, { title, artist, lines, seed = 1, artwork = null }) {
    drawBackground(ctx, artwork, seed);
    const card = drawGlassCard(ctx);
    const left = card.x + 52;
    drawTopChip(ctx, left, card.y + 48);

    // dekorasi tanda kutip besar
    drawText(ctx, '“', card.x + card.w - 92, card.y + 112, {
        size: 170,
        family: ITALIC,
        weight: 700,
        color: rgba(ACCENT, 0.28),
        align: 'center'
    });

    const titleFit = fitSingleLine(ctx, title || 'Lyric Canvas', {
        family: ITALIC, weight: 700, maxWidth: card.w - 104, maxSize: 66, minSize: 34
    });
    drawText(ctx, titleFit.text, WIDTH / 2, card.y + 186, {
        size: titleFit.size,
        family: ITALIC,
        weight: 700,
        color: '#FFFFFF',
        glow: 20,
        glowColor: rgba(ACCENT, 0.55)
    });

    if (artist) {
        drawText(ctx, clipText(artist, 50), WIDTH / 2, card.y + 246, {
            size: 27,
            family: SANS,
            weight: 500,
            color: 'rgba(255,255,255,.68)'
        });
    }

    const dividerA = clamp((artist ? 1 : 0));
    if (dividerA) {
        const lg = ctx.createLinearGradient(WIDTH / 2 - 170, 0, WIDTH / 2 + 170, 0);
        lg.addColorStop(0, rgba(ACCENT, 0));
        lg.addColorStop(0.5, rgba(ACCENT, 0.9));
        lg.addColorStop(1, rgba(ACCENT, 0));
        ctx.fillStyle = lg;
        roundRectPath(ctx, WIDTH / 2 - 170, card.y + 282, 340, 3, 1.5);
        ctx.fill();
    }

    const areaTop = card.y + 326;
    const areaBottom = card.y + card.h - 86;
    const items = lines.slice(0, 6);
    const gap = items.length > 1 ? Math.min(86, (areaBottom - areaTop) / (items.length - 1)) : 0;
    const blockH = gap * Math.max(0, items.length - 1);
    const startY = areaTop + Math.max(0, ((areaBottom - areaTop) - blockH) / 2);

    ctx.save();
    const rail = ctx.createLinearGradient(0, areaTop - 10, 0, areaBottom + 10);
    rail.addColorStop(0, rgba(ACCENT, 0));
    rail.addColorStop(0.2, rgba(ACCENT, 0.7));
    rail.addColorStop(0.8, rgba('#C4B5FD', 0.45));
    rail.addColorStop(1, rgba('#C4B5FD', 0));
    ctx.fillStyle = rail;
    roundRectPath(ctx, left - 18, areaTop - 8, 3, Math.max(20, areaBottom - areaTop + 16), 1.5);
    ctx.fill();
    ctx.restore();

    for (let i = 0; i < items.length; i++) {
        const highlight = i === 0;
        const fit = fitSingleLine(ctx, items[i], {
            family: highlight ? BOLD : SANS,
            weight: highlight ? 700 : 500,
            maxWidth: card.w - 170,
            maxSize: highlight ? 45 : 40,
            minSize: 22
        });
        drawText(ctx, fit.text, WIDTH / 2, startY + i * gap, {
            size: fit.size,
            family: highlight ? BOLD : SANS,
            weight: highlight ? 700 : 500,
            color: highlight ? '#FFFFFF' : 'rgba(255,255,255,.74)',
            glow: highlight ? 16 : 0,
            glowColor: highlight ? rgba(ACCENT, 0.45) : null
        });
    }

    drawText(ctx, 'ISSEIMD  •  LYRIC CANVAS', WIDTH / 2, HEIGHT - 76, {
        size: 17,
        family: MONO,
        weight: 600,
        color: 'rgba(255,255,255,.42)',
        align: 'center'
    });
}

async function render({ title = 'Lyric Canvas', artist = '', lines = [], artworkUrl = '', artwork = null, seed = 1 } = {}) {
    const L = A.loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang di server.');
    registerFonts();
    const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
    const img = artwork || await loadArtwork(L, artworkUrl);
    drawLyricCard(ctx, { title, artist, lines, seed, artwork: img });
    return {
        buffer: canvas.toBuffer('image/jpeg', 94),
        width: WIDTH,
        height: HEIGHT,
        hasArtwork: Boolean(img),
        lines: lines.slice(0, 6)
    };
}

async function makeLyricCanvas({ input = '', title = '', artist = '', artworkUrl = '', lines = null } = {}) {
    const raw = String(input || '').trim();
    if (!raw && !(Array.isArray(lines) && lines.length)) throw new Error('Judul lagu atau lirik belum ada.');

    let songTitle = String(title || '').trim();
    let songArtist = String(artist || '').trim();
    let lyricLines = Array.isArray(lines) ? normalizeLines(lines) : null;
    let manual = false;
    let track = null;
    let artwork = String(artworkUrl || '').trim();

    if (!lyricLines) {
        const split = splitManual(raw);
        if (split) {
            manual = true;
            if (split.title) songTitle = split.title;
            lyricLines = split.lines;
        }
    }

    const searchQuery = songTitle || raw;
    if (!artwork && searchQuery) {
        try {
            const results = await sc.searchTracks(searchQuery, 1);
            if (results[0]) {
                track = results[0];
                if (!manual) {
                    if (!songTitle) songTitle = track.title;
                    if (!songArtist) songArtist = track.artist;
                }
                artwork = track.thumbnail || '';
            }
        } catch { /* lanjut tanpa artwork SoundCloud */ }
    }

    if (!lyricLines) {
        const attempts = [];
        if (track?.title || songTitle) attempts.push([track?.title || songTitle, track?.artist || songArtist]);
        if (raw && raw.toLowerCase() !== String(attempts[0]?.[0] || '').toLowerCase()) attempts.push([raw, '']);
        let found = null;
        for (const [t, a] of attempts) {
            try {
                found = await bv.fetchLyrics(t, a);
                if (found) break;
            } catch { /* coba query berikutnya */ }
        }
        if (!found) {
            throw new Error(`Lirik untuk "${clipText(songTitle || raw, 56)}" tidak ditemukan. Coba: .canvas <judul> | <lirik> atau kirim lirik multi-baris.`);
        }
        if (!songTitle) songTitle = found.trackName || raw;
        if (!songArtist) songArtist = found.artistName || '';
        lyricLines = normalizeLines(
            found.syncedLyrics
                ? bv.parseLrc(found.syncedLyrics).map((x) => x.text)
                : bv.plainLines(found.plainLyrics || '')
        );
        if (!lyricLines.length) throw new Error('Lirik ditemukan tetapi kosong.');
    }

    if (!songTitle) songTitle = 'Lyric Canvas';
    const picked = pickLyricLines(lyricLines, 6);
    const seed = (songTitle.length + songArtist.length + lyricLines.length) % 97;
    const result = await render({ title: songTitle, artist: songArtist, lines: picked, artworkUrl: artwork, seed });
    return {
        ...result,
        title: songTitle,
        artist: songArtist,
        totalLines: lyricLines.length,
        manual,
        source: artwork ? 'SoundCloud' : ''
    };
}

module.exports = {
    WIDTH,
    HEIGHT,
    ACCENT,
    cleanLine,
    normalizeLines,
    splitManual,
    pickLyricLines,
    artworkCandidates,
    render,
    makeLyricCanvas
};
