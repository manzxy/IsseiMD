const fs = require('fs');
const path = require('path');
const config = require('../../config');
const A = require('../core/aurora');

const ART_FILE = path.join(__dirname, '..', '..', '..', 'assets', 'issei-art.jpg');

const WIDTH = 720;
const MIN_HEIGHT = 720;
const MAX_BUBBLES = 24;
const MAX_MESSAGE_CHARS = 400;
const MAX_TOTAL_CHARS = 3000;
const MAX_TITLE_CHARS = 36;

const STATUS_H = 48;
const HEADER_Y = STATUS_H;
const HEADER_H = 92;
const HEADER_BOTTOM = HEADER_Y + HEADER_H;
const DATE_Y = 156;
const DATE_H = 32;
const SIDE_PAD = 18;
const CHAT_TOP = 198;
const BUBBLE_GAP = 14;
const BUBBLE_PAD_X = 18;
const BUBBLE_PAD_TOP = 12;
const BUBBLE_PAD_BOTTOM = 12;
const LINE_HEIGHT = 35;
const FONT_SIZE = 26;
const META_GAP = 4;
const META_HEIGHT = 22;
const META_FONT_SIZE = 17;
const INPUT_H = 92;

const FONT_FILES = {
    'FakeChat Sans': [
        '/usr/share/fonts/opentype/urw-base35/NimbusSans-Regular.otf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    ],
    'FakeChat Bold': [
        '/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    ],
    'Noto Color Emoji': ['/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf']
};

const SANS = '"FakeChat Sans", "DejaVu Sans", "Noto Color Emoji", sans-serif';
const BOLD = '"FakeChat Bold", "FakeChat Sans", "Noto Color Emoji", sans-serif';

const RIGHT_LABELS = new Set([
    'aku', 'saya', 'me', 'kanan', 'keluar', 'right', 'out', 'r', 'gue', 'gw', 'pengirim', 'self', 'send', 'kirim'
]);
const LEFT_LABELS = new Set([
    'dia', 'kamu', 'teman', 'kiri', 'masuk', 'left', 'in', 'l', 'other', 'lawan', 'penerima', 'receive', 'terima'
]);

const THEMES = {
    dark: {
        bg: '#0B141A',
        header: '#1F2C34',
        headerText: '#E9EDEF',
        headerLine: 'rgba(233,237,239,.08)',
        muted: '#8696A0',
        doodle: 'rgba(255,255,255,.035)',
        chip: '#182229',
        chipText: '#8696A0',
        incoming: '#202C33',
        outgoing: '#005C4B',
        text: '#E9EDEF',
        meta: 'rgba(233,237,239,.58)',
        check: '#53BDEB',
        bubbleShadow: 'rgba(0,0,0,.3)',
        inputBar: '#1F2C34',
        input: '#2A3942',
        inputPlaceholder: '#8696A0',
        icon: '#E9EDEF',
        inputIcon: '#8696A0',
        divider: 'rgba(0,0,0,.28)'
    },
    light: {
        bg: '#EFEAE2',
        header: '#F0F2F5',
        headerText: '#111B21',
        headerLine: 'rgba(0,0,0,.08)',
        muted: '#667781',
        doodle: 'rgba(0,0,0,.03)',
        chip: '#FFFFFF',
        chipText: '#667781',
        incoming: '#FFFFFF',
        outgoing: '#D9FDD3',
        text: '#111B21',
        meta: 'rgba(17,27,33,.55)',
        check: '#53BDEB',
        bubbleShadow: 'rgba(11,20,26,.08)',
        inputBar: '#F0F2F5',
        input: '#FFFFFF',
        inputPlaceholder: '#667781',
        icon: '#111B21',
        inputIcon: '#54656F',
        divider: 'rgba(0,0,0,.08)'
    }
};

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

function clipText(text, max = MAX_TITLE_CHARS) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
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

function defaultStartTime() {
    try {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: config.timezone || 'Asia/Jakarta',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(new Date());
        const m = parts.match(/(\d{2})[:.](\d{2})/);
        if (m) return { hour: Number(m[1]), minute: Number(m[2]) };
    } catch { /* fallback di bawah */ }
    const now = new Date();
    return { hour: now.getHours(), minute: now.getMinutes() };
}

function formatClockTime(totalMinutes) {
    const v = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
    return `${String(Math.floor(v / 60)).padStart(2, '0')}.${String(v % 60).padStart(2, '0')}`;
}

function parseStartTime(clock) {
    if (!clock) {
        const t = defaultStartTime();
        return t.hour * 60 + t.minute;
    }
    const m = String(clock).match(/^(\d{1,2})[.:](\d{2})$/);
    if (!m) throw new Error('Format jam tidak valid. Contoh: --jam 09.41');
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh > 23 || mm > 59) throw new Error('Format jam tidak valid. Contoh: --jam 09.41');
    return hh * 60 + mm;
}

function parseFakeChatInput(raw) {
    let input = String(raw ?? '').replace(/\r/g, '').trim();
    if (!input) throw new Error('Teks chat masih kosong.');
    if (input.length > MAX_TOTAL_CHARS + 600) {
        throw new Error(`Teks terlalu panjang (maks ${MAX_TOTAL_CHARS} karakter).`);
    }

    let light = false;
    const themeRe = /(?:^|\s)--(?:terang|light)(?=\s|\||$)/i;
    if (themeRe.test(input)) {
        light = true;
        input = input.replace(themeRe, ' ');
    }

    let startClock = '';
    const timeRe = /(?:^|\s)--(?:jam|time)\s+(\d{1,2})[.:](\d{2})(?=\s|\||$)/i;
    const tm = input.match(timeRe);
    if (tm) {
        startClock = `${tm[1]}.${tm[2]}`;
        input = input.replace(timeRe, ' ');
    }

    let title = '';
    const titleRe = /(?:^|\s)--(?:judul|title|nama)(?:=|\s+)([^\n|]+)/i;
    const tmatch = input.match(titleRe);
    if (tmatch) {
        title = tmatch[1].trim();
        input = input.replace(titleRe, ' ');
    }

    const parts = input.split(/\r?\n|\|/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) throw new Error('Teks chat masih kosong.');

    let startIndex = 0;
    const labelRe = /^([^:：=]{1,32})\s*[:：=]\s*([\s\S]+)$/;
    const firstIsLabel = labelRe.test(parts[0]);
    if (!title && !firstIsLabel) {
        title = parts[0];
        startIndex = 1;
    }

    const messages = [];
    let autoSide = 'left';
    let totalChars = 0;

    for (let i = startIndex; i < parts.length; i++) {
        const part = parts[i];
        const match = part.match(labelRe);
        let side;
        let body;
        if (match) {
            const label = match[1].trim();
            body = match[2].trim();
            if (!body) continue;
            const low = label.toLowerCase();
            if (RIGHT_LABELS.has(low)) {
                side = 'right';
            } else {
                side = 'left';
                if (!title && !LEFT_LABELS.has(low)) title = label;
            }
        } else {
            body = part;
            side = autoSide;
            autoSide = side === 'left' ? 'right' : 'left';
        }
        body = body.replace(/\\n/g, '\n').trim();
        if (!body) continue;
        if (body.length > MAX_MESSAGE_CHARS) {
            throw new Error(`Pesan terlalu panjang (maks ${MAX_MESSAGE_CHARS} karakter per bubble).`);
        }
        totalChars += body.length;
        if (totalChars > MAX_TOTAL_CHARS) {
            throw new Error(`Total teks terlalu panjang (maks ${MAX_TOTAL_CHARS} karakter).`);
        }
        messages.push({ side, text: body });
        if (messages.length > MAX_BUBBLES) {
            throw new Error(`Terlalu banyak bubble (maks ${MAX_BUBBLES}).`);
        }
    }

    if (!messages.length) throw new Error('Belum ada pesan. Tambahkan minimal satu bubble.');
    title = clipText(title || 'Teman', MAX_TITLE_CHARS);
    return {
        title,
        messages,
        light,
        startMinutes: parseStartTime(startClock)
    };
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

function drawDoodle(ctx, height, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.3;
    ctx.lineCap = 'round';
    let row = 0;
    for (let gy = 28; gy < height; gy += 74, row++) {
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

function drawBack(ctx, cx, cy, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + size * 0.32, cy - size * 0.52);
    ctx.lineTo(cx - size * 0.32, cy);
    ctx.lineTo(cx + size * 0.32, cy + size * 0.52);
    ctx.stroke();
    ctx.restore();
}

function drawVideoIcon(ctx, cx, cy, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1.15, 1.15);
    ctx.translate(-cx, -cy);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.1;
    ctx.lineJoin = 'round';
    roundRectPath(ctx, cx - 14, cy - 9, 21, 18, 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 8, cy - 3);
    ctx.lineTo(cx + 16, cy - 7);
    ctx.lineTo(cx + 16, cy + 7);
    ctx.lineTo(cx + 8, cy + 3);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
}

function drawPhoneIcon(ctx, cx, cy, color) {
    ctx.save();
    ctx.translate(cx - 17, cy - 17);
    ctx.scale(1.4, 1.4);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(5, 4);
    ctx.lineTo(9, 4);
    ctx.lineTo(11, 9);
    ctx.lineTo(8.5, 10.5);
    ctx.quadraticCurveTo(11, 14, 13.5, 15.5);
    ctx.lineTo(15, 13);
    ctx.lineTo(20, 15);
    ctx.lineTo(20, 19);
    ctx.quadraticCurveTo(20, 21, 18, 21);
    ctx.quadraticCurveTo(4, 19, 3, 6);
    ctx.quadraticCurveTo(3, 4, 5, 4);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
}

function drawDots(ctx, cx, cy, color) {
    ctx.save();
    ctx.fillStyle = color;
    for (const dx of [-11, 0, 11]) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy, 2.7, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function drawChecks(ctx, cx, cy, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.7, size * 0.15);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const s = size / 16;
    for (const dx of [-5 * s, 0]) {
        ctx.beginPath();
        ctx.moveTo(cx + dx - 4 * s, cy);
        ctx.lineTo(cx + dx - 1 * s, cy + 3.2 * s);
        ctx.lineTo(cx + dx + 4.5 * s, cy - 3.5 * s);
        ctx.stroke();
    }
    ctx.restore();
}

function drawPlus(ctx, cx, cy, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy);
    ctx.lineTo(cx + 11, cy);
    ctx.moveTo(cx, cy - 11);
    ctx.lineTo(cx, cy + 11);
    ctx.stroke();
    ctx.restore();
}

function drawCamera(ctx, cx, cy, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.1;
    roundRectPath(ctx, cx - 14, cy - 9, 28, 20, 5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + 1, 5.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy - 9);
    ctx.lineTo(cx - 3, cy - 13);
    ctx.lineTo(cx + 4, cy - 13);
    ctx.lineTo(cx + 6, cy - 9);
    ctx.stroke();
    ctx.restore();
}

function drawStatusIcons(ctx, color) {
    ctx.save();
    ctx.fillStyle = color;
    for (let i = 0; i < 4; i++) {
        const h = 5 + i * 3.2;
        roundRectPath(ctx, 588 + i * 6, 32 - h, 4.2, h, 1.4);
        ctx.fill();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    for (const r of [5, 9, 13]) {
        ctx.beginPath();
        ctx.arc(630, 31, r, -Math.PI * 0.76, -Math.PI * 0.24);
        ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(630, 30, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7;
    roundRectPath(ctx, 654, 18, 35, 16, 4);
    ctx.stroke();
    roundRectPath(ctx, 656.5, 20.5, 22, 11, 2);
    ctx.fill();
    roundRectPath(ctx, 691, 22.5, 3.5, 7, 1.5);
    ctx.fill();
    ctx.restore();
}

function avatarColor(name) {
    const palette = ['#25D366', '#34B7F1', '#FF7A59', '#A78BFA', '#F472B6', '#F59E0B', '#14B8A6'];
    let h = 0;
    for (const ch of String(name || 'T')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return palette[h % palette.length];
}

function initialsOf(name) {
    const words = String(name || 'Teman').trim().split(/\s+/).filter(Boolean);
    const chars = words.slice(0, 2).map((w) => Array.from(w)[0] || '').join('');
    return (chars || 'T').toUpperCase();
}

function layoutMessages(ctx, parsed) {
    const maxBubbleW = Math.floor(WIDTH * 0.78);
    const maxTextW = maxBubbleW - BUBBLE_PAD_X * 2;
    ctx.save();
    ctx.font = `400 ${FONT_SIZE}px ${SANS}`;
    const layouts = parsed.messages.map((msg, i) => {
        const lines = wrapTextLines(ctx, msg.text, maxTextW);
        let textW = 0;
        for (const line of lines) textW = Math.max(textW, ctx.measureText(line).width);
        const outgoing = msg.side === 'right';
        const minW = outgoing ? 174 : 158;
        const w = Math.max(minW, Math.min(maxBubbleW, Math.ceil(textW) + BUBBLE_PAD_X * 2));
        const h = BUBBLE_PAD_TOP + lines.length * LINE_HEIGHT + META_GAP + META_HEIGHT + BUBBLE_PAD_BOTTOM;
        return {
            side: msg.side,
            text: msg.text,
            lines,
            w,
            h,
            time: formatClockTime(parsed.startMinutes + i)
        };
    });
    ctx.restore();
    return layouts;
}

function drawBubbleTail(ctx, x, y, w, h, outgoing, fill) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    if (outgoing) {
        ctx.moveTo(x + w - 3, y + h - 14);
        ctx.quadraticCurveTo(x + w + 7, y + h - 7, x + w + 8, y + h + 3);
        ctx.quadraticCurveTo(x + w + 2, y + h + 1, x + w - 10, y + h);
    } else {
        ctx.moveTo(x + 3, y + h - 14);
        ctx.quadraticCurveTo(x - 7, y + h - 7, x - 8, y + h + 3);
        ctx.quadraticCurveTo(x - 2, y + h + 1, x + 10, y + h);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

async function renderFakeChat(raw, options = {}) {
    const parsed = parseFakeChatInput(raw);
    registerFonts();
    const L = A.loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang di server.');
    const themeName = parsed.light ? 'light' : 'dark';
    const T = THEMES[themeName];
    const measuring = A.makeCanvas(WIDTH, 100).ctx;
    const layouts = layoutMessages(measuring, parsed);
    const contentH = layouts.reduce((sum, b) => sum + b.h, 0) + Math.max(0, layouts.length - 1) * BUBBLE_GAP;
    const height = Math.max(MIN_HEIGHT, CHAT_TOP + contentH + 26 + INPUT_H);
    const { canvas, ctx } = A.makeCanvas(WIDTH, height);

    let avatarImg = null;
    const customAvatar = Buffer.isBuffer(options.avatarBuffer) && options.avatarBuffer.length > 0;
    try {
        const avatarBytes = customAvatar ? options.avatarBuffer : (fs.existsSync(ART_FILE) ? fs.readFileSync(ART_FILE) : null);
        if (avatarBytes && avatarBytes.length) avatarImg = await L.loadImage(avatarBytes);
    } catch { avatarImg = null; }

    ctx.fillStyle = T.bg;
    ctx.fillRect(0, 0, WIDTH, height);
    drawDoodle(ctx, height, T.doodle);

    drawTextTo(ctx, layouts[0]?.time || formatClockTime(parsed.startMinutes), 30, 27, {
        font: `600 19px ${BOLD}`, color: T.headerText, baseline: 'middle'
    });
    drawStatusIcons(ctx, T.headerText);

    ctx.fillStyle = T.header;
    ctx.fillRect(0, HEADER_Y, WIDTH, HEADER_H);
    ctx.fillStyle = T.headerLine;
    ctx.fillRect(0, HEADER_BOTTOM - 1, WIDTH, 1);

    const headCy = HEADER_Y + HEADER_H / 2;
    drawBack(ctx, 32, headCy, 18, T.headerText);

    const avX = 84;
    const avY = headCy;
    ctx.save();
    ctx.beginPath();
    ctx.arc(avX, avY, 30, 0, Math.PI * 2);
    ctx.closePath();
    if (avatarImg) {
        ctx.clip();
        if (customAvatar) ctx.drawImage(avatarImg, avX - 30, avY - 30, 60, 60);
        else ctx.drawImage(avatarImg, 280, 40, 760, 760, avX - 30, avY - 30, 60, 60);
    } else {
        ctx.fillStyle = avatarColor(parsed.title);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 24px ${BOLD}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initialsOf(parsed.title), avX, avY + 1);
    }
    ctx.restore();

    ctx.font = `700 28px ${BOLD}`;
    let name = parsed.title;
    while (name.length > 1 && ctx.measureText(name).width > 370) name = name.slice(0, -2) + '…';
    drawTextTo(ctx, name, 128, headCy - 11, { font: `700 28px ${BOLD}`, color: T.headerText, baseline: 'middle' });
    drawTextTo(ctx, 'online', 128, headCy + 18, { font: `400 18px ${SANS}`, color: T.muted, baseline: 'middle' });
    drawVideoIcon(ctx, 598, headCy, T.headerText);
    drawPhoneIcon(ctx, 654, headCy, T.headerText);
    drawDots(ctx, 700, headCy, T.headerText);

    ctx.save();
    ctx.font = `700 16px ${BOLD}`;
    const chipW = Math.ceil(ctx.measureText('HARI INI').width) + 32;
    ctx.fillStyle = T.chip;
    roundRectPath(ctx, WIDTH / 2 - chipW / 2, DATE_Y, chipW, DATE_H, 9);
    ctx.fill();
    ctx.restore();
    drawTextTo(ctx, 'HARI INI', WIDTH / 2, DATE_Y + DATE_H / 2, {
        font: `700 16px ${BOLD}`, color: T.chipText, align: 'center', baseline: 'middle'
    });

    let y = CHAT_TOP;
    for (const b of layouts) {
        const outgoing = b.side === 'right';
        const x = outgoing ? WIDTH - SIDE_PAD - b.w : SIDE_PAD;
        const radii = outgoing ? [14, 14, 3, 14] : [14, 14, 14, 3];
        const fill = outgoing ? T.outgoing : T.incoming;

        ctx.save();
        ctx.shadowColor = T.bubbleShadow;
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;
        ctx.fillStyle = fill;
        roundRectPath(ctx, x, y, b.w, b.h, radii);
        ctx.fill();
        ctx.restore();
        drawBubbleTail(ctx, x, y, b.w, b.h, outgoing, fill);

        ctx.save();
        ctx.fillStyle = T.text;
        ctx.font = `400 ${FONT_SIZE}px ${SANS}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < b.lines.length; i++) {
            ctx.fillText(b.lines[i], x + BUBBLE_PAD_X, y + BUBBLE_PAD_TOP + LINE_HEIGHT / 2 + i * LINE_HEIGHT);
        }
        ctx.font = `400 ${META_FONT_SIZE}px ${SANS}`;
        ctx.fillStyle = T.meta;
        ctx.textAlign = 'right';
        ctx.fillText(b.time, x + b.w - (outgoing ? 38 : 15), y + b.h - 17);
        ctx.restore();
        if (outgoing) drawChecks(ctx, x + b.w - 20, y + b.h - 18, 17, T.check);

        y += b.h + BUBBLE_GAP;
    }

    const inputY = height - INPUT_H;
    ctx.fillStyle = T.inputBar;
    ctx.fillRect(0, inputY, WIDTH, INPUT_H);
    ctx.fillStyle = T.divider;
    ctx.fillRect(0, inputY, WIDTH, 1);
    drawPlus(ctx, 40, inputY + 46, T.inputIcon);
    ctx.fillStyle = T.input;
    roundRectPath(ctx, 74, inputY + 18, 560, 56, 28);
    ctx.fill();
    drawTextTo(ctx, 'Ketik pesan', 100, inputY + 46, {
        font: `400 20px ${SANS}`, color: T.inputPlaceholder, baseline: 'middle'
    });
    drawCamera(ctx, 682, inputY + 46, T.inputIcon);

    const buffer = canvas.toBuffer('image/jpeg', 92);
    return {
        buffer,
        width: WIDTH,
        height,
        theme: themeName,
        title: parsed.title,
        bubbles: layouts.length
    };
}

function drawTextTo(ctx, text, x, y, { font, color, align = 'left', baseline = 'alphabetic' }) {
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(String(text), x, y);
    ctx.restore();
}

function usage(prefix = '.') {
    return (
        `📱 *FAKE CHAT WHATSAPP*\n` +
        `━━━━━━━━━━━━━━\n` +
        `Buat gambar chat WhatsApp palsu lewat canvas.\n\n` +
        `*Format:*\n` +
        `\`${prefix}fakechat <Nama Kontak> | <kiri>: <pesan> | <kanan>: <pesan>\`\n` +
        `atau tulis per baris (enter):\n` +
        `\`${prefix}fakechat Raka\n` +
        `dia: Halo, lagi apa?\n` +
        `aku: Cuma lagi ngopi\n` +
        `dia: Enak dong 😋\`\n\n` +
        `*Label sisi:*\n` +
        `• Kiri: dia, kamu, teman, kiri, masuk\n` +
        `• Kanan: aku, saya, kanan, keluar\n` +
        `• Tanpa label → otomatis gantian kiri/kanan\n` +
        `• Pemisah bubble: garis baru atau \`|\`\n\n` +
        `*Opsi:*\n` +
        `• \`--terang\` → tema WhatsApp terang\n` +
        `• \`--jam 09.41\` → atur waktu awal bubble\n` +
        `• \`--judul Raka\` → set nama kontak manual\n\n` +
        `*Contoh:*\n` +
        `${prefix}fakechat Raka | dia: Halo | aku: Hai\n` +
        `${prefix}fakechat Raka --terang --jam 20:15\ndia: udah makan?\naku: belum\n\n` +
        `_Maksimal ${MAX_BUBBLES} bubble, ${MAX_MESSAGE_CHARS} karakter per bubble, total ${MAX_TOTAL_CHARS} karakter._`
    );
}

module.exports = {
    WIDTH,
    MAX_BUBBLES,
    MAX_MESSAGE_CHARS,
    MAX_TOTAL_CHARS,
    registerFonts,
    parseFakeChatInput,
    renderFakeChat,
    usage
};
