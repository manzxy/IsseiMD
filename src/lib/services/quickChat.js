const fs = require('fs');
const path = require('path');
const A = require('../core/aurora');
const {
    registerFonts,
    parseFakeChatInput,
    MAX_BUBBLES,
    MAX_MESSAGE_CHARS,
    MAX_TOTAL_CHARS
} = require('./fakeChat');

const ART_FILE = path.join(__dirname, '..', '..', '..', 'assets', 'issei-art.jpg');
const WIDTH = 720;
const MIN_HEIGHT = 960;
const STATUS_H = 54;
const HEADER_H = 122;
const HEADER_BOTTOM = STATUS_H + HEADER_H;
const DATE_Y = 202;
const CHAT_TOP = 224;
const SIDE_PAD = 18;
const BUBBLE_GAP = 12;
const BUBBLE_PAD_X = 20;
const BUBBLE_PAD_TOP = 12;
const BUBBLE_PAD_BOTTOM = 12;
const LINE_HEIGHT = 36;
const FONT_SIZE = 27;
const INPUT_H = 108;

const SANS = '"FakeChat Sans", "DejaVu Sans", "Noto Color Emoji", sans-serif';
const BOLD = '"FakeChat Bold", "FakeChat Sans", "Noto Color Emoji", sans-serif';

const THEMES = {
    light: {
        bg: '#FFFFFF',
        header: '#F9F9F9',
        headerLine: 'rgba(0,0,0,.12)',
        text: '#000000',
        muted: '#8E8E93',
        incoming: '#E9E9EB',
        incomingText: '#000000',
        outgoing: '#0A84FF',
        outgoingText: '#FFFFFF',
        blue: '#0A84FF',
        bubbleShadow: 'rgba(0,0,0,.10)',
        inputBar: '#F9F9F9',
        input: '#FFFFFF',
        inputBorder: '#C7C7CC',
        inputButton: '#E9E9EB',
        inputPlaceholder: '#8E8E93',
        island: '#000000',
        home: '#000000',
        statusIcon: '#000000'
    },
    dark: {
        bg: '#000000',
        header: '#1C1C1E',
        headerLine: 'rgba(255,255,255,.14)',
        text: '#FFFFFF',
        muted: '#8E8E93',
        incoming: '#26252A',
        incomingText: '#FFFFFF',
        outgoing: '#0A84FF',
        outgoingText: '#FFFFFF',
        blue: '#0A84FF',
        bubbleShadow: 'rgba(0,0,0,.28)',
        inputBar: '#1C1C1E',
        input: '#1C1C1E',
        inputBorder: '#3A3A3C',
        inputButton: '#2C2C2E',
        inputPlaceholder: '#8E8E93',
        island: '#000000',
        home: '#FFFFFF',
        statusIcon: '#FFFFFF'
    }
};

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

function clipText(text, max) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
}

function formatIosTime(totalMinutes) {
    const v = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
    return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
}

function formatChatTime(totalMinutes) {
    const v = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
    return `${String(Math.floor(v / 60)).padStart(2, '0')}.${String(v % 60).padStart(2, '0')}`;
}

function parseQuickChatInput(raw) {
    let input = String(raw ?? '').replace(/\r/g, '').trim();
    if (!input) throw new Error('Teks chat masih kosong.');
    let dark = false;
    const darkRe = /(?:^|\s)--(?:gelap|dark)(?=\s|\||$)/i;
    if (darkRe.test(input)) {
        dark = true;
        input = input.replace(darkRe, ' ');
    }
    const parsed = parseFakeChatInput(input);
    return { ...parsed, dark };
}

function wrapTextLines(ctx, text, maxWidth) {
    const out = [];
    for (const para of String(text ?? '').split('\n')) {
        if (!para.trim()) {
            out.push('');
            continue;
        }
        const words = para.trim().split(/\s+/);
        let cur = '';
        for (const word of words) {
            if (ctx.measureText(word).width > maxWidth) {
                for (const ch of Array.from(word)) {
                    const test = cur ? cur + ch : ch;
                    if (cur && ctx.measureText(test).width > maxWidth) {
                        out.push(cur);
                        cur = ch;
                    } else {
                        cur = test;
                    }
                }
                continue;
            }
            const test = cur ? `${cur} ${word}` : word;
            if (cur && ctx.measureText(test).width > maxWidth) {
                out.push(cur);
                cur = word;
            } else {
                cur = test;
            }
        }
        if (cur) out.push(cur);
    }
    return out.length ? out : [''];
}

