const { FAMOUS_MIN_FAVORITES } = require('./catalog');
const state = require('./state');
const { fmt } = require('../data/economy');
const A = require('../core/aurora');

const FONT = '"SF Pro Display","SF Pro Text",-apple-system,"Helvetica Neue","Poppins","Inter","Segoe UI",Arial,sans-serif';
const W = 1000, H = 740;
const C = {
    ink: '#FFFFFF', inkSoft: '#E5E7EB', muted: 'rgba(226,232,240,0.62)',
    line: 'rgba(255,255,255,0.12)', lineSoft: 'rgba(255,255,255,0.07)',
    glass: 'rgba(255,255,255,0.055)', track: 'rgba(255,255,255,0.13)'
};
const THEME = {
    waifu: { a: '#5AC8FA', b: '#A78BFA', c: '#F472B6', soft: 'rgba(90,200,250,0.16)', glow: 'rgba(167,139,250,0.42)' },
    husbu: { a: '#F472B6', b: '#A78BFA', c: '#FB923C', soft: 'rgba(244,114,182,0.16)', glow: 'rgba(244,114,182,0.42)' }
};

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

function wrapLines(ctx, str, maxW, size, weight = '500', maxLines = 2) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const words = clean(str).split(' ').filter(Boolean);
    const out = [];
    let current = '';
    for (const word of words) {
        const next = current ? `${current} ${word}` : word;
        if (ctx.measureText(next).width <= maxW || !current) {
            current = next;
        } else {
            out.push(current);
            current = word;
            if (out.length === maxLines - 1) break;
        }
    }
    if (current && out.length < maxLines) out.push(current);
    if (out.length === maxLines) {
        let last = out[maxLines - 1];
        const rest = words.slice(out.join(' ').split(' ').length).join(' ');
        if (rest) while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
        out[maxLines - 1] = rest ? `${last}…` : last;
    }
    return out;
}

function card(ctx, x, y, w, h, { fill = C.glass, radius = 28, stroke = C.line, shadow = true } = {}) {
    ctx.save();
    if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.30)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10; }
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

