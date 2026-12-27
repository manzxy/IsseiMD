/**
 * GROUP THEME — preset tampilan grup (foto/banner, nama, deskripsi).
 * Merender banner persegi 640×640 memakai toolkit Aurora yang sama dengan
 * kartu welcome, jadi tidak ada mesin canvas kedua.
 */
'use strict';

const A = require('../core/aurora');

const base = A.THEMES.cool;
const warm = A.THEMES.warm;

const PRESETS = {
    aurora: {
        id: 'aurora', label: 'Aurora', suffix: ' • Aurora',
        description: '{group}\nTema Aurora • dikelola IsseiMD',
        ...base
    },
    sunset: {
        id: 'sunset', label: 'Sunset', suffix: ' • Sunset',
        description: '{group}\nTema Sunset • dikelola IsseiMD',
        ...warm
    },
    cyber: {
        id: 'cyber', label: 'Cyber', suffix: ' • Cyber',
        description: '{group}\nTema Cyber • dikelola IsseiMD',
        bg1: '#07131F', bg2: '#0B2A3A', glow1: 'rgba(34,211,238,0.38)', glow2: 'rgba(16,185,129,0.28)',
        accent1: '#22D3EE', accent2: '#34D399', ring1: '#22D3EE', ring2: '#34D399',
        text: '#ECFEFF', muted: 'rgba(207,250,254,0.68)', line: 'rgba(34,211,238,0.22)', chip: 'rgba(34,211,238,0.10)',
        good: '#4ADE80', warn: '#FBBF24', bad: '#FB7185', status: 'GROUP THEME'
    },
    forest: {
        id: 'forest', label: 'Forest', suffix: ' • Forest',
        description: '{group}\nTema Forest • dikelola IsseiMD',
        bg1: '#071A12', bg2: '#14301F', glow1: 'rgba(74,222,128,0.30)', glow2: 'rgba(250,204,21,0.22)',
        accent1: '#86EFAC', accent2: '#FDE047', ring1: '#4ADE80', ring2: '#FACC15',
        text: '#F0FDF4', muted: 'rgba(220,252,231,0.66)', line: 'rgba(134,239,172,0.20)', chip: 'rgba(134,239,172,0.10)',
        good: '#4ADE80', warn: '#FACC15', bad: '#FB7185', status: 'GROUP THEME'
    },
    ocean: {
        id: 'ocean', label: 'Ocean', suffix: ' • Ocean',
        description: '{group}\nTema Ocean • dikelola IsseiMD',
        bg1: '#041C2C', bg2: '#0B3B5A', glow1: 'rgba(56,189,248,0.34)', glow2: 'rgba(45,212,191,0.24)',
        accent1: '#7DD3FC', accent2: '#5EEAD4', ring1: '#38BDF8', ring2: '#2DD4BF',
        text: '#F0F9FF', muted: 'rgba(224,242,254,0.66)', line: 'rgba(125,211,252,0.20)', chip: 'rgba(125,211,252,0.10)',
        good: '#4ADE80', warn: '#FBBF24', bad: '#FB7185', status: 'GROUP THEME'
    },
    mono: {
        id: 'mono', label: 'Mono', suffix: ' • Mono',
        description: '{group}\nTema Mono • dikelola IsseiMD',
        bg1: '#0B0B0F', bg2: '#1C1C24', glow1: 'rgba(255,255,255,0.16)', glow2: 'rgba(148,163,184,0.18)',
        accent1: '#E2E8F0', accent2: '#94A3B8', ring1: '#E2E8F0', ring2: '#94A3B8',
        text: '#F8FAFC', muted: 'rgba(226,232,240,0.60)', line: 'rgba(255,255,255,0.14)', chip: 'rgba(255,255,255,0.08)',
        good: '#4ADE80', warn: '#FBBF24', bad: '#FB7185', status: 'GROUP THEME'
    }
};

const IDS = Object.keys(PRESETS);

function getTheme(id) {
    const key = String(id || '').toLowerCase();
    return PRESETS[key] || null;
}

function listThemes() {
    return IDS.map((id) => PRESETS[id]);
}

function descriptionOf(theme, groupName) {
    return String(theme?.description || '{group}')
        .replace(/\{group\}/g, String(groupName || 'Grup'))
        .replace(/\{theme\}/g, theme?.label || '');
}

/** Render banner tema 640×640 → PNG Buffer. */
function renderBanner({ name = 'Grup', themeId = 'aurora', memberCount = 0 } = {}) {
    const L = A.loadCanvas();
    if (!L) {
        const err = new Error('Modul canvas belum terpasang');
        err.code = 'NO_CANVAS';
        throw err;
    }
    A.registerFonts();

    const theme = getTheme(themeId) || PRESETS.aurora;
    const W = 640, H = 640;
    const canvas = L.createCanvas(W, H);
    const ctx = canvas.getContext('2d');

    A.background(ctx, W, H, theme);

    // Aksen geometris tipis supaya tidak polos.
    ctx.save();
    ctx.strokeStyle = theme.line;
    ctx.lineWidth = 1;
    for (let i = -2; i < 8; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 120, H);
        ctx.lineTo(i * 120 + 420, 0);
        ctx.stroke();
    }
    ctx.restore();

    A.label(ctx, 'GROUP THEME', 64, 86, theme);

    const title = A.clean(name) || 'Grup';
    const titleLines = A.wrap(ctx, title, W - 128, 52, '700', 2);
    const titleSize = titleLines.length > 1 ? 38 : 52;
    let y = 150;
    for (const line of titleLines) {
        A.text(ctx, line, 64, y, W - 128, titleSize, '700', theme.text);
        y += titleSize + 10;
    }

    A.glass(ctx, 48, 360, W - 96, 220, 34, 'rgba(255,255,255,0.075)', theme);
    A.text(ctx, theme.label.toUpperCase(), 84, 420, 240, 24, '700', theme.accent1);
    A.text(ctx, 'Tema grup aktif', 84, 452, 300, 16, '500', theme.muted);
    A.text(ctx, `${memberCount || 0} anggota`, 84, 500, 260, 18, '600', theme.text);

    const g = ctx.createLinearGradient(84, 0, 84 + 300, 0);
    g.addColorStop(0, theme.accent1);
    g.addColorStop(1, theme.accent2);
    ctx.fillStyle = g;
    A.rounded(ctx, 84, 522, 300, 4, 2);
    ctx.fill();

    A.text(ctx, 'ISSEIMD', W - 84, 552, 220, 18, '700', theme.muted, 'right');

    if (typeof canvas.toBuffer === 'function') return canvas.toBuffer('image/png');
    if (typeof canvas.encode === 'function') return canvas.encode('png');
    throw new Error('Canvas tidak bisa menghasilkan PNG');
}

module.exports = { PRESETS, IDS, getTheme, listThemes, descriptionOf, renderBanner };
