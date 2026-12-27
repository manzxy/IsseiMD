const state = require('./state');
const A = require('../core/aurora');

const FONT = '"SF Pro Display","SF Pro Text",-apple-system,"Helvetica Neue","Poppins","Inter","Segoe UI",Arial,sans-serif';
const W = 1000;
const C = {
    ink: '#FFFFFF', inkSoft: '#E5E7EB', muted: 'rgba(226,232,240,0.62)',
    line: 'rgba(255,255,255,0.12)', glass: 'rgba(255,255,255,0.055)', track: 'rgba(255,255,255,0.13)'
};
const THEME = {
    waifu: { a: '#5AC8FA', b: '#A78BFA' },
    husbu: { a: '#F472B6', b: '#A78BFA' }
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

function card(ctx, x, y, w, h, { fill = C.glass, radius = 26, stroke = C.line } = {}) {
    roundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
        roundRect(ctx, x, y, w, h, radius);
        ctx.lineWidth = 1;
        ctx.strokeStyle = stroke;
        ctx.stroke();
    }
}

async function loadImage(L, url) {
    if (!url) return null;
    try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try {
            const res = await fetch(String(url), {
                signal: ctrl.signal,
                headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36' }
            });
            if (res.ok) return await L.loadImage(Buffer.from(await res.arrayBuffer()));
        } finally {
            clearTimeout(timer);
        }
    } catch {
    }
    try { return await L.loadImage(String(url)); } catch { return null; }
}

function glow(ctx, H, x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
}

function drawRow(ctx, partner, index, y, image, isMain, config, theme) {
    const x = 40, w = 920, h = 116;
    card(ctx, x, y, w, h, { radius: 26 });

    const px = x + 18, py = y + 16, ps = 84, pr = 22;
    ctx.save();
    roundRect(ctx, px, py, ps, ps, pr);
    ctx.clip();
    if (image) {
        const scale = Math.max(ps / image.width, ps / image.height);
        const dw = image.width * scale, dh = image.height * scale;
        ctx.drawImage(image, px - (dw - ps) / 2, py - (dh - ps) / 2, dw, dh);
    } else {
        const g = ctx.createLinearGradient(px, py, px + ps, py + ps);
        g.addColorStop(0, theme.a);
        g.addColorStop(1, theme.b);
        ctx.fillStyle = g;
        ctx.fillRect(px, py, ps, ps);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 40px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((clean(partner.name)[0] || '?').toUpperCase(), px + ps / 2, py + ps / 2 + 2);
    }
    ctx.restore();
    roundRect(ctx, px, py, ps, ps, pr);
    ctx.lineWidth = 2;
    ctx.strokeStyle = theme.a;
    ctx.stroke();

    const tx = x + 116;
    text(ctx, `#${index + 1}`, tx, y + 31, { size: 11, weight: '700', color: C.muted });
    let badgeX = tx + 28;
    const drawBadge = (label, bg, fg) => {
        ctx.font = `700 9.5px ${FONT}`;
        const bw = ctx.measureText(label).width + 20;
        roundRect(ctx, badgeX, y + 17, bw, 20, 10);
        ctx.fillStyle = bg;
        ctx.fill();
        text(ctx, label, badgeX + 10, y + 28, { size: 9.5, weight: '700', color: fg, base: 'middle' });
        badgeX += bw + 8;
    };
    if (isMain) drawBadge('UTAMA', 'rgba(251,191,36,0.18)', '#FBBF24');
    if (partner.married) drawBadge('MENIKAH', 'rgba(52,199,89,0.18)', '#34C759');

    const trust = state.trustOf(partner, config);
    const maxTrust = state.maxTrustOf(config);
    text(ctx, `Trust ${trust}/${maxTrust}`, x + w - 22, y + 31, { size: 12, weight: '700', color: theme.a, align: 'right' });

    const nameFit = fitText(ctx, partner.name, w - 116 - 32, 23, '800', 14);
    text(ctx, nameFit.text, tx, y + 63, { size: nameFit.size, weight: '800', color: C.ink });
    const level = state.relationLevel(partner, config);
    const mood = state.moodOf(partner);
    text(ctx, `${partner.animeTitle || '-'}  •  ${level.name}  •  ${mood.label}`, tx, y + 85, { size: 12, weight: '500', color: C.muted, max: w - 116 - 24 });

    const barX = tx, barY = y + 95, barW = w - 116 - 22;
    roundRect(ctx, barX, barY, barW, 6, 3);
    ctx.fillStyle = C.track;
    ctx.fill();
    const pct = maxTrust ? clamp((trust / maxTrust) * 100, 0, 100) : 0;
    if (pct > 0) {
        roundRect(ctx, barX, barY, Math.max(6, (barW * pct) / 100), 6, 3);
        ctx.fillStyle = theme.a;
        ctx.fill();
    }
}

async function renderHaremCard({ slot, partners, primaryId, maxPartners, config, playerName }) {
    const L = A.loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang');
    A.registerFonts();

    const theme = THEME[slot] || THEME.waifu;
    const label = slot === 'husbu' ? 'HUSBU' : 'WAIFU';
    const images = await Promise.all(partners.map((partner) => loadImage(L, partner.image)));

    const top = 150;
    const rowsBottom = top + partners.length * 116 + Math.max(0, partners.length - 1) * 14;
    const H = rowsBottom + 70;
    const canvas = L.createCanvas(W, H);
    const ctx = canvas.getContext('2d');

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0A0F20');
    bg.addColorStop(1, '#181132');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    glow(ctx, H, W * 0.86, 30, 430, slot === 'husbu' ? 'rgba(244,114,182,0.20)' : 'rgba(90,200,250,0.20)');
    glow(ctx, H, 70, H * 0.85, 460, 'rgba(167,139,250,0.16)');

    text(ctx, `Harem ${label}`, 40, 76, { size: 36, weight: '800', color: C.ink });
    const cap = Number(maxPartners) || 1;
    text(ctx, `${partners.length}/${cap} pasangan  •  ${playerName || 'Kamu'}`, 42, 106, { size: 14, weight: '500', color: C.muted, max: 620 });
    text(ctx, String(config?.botName || 'IsseiMD').toUpperCase(), W - 40, 76, { size: 18, weight: '800', color: C.inkSoft, align: 'right' });
    text(ctx, 'ROLEPLAY DASHBOARD', W - 40, 101, { size: 10.5, weight: '700', color: C.muted, align: 'right' });

    partners.forEach((partner, i) => {
        const y = top + i * (116 + 14);
        drawRow(ctx, partner, i, y, images[i], String(partner.id) === String(primaryId), config, theme);
    });

    text(ctx, `© ${config?.botName || 'IsseiMD'}`, W / 2, H - 26, { size: 13, weight: '600', color: 'rgba(226,232,240,0.56)', align: 'center' });

    return canvas.toBuffer ? canvas.toBuffer('image/png') : canvas.encode('png');
}

module.exports = { renderHaremCard };