function pill(ctx, x, y, label, { bg, fg, size = 11, h = 30 } = {}) {
    const str = clean(label);
    ctx.font = `700 ${size}px ${FONT}`;
    const w = ctx.measureText(str).width + 28;
    roundRect(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = bg;
    ctx.fill();
    text(ctx, str, x + 14, y + h / 2 + 1, { size, weight: '700', color: fg, base: 'middle' });
    return x + w;
}

function glow(ctx, x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
}

async function loadImage(L, url) {
    if (!url) return null;
    if (Buffer.isBuffer(url)) {
        try { return await L.loadImage(url); } catch { return null; }
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
        const res = await fetch(String(url), {
            signal: ctrl.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36' }
        });
        if (res.ok) return await L.loadImage(Buffer.from(await res.arrayBuffer()));
    } catch {
    } finally {
        clearTimeout(timer);
    }
    try { return await L.loadImage(String(url)); } catch { return null; }
}

function infoLine(ctx, x, y, w, label, value, { color = C.inkSoft } = {}) {
    text(ctx, label, x, y, { size: 12, weight: '500', color: C.muted });
    const f = fitText(ctx, value, w - 120, 14, '600', 10);
    text(ctx, f.text, x + w, y, { size: f.size, weight: '600', color, align: 'right' });
}

function miniTile(ctx, x, y, w, h, label, value, color) {
    card(ctx, x, y, w, h, { radius: 20, fill: 'rgba(255,255,255,0.05)', stroke: C.lineSoft, shadow: false });
    text(ctx, label, x + 18, y + 28, { size: 10.5, weight: '700', color: C.muted });
    text(ctx, value, x + 18, y + 68, { size: 30, weight: '800', color });
}

/**
 * Kartu profil karakter waifu/husbu.
 * @param {{ partner:object, character:object, slot:'waifu'|'husbu', trust:number, maxTrust:number, playerName:string, config:object, sinceText:string, lastDateText:string }} opts
 * @returns {Promise<Buffer>} PNG
 */
async function renderPartnerCard({ partner, character, slot, trust, maxTrust, playerName, config, sinceText, lastDateText }) {
    const L = A.loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang');
    A.registerFonts();

    const T = THEME[slot] || THEME.waifu;
    const canvas = L.createCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const photo = await loadImage(L, partner.image || character?.image || '');

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0A0F20');
    bg.addColorStop(1, '#181132');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    glow(ctx, 860, 30, 430, T.soft);
    glow(ctx, 90, 700, 440, 'rgba(90,200,250,0.14)');
    glow(ctx, 560, 420, 360, 'rgba(244,114,182,0.08)');

    card(ctx, 40, 40, 920, 640, { radius: 36 });

    const px = 68, py = 68, pw = 340, ph = 584, pr = 30;
    ctx.save();
    roundRect(ctx, px, py, pw, ph, pr);
    ctx.clip();
    if (photo) {
        const scale = Math.max(pw / photo.width, ph / photo.height);
        const dw = photo.width * scale, dh = photo.height * scale;
        ctx.drawImage(photo, px - (dw - pw) / 2, py - (dh - ph) / 2, dw, dh);
    } else {
        const fallback = ctx.createLinearGradient(px, py, px + pw, py + ph);
        fallback.addColorStop(0, T.a);
        fallback.addColorStop(0.5, T.b);
        fallback.addColorStop(1, T.c);
        ctx.fillStyle = fallback;
        ctx.fillRect(px, py, pw, ph);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = `800 150px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((clean(partner.name)[0] || '?').toUpperCase(), px + pw / 2, py + ph / 2);
    }
    const shade = ctx.createLinearGradient(0, py + ph - 180, 0, py + ph);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = shade;
    ctx.fillRect(px, py + ph - 180, pw, 180);
    ctx.restore();

    ctx.save();
    ctx.shadowColor = T.glow;
    ctx.shadowBlur = 28;
    const ring = ctx.createLinearGradient(px, py, px + pw, py + ph);
    ring.addColorStop(0, T.a);
    ring.addColorStop(0.5, T.b);
    ring.addColorStop(1, T.c);
    ctx.strokeStyle = ring;
    ctx.lineWidth = 5;
    roundRect(ctx, px, py, pw, ph, pr);
    ctx.stroke();
    ctx.restore();

    ctx.font = `700 11px ${FONT}`;
    const idLabel = `ID #${partner.id || character?.id || '-'}`;
    const idW = ctx.measureText(idLabel).width + 28;
    roundRect(ctx, px + 18, py + ph - 48, idW, 30, 15);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fill();
    text(ctx, idLabel, px + 32, py + ph - 32, { size: 11, weight: '700', color: '#FFFFFF', base: 'middle' });

    const x = 444, w = 484;
    const isHusbu = slot === 'husbu';
    const levelInfo = state.relationLevel(partner, config);
    const moodInfo = state.moodOf(partner);
    let cx = pill(ctx, x, 92, isHusbu ? 'HUSBU' : 'WAIFU', { bg: T.soft, fg: T.a });
    const genderRaw = String(character?.gender || partner.gender || '').toLowerCase();
    cx = pill(ctx, cx + 8, 92, genderRaw === 'female' ? 'FEMALE' : genderRaw === 'male' ? 'MALE' : 'UNKNOWN', {
        bg: 'rgba(255,255,255,0.08)', fg: C.inkSoft
    });
    cx = pill(ctx, cx + 8, 92, String(levelInfo.name).toUpperCase(), {
        bg: levelInfo.key === 'menikah' ? 'rgba(52,199,89,0.18)' : 'rgba(255,255,255,0.08)',
        fg: levelInfo.key === 'menikah' ? '#34C759' : C.inkSoft
    });
    cx = (Number(partner.favorites) || 0) >= FAMOUS_MIN_FAVORITES
        ? pill(ctx, cx + 8, 92, 'TERKENAL', { bg: 'rgba(251,191,36,0.16)', fg: '#FBBF24' })
        : cx;
    if (partner.married && levelInfo.key !== 'menikah') {
        pill(ctx, cx + 8, 92, 'MENIKAH', { bg: 'rgba(52,199,89,0.18)', fg: '#34C759' });
    }

    const nameFit = fitText(ctx, partner.name, w, 46, '800', 24);
    text(ctx, nameFit.text, x, 180, { size: nameFit.size, weight: '800', color: C.ink });

    const animeLines = wrapLines(ctx, partner.animeTitle || '-', w, 15, '500', 2);
    animeLines.forEach((line, i) => text(ctx, line, x, 214 + i * 22, { size: 15, weight: '500', color: C.muted, max: w }));

    ctx.beginPath(); ctx.moveTo(x, 262); ctx.lineTo(x + w, 262);
    ctx.lineWidth = 1; ctx.strokeStyle = C.line; ctx.stroke();

    infoLine(ctx, x, 296, w, 'Peran', partner.role || '-');
    infoLine(ctx, x, 330, w, 'Favorit', `${fmt(partner.favorites)} favorit`);

    const trustPct = maxTrust ? clamp((trust / maxTrust) * 100, 0, 100) : 0;
    text(ctx, 'TRUST', x, 378, { size: 11, weight: '700', color: C.muted });
    text(ctx, `${trust}/${maxTrust}`, x + w, 378, { size: 15, weight: '800', color: T.a, align: 'right' });
    roundRect(ctx, x, 392, w, 10, 5);
    ctx.fillStyle = C.track; ctx.fill();
    if (trustPct > 0) {
        const barG = ctx.createLinearGradient(x, 0, x + w, 0);
        barG.addColorStop(0, T.a);
        barG.addColorStop(1, T.b);
        roundRect(ctx, x, 392, Math.max(10, (w * trustPct) / 100), 10, 5);
        ctx.fillStyle = barG; ctx.fill();
    }

    infoLine(ctx, x, 436, w, 'Sejak', sinceText || '-');
    infoLine(ctx, x, 470, w, 'Kencan terakhir', lastDateText || 'belum pernah');

    ctx.beginPath(); ctx.moveTo(x, 490); ctx.lineTo(x + w, 490);
    ctx.lineWidth = 1; ctx.strokeStyle = C.lineSoft; ctx.stroke();

    const memoriesCount = Array.isArray(partner.memories) ? partner.memories.length : 0;
    const giftsCount = Number(partner.giftCount) || 0;
    const tileW = (w - 16) / 2;
    miniTile(ctx, x, 510, tileW, 88, 'KENANGAN', `${memoriesCount}`, T.a);
    miniTile(ctx, x + tileW + 16, 510, tileW, 88, 'HADIAH', `${giftsCount}`, T.b);

    text(ctx, `Dimiliki oleh ${playerName || 'Kamu'}  •  Mood ${moodInfo.label}`, x, 642, { size: 12, weight: '600', color: C.muted, max: w });

    text(ctx, `© ${config?.botName || 'IsseiMD'}`, W / 2, 714, { size: 15, weight: '600', color: 'rgba(226,232,240,0.56)', align: 'center' });

    return canvas.toBuffer ? canvas.toBuffer('image/png') : canvas.encode('png');
}

module.exports = { renderPartnerCard };