function avatarColor(name) {
    const palette = ['#0A84FF', '#34C759', '#FF9500', '#FF375F', '#AF52DE', '#5AC8FA', '#FF2D55'];
    let h = 0;
    for (const ch of String(name || 'T')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return palette[h % palette.length];
}

function initialsOf(name) {
    const words = String(name || 'Teman').trim().split(/\s+/).filter(Boolean);
    const chars = words.slice(0, 2).map((w) => Array.from(w)[0] || '').join('');
    return (chars || 'T').toUpperCase();
}

function drawStatusBar(ctx, T, timeText) {
    ctx.save();
    ctx.fillStyle = T.statusIcon;
    ctx.font = `600 20px ${BOLD}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(timeText, 50, 31);

    ctx.fillStyle = T.island;
    roundRectPath(ctx, 265, 13, 190, 44, 22);
    ctx.fill();
    if (T === THEMES.dark) {
        ctx.strokeStyle = 'rgba(255,255,255,.06)';
        ctx.lineWidth = 1;
        roundRectPath(ctx, 265, 13, 190, 44, 22);
        ctx.stroke();
    }

    ctx.fillStyle = T.statusIcon;
    for (let i = 0; i < 4; i++) {
        const h = 6 + i * 3.5;
        roundRectPath(ctx, 590 + i * 6.4, 38 - h, 4.5, h, 1.4);
        ctx.fill();
    }

    ctx.strokeStyle = T.statusIcon;
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (const r of [5.5, 10, 14.5]) {
        ctx.beginPath();
        ctx.arc(637, 37, r, -Math.PI * 0.76, -Math.PI * 0.24);
        ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(637, 36, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = T.statusIcon;
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, 658, 21, 38, 18, 5);
    ctx.stroke();
    roundRectPath(ctx, 661, 24, 27, 12, 2.5);
    ctx.fill();
    roundRectPath(ctx, 698, 26, 3.5, 8, 1.6);
    ctx.fill();
    ctx.restore();
}

function drawBackChevron(ctx, cx, cy, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + size * 0.32, cy - size * 0.52);
    ctx.lineTo(cx - size * 0.32, cy);
    ctx.lineTo(cx + size * 0.32, cy + size * 0.52);
    ctx.stroke();
    ctx.restore();
}

function drawFaceTimeIcon(ctx, cx, cy, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    roundRectPath(ctx, cx - 17, cy - 11, 25, 22, 5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 10, cy - 4);
    ctx.lineTo(cx + 20, cy - 10);
    ctx.lineTo(cx + 20, cy + 10);
    ctx.lineTo(cx + 10, cy + 4);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
}

function drawPlusCircle(ctx, cx, cy, T) {
    ctx.save();
    ctx.fillStyle = T.inputButton;
    ctx.beginPath();
    ctx.arc(cx, cy, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = T.muted;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy);
    ctx.lineTo(cx + 8, cy);
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx, cy + 8);
    ctx.stroke();
    ctx.restore();
}

function drawWaveform(ctx, cx, cy, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    const hs = [8, 15, 21, 13, 7];
    for (let i = 0; i < hs.length; i++) {
        const x = cx - 12 + i * 6;
        ctx.beginPath();
        ctx.moveTo(x, cy - hs[i] / 2);
        ctx.lineTo(x, cy + hs[i] / 2);
        ctx.stroke();
    }
    ctx.restore();
}

function layoutMessages(ctx, parsed) {
    const maxBubbleW = Math.floor(WIDTH * 0.76);
    const maxTextW = maxBubbleW - BUBBLE_PAD_X * 2;
    ctx.save();
    ctx.font = `400 ${FONT_SIZE}px ${SANS}`;
    const layouts = parsed.messages.map((msg) => {
        const lines = wrapTextLines(ctx, msg.text, maxTextW);
        let textW = 0;
        for (const line of lines) textW = Math.max(textW, ctx.measureText(line).width);
        const w = Math.max(96, Math.min(maxBubbleW, Math.ceil(textW) + BUBBLE_PAD_X * 2));
        const h = BUBBLE_PAD_TOP + lines.length * LINE_HEIGHT - 4 + BUBBLE_PAD_BOTTOM;
        return { side: msg.side, text: msg.text, lines, w, h };
    });
    ctx.restore();
    return layouts;
}

function drawBubbleTail(ctx, x, y, w, h, outgoing, fill) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (outgoing) {
        ctx.moveTo(x + w - 4, y + h - 14);
        ctx.quadraticCurveTo(x + w + 6, y + h - 8, x + w + 8, y + h + 1);
        ctx.quadraticCurveTo(x + w + 2, y + h - 1, x + w - 12, y + h);
    } else {
        ctx.moveTo(x + 4, y + h - 14);
        ctx.quadraticCurveTo(x - 6, y + h - 8, x - 8, y + h + 1);
        ctx.quadraticCurveTo(x - 2, y + h - 1, x + 12, y + h);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

async function renderQuickChat(raw, options = {}) {
    const parsed = parseQuickChatInput(raw);
    registerFonts();
    const L = A.loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang di server.');
    const themeName = parsed.dark ? 'dark' : 'light';
    const T = THEMES[themeName];
    const measuring = A.makeCanvas(WIDTH, 100).ctx;
    const layouts = layoutMessages(measuring, parsed);
    const contentH = layouts.reduce((sum, b) => sum + b.h, 0) + Math.max(0, layouts.length - 1) * BUBBLE_GAP;
    const deliverH = 30;
    const height = Math.max(MIN_HEIGHT, CHAT_TOP + contentH + deliverH + 30 + INPUT_H);
    const { canvas, ctx } = A.makeCanvas(WIDTH, height);

    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, WIDTH, height);
    drawStatusBar(ctx, T, formatIosTime(parsed.startMinutes));

    ctx.fillStyle = T.header;
    ctx.fillRect(0, STATUS_H, WIDTH, HEADER_H);
    ctx.fillStyle = T.headerLine;
    ctx.fillRect(0, HEADER_BOTTOM - 1, WIDTH, 1);

    const headCy = STATUS_H + HEADER_H / 2;
    drawBackChevron(ctx, 34, headCy - 4, 20, T.blue);
    drawFaceTimeIcon(ctx, 676, headCy - 4, T.blue);

    let avatarImg = null;
    const customAvatar = Buffer.isBuffer(options.avatarBuffer) && options.avatarBuffer.length > 0;
    try {
        const avatarBytes = customAvatar ? options.avatarBuffer : (fs.existsSync(ART_FILE) ? fs.readFileSync(ART_FILE) : null);
        if (avatarBytes && avatarBytes.length) avatarImg = await L.loadImage(avatarBytes);
    } catch { avatarImg = null; }

    const avX = WIDTH / 2;
    const avY = headCy - 14;
    ctx.save();
    ctx.beginPath();
    ctx.arc(avX, avY, 27, 0, Math.PI * 2);
    ctx.closePath();
    if (avatarImg) {
        ctx.clip();
        if (customAvatar) ctx.drawImage(avatarImg, avX - 27, avY - 27, 54, 54);
        else ctx.drawImage(avatarImg, 280, 40, 760, 760, avX - 27, avY - 27, 54, 54);
    } else {
        ctx.fillStyle = avatarColor(parsed.title);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 22px ${BOLD}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initialsOf(parsed.title), avX, avY + 1);
    }
    ctx.restore();

    ctx.save();
    ctx.font = `700 21px ${BOLD}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let name = parsed.title;
    while (name.length > 1 && ctx.measureText(name).width > 330) name = name.slice(0, -2) + '…';
    ctx.fillStyle = T.text;
    ctx.fillText(name, WIDTH / 2 - 5, headCy + 28);
    ctx.strokeStyle = T.muted;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const nx = WIDTH / 2 + ctx.measureText(name).width / 2 + 10;
    ctx.beginPath();
    ctx.moveTo(nx, headCy + 23);
    ctx.lineTo(nx + 5, headCy + 28);
    ctx.lineTo(nx, headCy + 33);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = T.muted;
    ctx.font = `400 16px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Hari ini ${formatChatTime(parsed.startMinutes)}`, WIDTH / 2, DATE_Y);
    ctx.restore();

    let y = CHAT_TOP;
    for (const b of layouts) {
        const outgoing = b.side === 'right';
        const x = outgoing ? WIDTH - SIDE_PAD - b.w : SIDE_PAD;
        const fill = outgoing ? T.outgoing : T.incoming;
        const radii = outgoing ? [22, 22, 6, 22] : [22, 22, 22, 6];
        ctx.save();
        ctx.shadowColor = T.bubbleShadow;
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        ctx.fillStyle = fill;
        roundRectPath(ctx, x, y, b.w, b.h, radii);
        ctx.fill();
        ctx.restore();
        drawBubbleTail(ctx, x, y, b.w, b.h, outgoing, fill);

        ctx.save();
        ctx.fillStyle = outgoing ? T.outgoingText : T.incomingText;
        ctx.font = `400 ${FONT_SIZE}px ${SANS}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < b.lines.length; i++) {
            ctx.fillText(b.lines[i], x + BUBBLE_PAD_X, y + BUBBLE_PAD_TOP + LINE_HEIGHT / 2 + i * LINE_HEIGHT);
        }
        ctx.restore();
        y += b.h + BUBBLE_GAP;
    }

    const lastOutgoing = layouts.length && layouts[layouts.length - 1].side === 'right';
    if (lastOutgoing) {
        ctx.save();
        ctx.fillStyle = T.muted;
        ctx.font = `400 15px ${SANS}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText('Terkirim', WIDTH - SIDE_PAD - 2, y + 10);
        ctx.restore();
    }

    const inputY = height - INPUT_H;
    ctx.fillStyle = T.inputBar;
    ctx.fillRect(0, inputY, WIDTH, INPUT_H);
    ctx.fillStyle = T.headerLine;
    ctx.fillRect(0, inputY, WIDTH, 1);

    drawPlusCircle(ctx, 42, inputY + 40, T);
    ctx.save();
    ctx.fillStyle = T.input;
    ctx.strokeStyle = T.inputBorder;
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, 76, inputY + 14, 548, 52, 26);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = T.inputPlaceholder;
    ctx.font = `400 20px ${SANS}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('iMessage', 102, inputY + 40);
    ctx.restore();
    drawWaveform(ctx, 678, inputY + 40, T.blue);

    ctx.save();
    ctx.fillStyle = T.home;
    roundRectPath(ctx, WIDTH / 2 - 135, height - 15, 270, 5, 2.5);
    ctx.fill();
    ctx.restore();

    return {
        buffer: canvas.toBuffer('image/jpeg', 92),
        width: WIDTH,
        height,
        theme: themeName,
        title: parsed.title,
        bubbles: layouts.length
    };
}

function usage(prefix = '.') {
    return (
        `📱 *IPHONE QUICK CHAT (IQC)*\n` +
        `━━━━━━━━━━━━━━\n` +
        `Buat gambar chat ala iPhone / iMessage lewat canvas.\n\n` +
        `*Format:*\n` +
        `\`${prefix}iqc <Nama Kontak> | <kiri>: <pesan> | <kanan>: <pesan>\`\n` +
        `atau tulis per baris (enter):\n` +
        `\`${prefix}iqc Raka\n` +
        `dia: Halo, lagi apa?\n` +
        `aku: Cuma lagi ngopi\n` +
        `dia: Enak dong 😋\`\n\n` +
        `*Label sisi:*\n` +
        `• Kiri: dia, kamu, teman, kiri, masuk\n` +
        `• Kanan: aku, saya, kanan, keluar\n` +
        `• Tanpa label → otomatis gantian kiri/kanan\n` +
        `• Pemisah bubble: garis baru atau \`|\`\n\n` +
        `*Opsi:*\n` +
        `• \`--gelap\` → tema iPhone gelap\n` +
        `• \`--jam 20:15\` → atur jam chat & status bar\n` +
        `• \`--judul Raka\` → set nama kontak manual\n\n` +
        `*Contoh:*\n` +
        `${prefix}iqc Raka | dia: Halo | aku: Hai\n` +
        `${prefix}iqc Raka --gelap --jam 21:30\ndia: udah makan?\naku: belum\n\n` +
        `_Gaya: iPhone Quick Chat (iMessage) dengan avatar artwork Issei, Maksimal ${MAX_BUBBLES} bubble, ${MAX_MESSAGE_CHARS} karakter per bubble, total ${MAX_TOTAL_CHARS} karakter._`
    );
}

module.exports = {
    WIDTH,
    parseQuickChatInput,
    renderQuickChat,
    usage
};
