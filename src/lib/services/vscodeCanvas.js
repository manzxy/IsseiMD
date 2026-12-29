const fs = require('fs');
const A = require('../core/aurora');

const WIDTH = 720;
const HEIGHT = 1280;
const MIN_HEIGHT = HEIGHT;
const WIN_X = 0;
const WIN_Y = 0;
const WIN_W = WIDTH;
const WIN_H = HEIGHT;
const TITLE_H = 46;
const TABS_H = 42;
const CRUMB_H = 34;
const HEADER_H = TITLE_H + TABS_H + CRUMB_H;
const EDITOR_TOP = HEADER_H;
const EDITOR_X = 0;
const EDITOR_RIGHT = WIDTH;
const ACTIVITY_W = 0;
const GUTTER_X = 64;
const TEXT_X = 98;
const BASE_FONT = 27;
const FONT_SIZE = BASE_FONT;
const LINE_H = 48;
const CODE_TOP = HEADER_H + 92;
const MAX_LINE_W = 588;
const WRAP_BASE_WIDTH = 500;
const TERMINAL_H = 292;
const STATUS_H = 28;
const STATUS_Y = HEIGHT - STATUS_H;
const MIN_ZOOM = 0.62;
const MAX_ZOOM = 1.95;
const TARGET_Y = 472;
const MAX_LINES = 10;
const MAX_LINE_CHARS = 130;
const MAX_TOTAL_CHARS = 1200;

const FONT_FILES = {
    'VCC Sans': [
        '/usr/share/fonts/opentype/urw-base35/NimbusSans-Regular.otf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
    ],
    'VCC Bold': [
        '/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    ],
    'VCC Mono': [
        '/usr/share/fonts/opentype/urw-base35/NimbusMonoPS-Regular.otf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
    ],
    'VCC Mono Bold': [
        '/usr/share/fonts/opentype/urw-base35/NimbusMonoPS-Bold.otf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
    ],
    'Noto Color Emoji': ['/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf']
};

const SANS = '"VCC Sans", "DejaVu Sans", "Noto Color Emoji", sans-serif';
const BOLD = '"VCC Bold", "VCC Sans", "DejaVu Sans", "Noto Color Emoji", sans-serif';
const MONO = '"VCC Mono", "DejaVu Sans Mono", "Noto Color Emoji", monospace';
const MONO_BOLD = '"VCC Mono Bold", "VCC Mono", "DejaVu Sans Mono", "Noto Color Emoji", monospace';

const COL = {
    bg0: '#07050A',
    bg1: '#0D0711',
    bg2: '#180A17',
    panel: '#0D0812',
    panel2: '#120A16',
    line: 'rgba(255,255,255,.065)',
    faint: 'rgba(255,255,255,.035)',
    white: '#F7ECF5',
    soft: '#C9B9D2',
    muted: '#8B7A97',
    dim: '#65566F',
    pink: '#FF5C93',
    pinkSoft: '#FF8AB0',
    purple: '#C49BFF',
    cyan: '#79E1E1',
    amber: '#FFD166',
    blue: '#8DB8FF',
    orange: '#FFB07A',
    green: '#77E0A7',
    red: '#FF5470',
    punct: '#A99DB8',
    keyword: '#C7A6F5',
    fn: '#84B6FF',
    string: '#A8D5A2',
    number: '#F2C879',
    variable: '#E9E4F0',
    property: '#E7D3A8',
    operator: '#9FC9E8',
    comment: '#71667D'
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

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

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

function text(ctx, str, x, y, opts = {}) {
    if (str === null || str === undefined || str === '') return;
    const {
        size = 12,
        family = SANS,
        weight = 500,
        color = COL.soft,
        align = 'left',
        baseline = 'middle',
        alpha = 1,
        glow = 0,
        glowColor = null
    } = opts;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    if (glow > 0) {
        ctx.shadowColor = glowColor || color;
        ctx.shadowBlur = glow;
    }
    ctx.fillText(String(str), x, y);
    ctx.restore();
}

function takeTextOption(input, names) {
    const re = new RegExp(`(?:^|\\s)--(?:${names})(?:=|\\s+)([^\\n|]+?)(?=\\s+--[a-z-]+(?:=|\\s)|\\s*[\\n|]|$)`, 'i');
    const m = input.match(re);
    if (!m) return { value: '', rest: input };
    return { value: m[1].trim(), rest: input.replace(m[0], ' ') };
}

function parseVscodeInput(raw) {
    let input = String(raw ?? '').replace(/\r/g, '').trim();
    if (!input) throw new Error('Teks lirik masih kosong.');
    const titleOpt = takeTextOption(input, 'judul|title|lagu');
    const title = titleOpt.value;
    input = titleOpt.rest;
    const artistOpt = takeTextOption(input, 'artis|artist|penyanyi');
    const artist = artistOpt.value;
    input = artistOpt.rest;
    const parts = input.split(/\r?\n|\|/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) throw new Error('Belum ada baris lirik.');
    if (parts.length > MAX_LINES) throw new Error(`Maksimal ${MAX_LINES} baris lirik.`);
    let total = 0;
    const lines = parts.map((part) => {
        const s = part.replace(/\s+/g, ' ').trim();
        if (s.length > MAX_LINE_CHARS) {
            throw new Error(`Baris terlalu panjang (maks ${MAX_LINE_CHARS} karakter).`);
        }
        total += s.length;
        return s;
    });
    if (total > MAX_TOTAL_CHARS) {
        throw new Error(`Total lirik terlalu panjang (maks ${MAX_TOTAL_CHARS} karakter).`);
    }
    return { title: title || 'Untitled', artist: artist || 'Unknown Artist', lines };
}

function cleanWord(word) {
    return String(word || '')
        .replace(/^[^\p{L}\p{N}_$]+|[^\p{L}\p{N}_$]+$/gu, '');
}

function splitLyricWords(line) {
    return String(line || '')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ')
        .map(cleanWord)
        .filter(Boolean);
}

function toCamel(value) {
    const parts = String(value || '')
        .normalize('NFKD')
        .replace(/[^\p{L}\p{N}\s_$]+/gu, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (!parts.length) return 'lagu';
    let out = parts.map((part, i) => {
        const cleaned = part.replace(/[^\p{L}\p{N}_$]/gu, '');
        if (!cleaned) return '';
        if (i === 0) return cleaned.charAt(0).toLowerCase() + cleaned.slice(1);
        return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    }).join('');
    if (!out) return 'lagu';
    if (/^[0-9]/.test(out)) out = `lagu${out}`;
    return out.slice(0, 44);
}

const tok = (textValue, color, pill = null, word = null, part = null) => ({ text: textValue, color, pill, word, part });

const JS_KEYWORDS = new Set([
    'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'of', 'in',
    'async', 'await', 'new', 'true', 'false', 'null', 'undefined', 'typeof', 'class', 'from', 'import', 'export'
]);
const JS_BUILTINS = new Set(['console', 'Math', 'Object', 'Array', 'String', 'Number', 'Boolean', 'JSON', 'Promise']);
const CODE_TOKEN_RE = /(\/\/.*$)|(`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_$][\w$]*\b)|(\s+)|([^\s])/gu;

function tokenizeCode(source) {
    const text = String(source ?? '');
    const matches = [];
    CODE_TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = CODE_TOKEN_RE.exec(text))) {
        matches.push({ index: m.index, text: m[0], comment: m[1], string: m[2], number: m[3], ident: m[4], space: m[5] });
    }
    const out = [];
    const prevNonSpace = (i) => {
        for (let k = i - 1; k >= 0; k--) if (matches[k].text.trim()) return matches[k];
        return null;
    };
    const nextNonSpace = (i) => {
        for (let k = i + 1; k < matches.length; k++) if (matches[k].text.trim()) return matches[k];
        return null;
    };
    matches.forEach((item, i) => {
        let color = COL.variable;
        if (item.comment) color = COL.comment;
        else if (item.string) color = COL.string;
        else if (item.number) color = COL.number;
        else if (item.ident) {
            const word = item.ident;
            const next = nextNonSpace(i);
            const prev = prevNonSpace(i);
            if (JS_KEYWORDS.has(word)) color = COL.keyword;
            else if (JS_BUILTINS.has(word)) color = COL.fn;
            else if (next && next.text === '(') color = COL.fn;
            else if (prev && prev.text === '.') color = COL.property;
            else if (/^[A-Z]/.test(word)) color = COL.fn;
            else color = COL.variable;
        } else if (item.space) color = COL.variable;
        else if ('{}()[];,.'.includes(item.text)) color = item.text === '.' ? COL.punct : COL.punct;
        else color = COL.operator;
        out.push(tok(item.text, color));
    });
    return out;
}

function lyricStringTokens(line) {
    const out = [];
    let wordIndex = 0;
    const re = /\S+|\s+/gu;
    let m;
    while ((m = re.exec(String(line ?? '')))) {
        const part = m[0];
        if (/^\s+$/u.test(part)) {
            out.push(tok(part, COL.string));
            continue;
        }
        const chars = Array.from(part);
        let a = 0;
        let b = chars.length;
        while (a < b && !/[\p{L}\p{N}_$]/u.test(chars[a])) a++;
        while (b > a && !/[\p{L}\p{N}_$]/u.test(chars[b - 1])) b--;
        if (a === b) {
            out.push(tok(part, COL.string));
            continue;
        }
        const lead = chars.slice(0, a).join('');
        const word = chars.slice(a, b).join('');
        const trail = chars.slice(b).join('');
        out.push(tok(lead + word, COL.string, null, wordIndex++));
        if (trail) out.push(tok(trail, COL.string));
    }
    return out;
}

function lyricCodeTokens(prefix, text, suffix) {
    return [
        ...tokenizeCode(prefix).map((t) => ({ ...t, part: 'before' })),
        tok('"', COL.string, null, null, 'before'),
        ...lyricStringTokens(text).map((t) => ({ ...t, part: 'lyric' })),
        tok('"', COL.string, null, null, 'after'),
        ...tokenizeCode(suffix).map((t) => ({ ...t, part: 'after' }))
    ];
}

function buildCodeRows(camelTitle, lyricLines, originalTitle = '') {
    const rows = [];
    const n = lyricLines.length;
    const code = (text, extra = {}) => {
        rows.push({ kind: 'code', indent: 0, tokens: tokenizeCode(text), ...extra });
    };
    const lyric = (lyricIndex, prefix, suffix) => {
        const text = String(lyricLines[lyricIndex] ?? '');
        const escaped = text.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        rows.push({
            kind: 'lyric',
            lyricIndex,
            lyricText: text,
            indent: 0,
            wrapIndentChars: 4,
            tokens: lyricCodeTokens(prefix, escaped, suffix)
        });
    };
    rows.push({
        kind: 'header',
        indent: 0,
        tokens: tokenizeCode(`const judul = ${JSON.stringify(String(originalTitle || camelTitle || 'Lagu'))};`)
    });
    code('const rapikan = (s) => s.trim().replace(/\\s+/g, " ");');
    code('const pecah = (s) => rapikan(s).split(" ").filter(Boolean);');
    code('const segmen = (s, n, akhir = false) => ({');
    code('  urutan: n, teks: rapikan(s), kata: pecah(s), akhir');
    code('});');
    if (n > 0) {
        code('function bagianAwal() {');
        lyric(0, '  return segmen(', `, 1${n === 1 ? ', true' : ''});`);
        code('}');
    }
    if (n > 2) {
        code('function bagianInti() {');
        code('  return [');
        for (let i = 1; i <= n - 2; i++) {
            lyric(i, '    ', i < n - 2 ? ',' : '');
        }
        code('  ].map((s, i) => segmen(s, i + 2));');
        code('}');
    }
    if (n > 1) {
        code('function bagianAkhir() {');
        lyric(n - 1, '  return segmen(', `, ${n}, true);`);
        code('}');
    }
    code('function rangkai() {');
    code('  return [');
    code('    bagianAwal(),');
    if (n > 2) code('    ...bagianInti(),');
    if (n > 1) code('    bagianAkhir(),');
    code('  ].sort((a, b) => a.urutan - b.urutan);');
    code('}');
    if (n === 0) {
        code('console.log(`Judul: ${judul}`);');
    } else {
        code('console.log(`Judul: ${judul}`);');
        code('for (const bagian of rangkai()) {');
        code('  console.log(`${bagian.urutan}. ${bagian.teks}`);');
        code('}');
    }
    rows.push({
        kind: 'close',
        indent: 0,
        tokens: tokenizeCode(n > 0 ? '// selesai' : '')
    });
    return rows;
}
function truncateChars(str, max) {
    const arr = Array.from(String(str || '').replace(/\s+/g, ' ').trim());
    if (arr.length <= max) return arr.join('');
    return `${arr.slice(0, Math.max(1, max - 1)).join('').trimEnd()}…`;
}

function buildDiagnostics(layout) {
    const groups = layout.lyricGroups || [];
    const n = groups.length;
    let plan = [];
    if (n >= 4) {
        plan = [
            [0.33, 'error', 'tak tertangani'],
            [0.66, 'warn', 'belum selesai'],
            [0.92, 'error', 'tak terdefinisi']
        ];
    } else if (n === 3) {
        plan = [[0, 'error', 'tak tertangani'], [1, 'warn', 'belum selesai']];
    } else if (n === 2) {
        plan = [[0, 'warn', 'belum selesai']];
    } else if (n === 1) {
        plan = [[0, 'warn', 'belum selesai']];
    }
    const used = new Set();
    const diags = [];
    for (const [f, severity, suffix] of plan) {
        let idx = n >= 4 ? Math.min(n - 1, Math.floor(n * f)) : Math.round(f * (n - 1));
        while (used.has(idx) && idx < n - 1) idx += 1;
        while (used.has(idx) && idx > 0) idx -= 1;
        if (used.has(idx)) continue;
        used.add(idx);
        const group = groups[idx];
        if (!group) continue;
        const partRows = group.rows.map((rowIndex) => layout.rows[rowIndex]);
        const firstRow = partRows[0];
        const lastRow = partRows[partRows.length - 1];
        if (!firstRow || !lastRow) continue;
        const snippet = truncateChars(firstRow.lyricText || firstRow.plain || 'lirik', 30);
        const diag = {
            id: diags.length,
            line: idx,
            codeLine: lastRow.index,
            rowIndex: firstRow.lineNo || (firstRow.index + 1),
            severity,
            suffix,
            badge: suffix,
            message: `${snippet} (${suffix})`
        };
        lastRow.diag = diag;
        diags.push(diag);
    }
    layout.diagnostics = diags;
    return diags;
}
function measureTokenLayout(measureCtx, tokens, fontSize) {
    const padX = Math.max(1.5, fontSize * 0.14);
    const items = [];
    let x = 0;
    measureCtx.save();
    measureCtx.font = `700 ${fontSize}px ${MONO_BOLD}`;
    for (const token of tokens) {
        const width = measureCtx.measureText(token.text).width;
        const advance = width + (token.pill ? padX * 2 : 0);
        items.push({
            x,
            textX: x + (token.pill ? padX : 0),
            width,
            advance,
            padX
        });
        x += advance;
    }
    measureCtx.restore();
    return { items, totalWidth: x };
}

function makeVisualRow(measureCtx, row, raw, chunk, partIndex, partCount) {
    const indentX = Number.isFinite(chunk.indentX) ? chunk.indentX : raw.indentX;
    const visual = {
        kind: raw.kind,
        lyricIndex: raw.lyricIndex,
        lyricText: raw.lyricText,
        indent: raw.indent,
        indentX,
        baseCharW: raw.baseCharW,
        continuation: partIndex > 0,
        partIndex,
        partCount,
        lyricPlainStart: chunk.plainStart,
        lyricPlainLength: raw.plain.length,
        tokens: chunk.tokens
    };
    if (raw.kind === 'lyric') {
        let cursor = 0;
        let rowStart = null;
        let rowCount = 0;
        let afterCount = 0;
        for (const token of visual.tokens) {
            const len = token.text.length;
            if (token.part === 'lyric') {
                if (rowStart === null) rowStart = cursor;
                rowCount += len;
            } else if (token.part === 'after') {
                afterCount += len;
            }
            cursor += len;
        }
        visual.lyricRowStart = rowStart === null ? 0 : rowStart;
        visual.lyricRowCount = rowCount;
        visual.afterCount = afterCount;
        visual.lyricAbsStart = chunk.plainStart + visual.lyricRowStart;
    }
    visual.plain = visual.tokens.map((t) => t.text).join('');
    visual.flat = visual.plain;
    const measured = measureTokenLayout(measureCtx, visual.tokens, BASE_FONT);
    visual.tokenLayout = measured.items;
    visual.baseWidth = visual.indentX + measured.totalWidth;
    visual.maxZoom = clamp(MAX_LINE_W / Math.max(1, visual.baseWidth), MIN_ZOOM, MAX_ZOOM);
    const words = [];
    let localCursor = 0;
    visual.tokens.forEach((token, tokenIndex) => {
        const item = measured.items[tokenIndex];
        if (typeof token.word === 'number') {
            words.push({
                index: token.word,
                tokenIndex,
                text: token.text,
                plainStart: localCursor,
                plainEnd: localCursor + token.text.length,
                lyricPlainStart: chunk.plainStart + localCursor,
                lyricPlainEnd: chunk.plainStart + localCursor + token.text.length,
                startX: visual.indentX + item.x,
                endX: visual.indentX + item.x + item.advance,
                centerX: visual.indentX + item.textX + item.width / 2,
                width: item.width
            });
        }
        localCursor += token.text.length;
    });
    visual.words = words.sort((a, b) => a.index - b.index);
    return visual;
}

function buildVisualRows(measureCtx, rawRows, charW) {
    const out = [];
    for (const raw of rawRows) {
        raw.indentX = raw.indent * charW * 0.5;
        raw.baseCharW = charW;
        raw.plain = raw.tokens.map((t) => t.text).join('');
        if (raw.kind !== 'lyric') {
            out.push(makeVisualRow(measureCtx, raw, raw, {
                tokens: raw.tokens,
                plainStart: 0
            }, 0, 1));
            continue;
        }
        const metrics = measureTokenLayout(measureCtx, raw.tokens, BASE_FONT);
        const tokenPlainStart = [];
        let cursor = 0;
        for (const token of raw.tokens) {
            tokenPlainStart.push(cursor);
            cursor += token.text.length;
        }
        const wrapChars = raw.wrapIndentChars || 4;
        const wrapIndentPx = wrapChars * charW;
        const budget = Math.max(170, WRAP_BASE_WIDTH - Math.max(raw.indentX, wrapIndentPx));
        const chunks = [];
        let chunkTokens = [];
        let chunkWidth = 0;
        let chunkPlainStart = 0;
        const flush = () => {
            if (!chunkTokens.length) return;
            chunks.push({ tokens: chunkTokens, width: chunkWidth, plainStart: chunkPlainStart });
            chunkTokens = [];
            chunkWidth = 0;
        };
        raw.tokens.forEach((token, tokenIndex) => {
            const advance = metrics.items[tokenIndex].advance;
            const isWord = typeof token.word === 'number';
            if (chunkTokens.length && isWord && chunkWidth + advance > budget) flush();
            if (!chunkTokens.length) chunkPlainStart = tokenPlainStart[tokenIndex];
            chunkTokens.push(token);
            chunkWidth += advance;
        });
        flush();
        if (!chunks.length) chunks.push({ tokens: [], width: 0, plainStart: 0 });
        chunks.forEach((chunk, chunkIndex) => {
            if (chunkIndex > 0) chunk.indentX = wrapIndentPx;
            out.push(makeVisualRow(measureCtx, raw, raw, chunk, chunkIndex, chunks.length));
        });
    }
    return out;
}
function buildVscodeLayout(measureCtx, lyricLines, title = 'lagu') {
    const lines = (Array.isArray(lyricLines) ? lyricLines : []).map((s) => String(s ?? ''));
    const camelTitle = toCamel(title || 'lagu');
    const rawRows = buildCodeRows(camelTitle, lines, title);
    measureCtx.save();
    measureCtx.font = `700 ${BASE_FONT}px ${MONO_BOLD}`;
    const charW = measureCtx.measureText('M').width;
    const rows = buildVisualRows(measureCtx, rawRows, charW);
    measureCtx.restore();
    let sourceLine = 0;
    rows.forEach((row) => {
        if (!row.continuation) sourceLine += 1;
        row.lineNo = sourceLine;
    });
    const groupMap = new Map();
    rows.forEach((row, index) => {
        row.index = index;
        row.y = CODE_TOP + index * LINE_H;
        row.yFirst = row.y;
        if (row.kind !== 'lyric') return;
        let group = groupMap.get(row.lyricIndex);
        if (!group) {
            group = {
                lineIndex: row.lyricIndex,
                rows: [],
                words: [],
                totalPlain: row.lyricPlainLength || row.plain.length,
                lyricStartAbs: Number.isFinite(row.lyricAbsStart) ? row.lyricAbsStart : 0,
                lyricChars: 0,
                baseWidth: 0
            };
            groupMap.set(row.lyricIndex, group);
        }
        group.rows.push(index);
        group.lyricChars += row.lyricRowCount || 0;
        if (row.baseWidth > group.baseWidth) group.baseWidth = row.baseWidth;
        for (const word of row.words) {
            word.rowIndex = index;
            group.words.push(word);
        }
    });
    const lyricGroups = [...groupMap.values()].sort((a, b) => a.lineIndex - b.lineIndex);
    for (const group of lyricGroups) {
        group.words.sort((a, b) => a.index - b.index);
        for (const rowIndex of group.rows) {
            const row = rows[rowIndex];
            row.lyricGroupStart = Math.max(0, (row.lyricAbsStart || 0) - group.lyricStartAbs);
            row.lyricGroupEnd = row.lyricGroupStart + (row.lyricRowCount || 0);
        }
        for (const word of group.words) {
            word.lyricOffset = Math.max(0, word.lyricPlainStart - group.lyricStartAbs);
            word.lyricEndOffset = Math.max(0, word.lyricPlainEnd - group.lyricStartAbs);
        }
    }
    const layout = {
        camelTitle,
        lyricCount: lines.length,
        totalLines: rows.length,
        sourceLineCount: sourceLine,
        rows,
        lyricGroups,
        lineHeight: LINE_H,
        codeTop: CODE_TOP,
        charW,
        maxZoom: Math.max(...rows.map((r) => r.maxZoom)),
        codeBottom: CODE_TOP + Math.max(0, rows.length - 1) * LINE_H
    };
    buildDiagnostics(layout);
    return layout;
}
function makeSeeded(seed = 1337) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

let backgroundCache = null;
function drawBackground(ctx) {
    if (!backgroundCache) {
        const cv = A.makeCanvas(WIDTH, HEIGHT);
        drawBackgroundRaw(cv.ctx);
        backgroundCache = cv.canvas;
    }
    ctx.drawImage(backgroundCache, 0, 0, WIDTH, HEIGHT);
}

function drawBackgroundRaw(ctx) {
    ctx.save();
    const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    bg.addColorStop(0, COL.bg0);
    bg.addColorStop(0.45, COL.bg1);
    bg.addColorStop(1, '#130717');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow1 = ctx.createRadialGradient(WIDTH * 0.2, HEIGHT * 0.16, 0, WIDTH * 0.2, HEIGHT * 0.16, 560);
    glow1.addColorStop(0, 'rgba(255,70,140,.17)');
    glow1.addColorStop(0.5, 'rgba(190,60,180,.06)');
    glow1.addColorStop(1, 'rgba(255,70,140,0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow2 = ctx.createRadialGradient(WIDTH * 0.82, HEIGHT * 0.72, 0, WIDTH * 0.82, HEIGHT * 0.72, 620);
    glow2.addColorStop(0, 'rgba(255,60,130,.13)');
    glow2.addColorStop(0.55, 'rgba(130,50,210,.06)');
    glow2.addColorStop(1, 'rgba(255,60,130,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const bottom = ctx.createLinearGradient(0, HEIGHT * 0.72, 0, HEIGHT);
    bottom.addColorStop(0, 'rgba(255,40,110,0)');
    bottom.addColorStop(1, 'rgba(255,40,110,.14)');
    ctx.fillStyle = bottom;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const rnd = makeSeeded(4242);
    ctx.lineCap = 'round';
    for (let i = 0; i < 95; i++) {
        const x = rnd() * WIDTH;
        const y = rnd() * HEIGHT;
        const len = 8 + rnd() * 52;
        const drift = -0.18 - rnd() * 0.12;
        ctx.strokeStyle = `rgba(255,225,242,${(0.018 + rnd() * 0.055).toFixed(3)})`;
        ctx.lineWidth = 0.6 + rnd() * 0.8;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + drift * len, y + len);
        ctx.stroke();
    }
    for (let i = 0; i < 46; i++) {
        const x = rnd() * WIDTH;
        const y = rnd() * HEIGHT;
        ctx.fillStyle = `rgba(255,215,240,${(0.03 + rnd() * 0.09).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, 0.7 + rnd() * 1.6, 0, Math.PI * 2);
        ctx.fill();
    }

    const vig = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.48, HEIGHT * 0.25, WIDTH / 2, HEIGHT * 0.48, HEIGHT * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.72, 'rgba(0,0,0,.18)');
    vig.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.restore();
}

function drawChrome(ctx, { layout, artist, introOffset = 0, alpha = 1 }) {
    if (alpha <= 0.01) return;
    const file = `${layout.camelTitle}.js`;
    const y0 = introOffset;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(0, y0);

    ctx.fillStyle = 'rgba(12,7,16,.96)';
    ctx.fillRect(0, 0, WIDTH, HEADER_H);

    ctx.fillStyle = '#FF5F7A';
    ctx.beginPath();
    ctx.arc(24, TITLE_H / 2, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFC857';
    ctx.beginPath();
    ctx.arc(44, TITLE_H / 2, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5CE08A';
    ctx.beginPath();
    ctx.arc(64, TITLE_H / 2, 5.2, 0, Math.PI * 2);
    ctx.fill();

    text(ctx, `${file} — ${artist || 'Unknown Artist'}`, WIDTH / 2, TITLE_H / 2 + 1, {
        size: 15.5, weight: 500, color: '#BCAEC7', align: 'center'
    });
    ctx.fillStyle = COL.faint;
    ctx.fillRect(0, TITLE_H - 1, WIDTH, 1);

    const activeW = 326;
    ctx.fillStyle = '#0A0610';
    ctx.fillRect(0, TITLE_H, WIDTH, TABS_H);
    ctx.fillStyle = '#140C1B';
    ctx.fillRect(0, TITLE_H, activeW, TABS_H);

    ctx.fillStyle = '#F1D85A';
    roundRectPath(ctx, 16, TITLE_H + 13, 17, 17, 3.5);
    ctx.fill();
    text(ctx, 'JS', 24.5, TITLE_H + 21.8, {
        size: 8.5, weight: 700, color: '#1A1305', align: 'center'
    });
    text(ctx, file, 42, TITLE_H + 21.5, {
        size: 16, weight: 700, color: COL.white
    });
    ctx.fillStyle = COL.pinkSoft;
    ctx.beginPath();
    ctx.arc(activeW - 26, TITLE_H + 21.5, 3.6, 0, Math.PI * 2);
    ctx.fill();

    const tabGrad = ctx.createLinearGradient(0, 0, activeW, 0);
    tabGrad.addColorStop(0, '#FF7BA8');
    tabGrad.addColorStop(0.55, '#C993FF');
    tabGrad.addColorStop(1, '#FF6E9C');
    ctx.fillStyle = tabGrad;
    ctx.fillRect(0, TITLE_H + TABS_H - 2.5, activeW, 2.5);

    ctx.fillStyle = '#3372B8';
    roundRectPath(ctx, activeW + 16, TITLE_H + 14, 16, 16, 3);
    ctx.fill();
    text(ctx, 'JS', activeW + 24, TITLE_H + 22, {
        size: 8, weight: 700, color: '#FFFFFF', align: 'center'
    });
    text(ctx, 'perasaan.js', activeW + 39, TITLE_H + 21.5, {
        size: 14.5, weight: 500, color: '#8D7D98'
    });
    ctx.fillStyle = COL.line;
    ctx.fillRect(0, TITLE_H + TABS_H - 1, WIDTH, 1);

    text(ctx, `src  ›  ${file}  ›  ○ ${layout.camelTitle}`, 16, TITLE_H + TABS_H + CRUMB_H / 2, {
        size: 13.5, weight: 500, color: '#9B8CA7'
    });
    ctx.fillStyle = COL.faint;
    ctx.fillRect(0, HEADER_H - 1, WIDTH, 1);
    ctx.restore();
}

function drawTokens(ctx, tokens, x, y, fontSize, opts = {}) {
    const {
        typedCount = null,
        active = false,
        alpha = 1,
        glow = true,
        pulse = 0,
        activeWord = null
    } = opts;
    ctx.save();
    ctx.font = `700 ${fontSize}px ${MONO_BOLD}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha *= alpha;
    let remaining = typedCount === null || typedCount === undefined ? Infinity : Math.max(0, typedCount);
    let cursorX = x;
    const hasWordFocus = active && typeof activeWord === 'number' && activeWord >= 0;
    for (const tk of tokens) {
        if (remaining <= 0) break;
        const chars = Array.from(tk.text);
        const take = chars.slice(0, remaining).join('');
        if (remaining !== Infinity) remaining -= chars.length;
        if (!take) continue;
        const isWordToken = typeof tk.word === 'number';
        let style = 'normal';
        if (hasWordFocus && isWordToken) {
            if (tk.word < activeWord) style = 'ghost';
            else if (tk.word === activeWord) style = 'current';
            else style = 'future';
        }
        if (style === 'future') continue;
        const width = ctx.measureText(take).width;
        ctx.save();
        if (style === 'current') {
            const padX = Math.max(2, fontSize * 0.10);
            const barH = fontSize * 1.10;
            const wash = 0.12 + pulse * 0.12;
            ctx.fillStyle = `rgba(255,224,170,${wash.toFixed(3)})`;
            roundRectPath(ctx, cursorX - padX, y - barH / 2, width + padX * 2, barH, Math.max(2, fontSize * 0.16));
            ctx.fill();
            const lineW = width + padX * 2;
            const under = ctx.createLinearGradient(cursorX - padX, 0, cursorX - padX + lineW, 0);
            under.addColorStop(0, 'rgba(255,214,140,0.20)');
            under.addColorStop(0.5, `rgba(255,229,177,${(0.72 + pulse * 0.25).toFixed(3)})`);
            under.addColorStop(1, 'rgba(255,214,140,0.20)');
            ctx.fillStyle = under;
            ctx.fillRect(cursorX - padX, y + fontSize * 0.62, lineW, Math.max(1.6, fontSize * 0.075));
            if (glow) {
                ctx.shadowColor = 'rgba(255,214,140,.62)';
                ctx.shadowBlur = fontSize * (0.42 + pulse * 0.35);
            }
            ctx.fillStyle = '#FFF2CF';
            ctx.fillText(take, cursorX, y + 0.5);
        } else if (style === 'ghost') {
            ctx.globalAlpha *= 0.34;
            ctx.filter = 'blur(0.55px)';
            ctx.fillStyle = tk.color;
            ctx.fillText(take, cursorX, y + 0.5);
        } else {
            if (active && glow && !isWordToken && tk.color === COL.keyword) {
                ctx.shadowColor = 'rgba(150,170,255,.22)';
                ctx.shadowBlur = fontSize * 0.22;
            }
            ctx.fillStyle = tk.color;
            ctx.fillText(take, cursorX, y + 0.5);
        }
        ctx.restore();
        cursorX += width;
    }
    ctx.restore();
    return cursorX;
}
function drawWavyLine(ctx, x1, x2, y, color, alpha = 1, amp = 2.1, step = 6) {
    if (x2 <= x1) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.4, amp * 0.8);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y);
    let phase = 0;
    for (let x = x1; x <= x2; x += step) {
        const py = y + Math.sin(phase) * amp;
        ctx.lineTo(x, py);
        phase += 1.25;
    }
    ctx.stroke();
    ctx.restore();
}

function drawDiagBadge(ctx, xRight, y, diag, fontSize = 15, avoidX = null) {
    const isWarn = diag.severity === 'warn';
    const color = isWarn ? COL.amber : COL.red;
    const label = diag.suffix || diag.badge || '';
    ctx.save();
    ctx.font = `700 ${fontSize}px ${SANS}`;
    const tw = ctx.measureText(label).width;
    const padX = 14;
    const iconW = 16;
    const bw = tw + padX * 2 + iconW + 6;
    const bh = fontSize * 1.55;
    const bx = Math.max(12, xRight - bw);
    if (avoidX !== null && avoidX !== undefined && bx < avoidX) {
        ctx.restore();
        return false;
    }
    const by = y - bh / 2;
    ctx.fillStyle = 'rgba(30,7,18,.86)';
    roundRectPath(ctx, bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, bx, by, bw, bh, bh / 2);
    ctx.stroke();
    const cx = bx + padX + 6;
    const cy = y;
    const rr = fontSize * 0.4;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    if (isWarn) {
        ctx.moveTo(cx, cy - rr * 0.55);
        ctx.lineTo(cx, cy + rr * 0.12);
        ctx.moveTo(cx, cy + rr * 0.45);
        ctx.lineTo(cx, cy + rr * 0.46);
    } else {
        ctx.moveTo(cx - rr * 0.42, cy - rr * 0.42);
        ctx.lineTo(cx + rr * 0.42, cy + rr * 0.42);
        ctx.moveTo(cx + rr * 0.42, cy - rr * 0.42);
        ctx.lineTo(cx - rr * 0.42, cy + rr * 0.42);
    }
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = `700 ${fontSize}px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + padX + iconW + 2, y + 0.5);
    ctx.restore();
    return true;
}

function drawActiveBand(ctx, y, height, pulse = 0, focusX = null, sweep = 0) {
    ctx.save();
    const top = y - height / 2;
    const grad = ctx.createLinearGradient(0, 0, WIDTH, 0);
    grad.addColorStop(0, `rgba(95,135,235,${(0.025 + pulse * 0.03).toFixed(3)})`);
    grad.addColorStop(0.35, `rgba(140,170,240,${(0.07 + pulse * 0.045).toFixed(3)})`);
    grad.addColorStop(0.72, `rgba(235,205,165,${(0.075 + pulse * 0.045).toFixed(3)})`);
    grad.addColorStop(1, `rgba(245,200,130,${(0.02 + pulse * 0.025).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, top, WIDTH, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, WIDTH, height);
    ctx.clip();
    if (focusX !== null && focusX !== undefined) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const radius = Math.max(240, height * 5);
        const spot = ctx.createRadialGradient(focusX, y, 0, focusX, y, radius);
        spot.addColorStop(0, `rgba(255,231,184,${(0.11 + pulse * 0.12).toFixed(3)})`);
        spot.addColorStop(0.40, `rgba(168,196,255,${(0.05 + pulse * 0.05).toFixed(3)})`);
        spot.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = spot;
        ctx.fillRect(0, top, WIDTH, height);
        ctx.restore();
    }
    if (sweep > 0.01) {
        const beamX = WIDTH * (1.15 - sweep * 1.25);
        const beam = ctx.createLinearGradient(beamX - 120, 0, beamX + 120, 0);
        beam.addColorStop(0, 'rgba(255,255,255,0)');
        beam.addColorStop(0.48, `rgba(214,228,255,${(0.15 * sweep).toFixed(3)})`);
        beam.addColorStop(0.52, `rgba(255,238,200,${(0.22 * sweep).toFixed(3)})`);
        beam.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = beam;
        ctx.fillRect(0, top, WIDTH, height);
    }
    ctx.restore();
    const topLine = ctx.createLinearGradient(0, 0, WIDTH, 0);
    topLine.addColorStop(0, `rgba(140,170,255,${(0.16 + pulse * 0.18).toFixed(3)})`);
    topLine.addColorStop(0.5, `rgba(255,228,180,${(0.40 + pulse * 0.30).toFixed(3)})`);
    topLine.addColorStop(1, `rgba(255,208,140,${(0.16 + pulse * 0.18).toFixed(3)})`);
    ctx.fillStyle = topLine;
    ctx.fillRect(0, top, WIDTH, 1.5);
    ctx.fillStyle = `rgba(180,205,255,${(0.16 + pulse * 0.15).toFixed(3)})`;
    ctx.fillRect(0, top + height - 1.5, WIDTH, 1.5);
    ctx.restore();
}

function drawFocusSparks(ctx, x, y, pulse, time) {
    if (x === null || x === undefined || pulse <= 0.02) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y - 78, WIDTH, 156);
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    const life = clamp(pulse);
    const spread = (1 - life) * 76 + 16;
    for (let i = 0; i < 11; i++) {
        const angle = i * 2.399 + 0.7;
        const drift = Math.sin(time * 1.9 + i * 1.3) * 6;
        const px = x + Math.cos(angle) * spread * 0.58 + drift;
        const py = y - 8 + Math.sin(angle * 1.3) * spread * 0.34 - (1 - life) * 20;
        const px2 = px + Math.sin(time * 2.4 + i) * 3;
        const r = 1.1 + (i % 3) * 0.55;
        ctx.fillStyle = `rgba(255,224,170,${(life * (0.18 + (i % 4) * 0.09)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px2, py, r, 0, Math.PI * 2);
        ctx.fill();
        if (i % 4 === 0) {
            ctx.strokeStyle = `rgba(190,214,255,${(life * 0.22).toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(px2, py);
            ctx.lineTo(px2 - Math.cos(angle) * 8, py - Math.sin(angle) * 8);
            ctx.stroke();
        }
    }
    ctx.restore();
}
function drawCursor(ctx, x, y, fontSize, alpha = 1) {
    if (alpha <= 0.01) return;
    const barW = Math.max(3.5, fontSize * 0.085);
    const barH = fontSize * 1.24;
    const flareW = fontSize * 1.55;
    const flareH = Math.max(2, fontSize * 0.07);
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.shadowColor = 'rgba(255,90,160,.95)';
    ctx.shadowBlur = 26;
    ctx.fillStyle = '#FFF2FA';
    roundRectPath(ctx, x - barW / 2, y - barH / 2, barW, barH, barW / 2);
    ctx.fill();
    const hg = ctx.createLinearGradient(x - flareW, 0, x + flareW, 0);
    hg.addColorStop(0, 'rgba(255,160,200,0)');
    hg.addColorStop(0.45, 'rgba(255,200,230,.75)');
    hg.addColorStop(0.5, 'rgba(255,255,255,1)');
    hg.addColorStop(0.55, 'rgba(255,200,230,.75)');
    hg.addColorStop(1, 'rgba(255,160,200,0)');
    ctx.fillStyle = hg;
    roundRectPath(ctx, x - flareW, y - flareH / 2, flareW * 2, flareH, flareH / 2);
    ctx.fill();
    ctx.restore();
}

function screenYFor(worldY, camFocusY, camScale, introOffset = 0) {
    return TARGET_Y + (worldY - camFocusY) * camScale + introOffset;
}

function drawCodeView(ctx, opts) {
    const {
        layout, activeLine = 0, typed = null,
        camFocusY = layout.rows[activeLine]?.y || CODE_TOP,
        camFocusX = 0,
        camScale = layout.rows[activeLine]?.maxZoom || 2,
        cursorVisible = true, cursorAlpha = 1,
        introOffset = 0, clipTop = EDITOR_TOP, clipBottom = HEIGHT,
        glitch = 0, linePulse = 0, wordPulse = 0, activeWord = null,
        time = 0
    } = opts;
    const rows = layout.rows;
    const activeRow = rows[activeLine] || rows[0];
    const activeWorldY = activeRow.y;
    const activeFont = BASE_FONT * camScale;
    const activeScreenY = screenYFor(activeWorldY, camFocusY, camScale, introOffset);
    const bandH = Math.max(44, LINE_H * camScale * 0.94);
    const activeWordInfo = typeof activeWord === 'number' && activeRow.words
        ? (activeRow.words.find((word) => word.index === activeWord) || null)
        : null;
    const activeWordScreenX = activeWordInfo
        ? TEXT_X + (activeWordInfo.centerX - camFocusX) * camScale
        : null;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, Math.max(0, clipTop), WIDTH, Math.max(0, clipBottom - Math.max(0, clipTop)));
    ctx.clip();

    const backdrop = ctx.createLinearGradient(0, clipTop, 0, clipBottom);
    backdrop.addColorStop(0, 'rgba(10,6,14,.78)');
    backdrop.addColorStop(1, 'rgba(10,5,13,.86)');
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, clipTop, WIDTH, Math.max(0, clipBottom - clipTop));

    drawActiveBand(ctx, activeScreenY, bandH, Math.max(linePulse, wordPulse), activeWordScreenX, linePulse);
    drawFocusSparks(ctx, activeWordScreenX, activeScreenY, wordPulse, time);

    const gutterSize = clamp(10 + camScale * 6.5, 15, 24);
    let cursorPoint = null;

    for (const row of rows) {
        const sy = screenYFor(row.y, camFocusY, camScale, introOffset);
        const lineH = LINE_H * camScale;
        if (sy < clipTop - lineH || sy > clipBottom + lineH) continue;
        const dist = Math.abs(row.index - activeRow.index);
        const isActive = row.index === activeRow.index;
        const isPrev = row.index < activeRow.index;
        if (!isActive && !isPrev && row.index > activeRow.index + 2) continue;
        const fontSize = BASE_FONT * camScale;
        const textX = TEXT_X + ((row.indentX || 0) - camFocusX) * camScale;
        const lineTyped = typed && Array.isArray(typed) && typed[row.index] !== undefined
            ? typed[row.index]
            : row.plain.length;

        let alpha;
        let blur;
        if (isActive) {
            alpha = 1;
            blur = 0;
        } else if (camScale < 1.32) {
            alpha = isPrev ? clamp(0.62 - dist * 0.035, 0.28, 0.62) : clamp(0.30 - dist * 0.08, 0.10, 0.30);
            blur = 0.35;
        } else {
            alpha = isPrev ? clamp(0.52 - dist * 0.065, 0.12, 0.52) : clamp(0.22 - dist * 0.075, 0.06, 0.22);
            blur = Math.min(9, 1.15 + dist * 1.25);
        }

        const numColor = isActive ? '#F4EAF4' : (isPrev ? '#8B7A97' : '#5A4B65');
        const gutterLabel = row.continuation ? '' : String(row.lineNo || (row.index + 1));
        const drawGutter = () => text(ctx, gutterLabel, GUTTER_X, sy, {
            size: row.continuation ? gutterSize * 0.82 : gutterSize,
            family: MONO_BOLD, weight: 700,
            color: row.continuation ? '#6F617B' : numColor,
            align: 'right', alpha: row.continuation ? alpha * 0.75 : alpha
        });
        if (blur > 0.2) {
            ctx.save();
            ctx.filter = `blur(${blur.toFixed(2)}px)`;
            drawGutter();
            ctx.restore();
        } else {
            drawGutter();
        }

        ctx.save();
        if (blur > 0.2) ctx.filter = `blur(${blur.toFixed(2)}px)`;
        const typedCount = lineTyped;
        const cursorX = drawTokens(ctx, row.tokens, textX, sy, fontSize, {
            typedCount,
            active: isActive,
            alpha,
            glow: isActive,
            pulse: isActive ? Math.max(linePulse * 0.35, wordPulse) : 0,
            activeWord: isActive ? activeWord : null
        });
        if (isActive) {
            cursorPoint = { x: cursorX + Math.max(2, fontSize * 0.06), y: sy };
        }
        if (row.diag && (isActive || typedCount > 0)) {
            const color = row.diag.severity === 'warn' ? COL.amber : COL.red;
            const underlineAlpha = isActive ? 0.95 : clamp(alpha * 1.15, 0.2, 0.58);
            drawWavyLine(ctx, textX, Math.max(textX + 20, cursorX), sy + fontSize * 0.66 + 3, color, underlineAlpha, clamp(fontSize * 0.055, 1.2, 2.6), clamp(fontSize * 0.17, 5, 9));
        }
        ctx.restore();
    }

    if (cursorPoint && cursorVisible) {
        drawCursor(ctx, cursorPoint.x, cursorPoint.y, activeFont, cursorAlpha);
    }

    if (activeRow.diag) {
        const badgeSize = clamp(11 + camScale * 1.1, 12, 15);
        const avoidX = cursorPoint ? cursorPoint.x + 18 : null;
        drawDiagBadge(ctx, WIDTH - 16, activeScreenY, activeRow.diag, badgeSize, avoidX);
    }

    if (glitch > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = `rgba(180,205,255,${(0.055 * glitch).toFixed(3)})`;
        ctx.fillRect(0, activeScreenY - bandH / 2, WIDTH, bandH);
        ctx.restore();
    }

    const fadeTopH = Math.min(82, Math.max(28, (clipBottom - clipTop) * 0.16));
    const topFade = ctx.createLinearGradient(0, clipTop, 0, clipTop + fadeTopH);
    topFade.addColorStop(0, 'rgba(9,5,13,.94)');
    topFade.addColorStop(0.55, 'rgba(9,5,13,.42)');
    topFade.addColorStop(1, 'rgba(9,5,13,0)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, clipTop, WIDTH, fadeTopH);
    const botFadeH = Math.min(96, Math.max(32, (clipBottom - clipTop) * 0.18));
    const botFade = ctx.createLinearGradient(0, clipBottom - botFadeH, 0, clipBottom);
    botFade.addColorStop(0, 'rgba(9,5,13,0)');
    botFade.addColorStop(0.55, 'rgba(9,5,13,.48)');
    botFade.addColorStop(1, 'rgba(9,5,13,.95)');
    ctx.fillStyle = botFade;
    ctx.fillRect(0, clipBottom - botFadeH, WIDTH, botFadeH);

    ctx.restore();
}

function drawTerminalWaves(ctx, x, y, w, h, time = 0, alpha = 1) {
    if (w <= 0 || h <= 0 || alpha <= 0.005) return;
    const scale = clamp(h / 180, 0.45, 1);
    const layers = [
        { k: 0.58, amp: 10, len: 118, speed: 1.15, phase: 0.4, color: '132,182,255', a: 0.14 },
        { k: 0.74, amp: 14, len: 162, speed: 0.85, phase: 2.1, color: '168,213,162', a: 0.10 },
        { k: 0.88, amp: 8, len: 94, speed: 1.45, phase: 4.2, color: '242,200,121', a: 0.09 }
    ];
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.globalAlpha *= alpha;
    ctx.lineCap = 'round';
    for (const layer of layers) {
        const baseY = y + h * layer.k;
        const grad = ctx.createLinearGradient(x, 0, x + w, 0);
        grad.addColorStop(0, `rgba(${layer.color},0)`);
        grad.addColorStop(0.28, `rgba(${layer.color},${layer.a.toFixed(3)})`);
        grad.addColorStop(0.68, `rgba(${layer.color},${(layer.a * 1.35).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${layer.color},0)`);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.4 * scale + 0.5;
        ctx.beginPath();
        const step = 10;
        for (let px = x - step; px <= x + w + step; px += step) {
            const local = (px - x) / Math.max(1, layer.len);
            const py = baseY
                + Math.sin(local * Math.PI * 2 + time * layer.speed + layer.phase) * layer.amp * scale
                + Math.sin(local * Math.PI * 4 - time * layer.speed * 0.6 + layer.phase) * layer.amp * 0.28 * scale;
            if (px <= x - step + 0.01) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.stroke();
    }
    ctx.restore();
}

function drawTerminal(ctx, opts) {
    const {
        panelTop, height, entries = [], showPrompt = true, promptSlug = 'user',
        promptCommand = '', cursorVisible = true, diagCount = 0, warnCount = 0,
        time = 0
    } = opts;
    if (height <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, Math.max(0, panelTop), WIDTH, height);
    ctx.clip();

    const bg = ctx.createLinearGradient(0, panelTop, 0, HEIGHT);
    bg.addColorStop(0, 'rgba(16,9,20,.97)');
    bg.addColorStop(1, 'rgba(11,6,14,.99)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, panelTop, WIDTH, height);
    ctx.fillStyle = 'rgba(255,140,180,.20)';
    ctx.fillRect(0, panelTop, WIDTH, 1.2);
    drawTerminalWaves(ctx, 0, panelTop + 1, WIDTH, Math.max(1, height - 1), time);

    const tabY = panelTop + 22;
    let tx = 16;
    const tabs = [
        ['MASALAH', true, diagCount],
        ['KELUARAN', false, 0],
        ['KONSOL DEBUG', false, 0],
        ['TERMINAL', false, 0]
    ];
    ctx.save();
    ctx.font = `700 13px ${BOLD}`;
    for (const [label, hasBadge, count] of tabs) {
        const isActive = label === 'TERMINAL';
        text(ctx, label, tx, tabY, {
            size: 13.5, family: BOLD, weight: 700,
            color: isActive ? COL.white : '#8D7D98'
        });
        const tw = ctx.measureText(label).width;
        let extra = 0;
        if (hasBadge && count > 0) {
            const bx = tx + tw + 14;
            ctx.fillStyle = COL.pink;
            ctx.beginPath();
            ctx.arc(bx, tabY, 9, 0, Math.PI * 2);
            ctx.fill();
            text(ctx, String(count), bx, tabY + 0.5, {
                size: 11, family: BOLD, weight: 700, color: '#FFFFFF', align: 'center'
            });
            extra = 24;
        }
        if (isActive) {
            const ug = ctx.createLinearGradient(tx, 0, tx + tw, 0);
            ug.addColorStop(0, '#FF7BAA');
            ug.addColorStop(1, '#C993FF');
            ctx.fillStyle = ug;
            ctx.fillRect(tx, tabY + 16, tw, 2);
        }
        tx += tw + 26 + extra;
    }
    ctx.restore();

    const lineH = 27;
    const top = panelTop + 48;
    const maxLines = Math.max(1, Math.floor((height - 54) / lineH));
    const lines = entries.slice();
    if (showPrompt) {
        lines.push({
            segs: [
                { text: `~/${promptSlug} `, color: COL.pinkSoft },
                { text: '➜ ', color: '#F7ECF5' },
                ...(promptCommand ? [{ text: promptCommand, color: '#F3E7F5' }] : [])
            ],
            prompt: true
        });
    }
    const visible = lines.slice(-maxLines);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < visible.length; i++) {
        const y = top + i * lineH + lineH * 0.45;
        const entry = visible[i];
        const isPrompt = Boolean(entry.prompt);
        const waveAmp = isPrompt ? 3.4 : 2.5;
        const phaseBase = time * 2.35 + i * 0.62;
        let x = 16;
        let endX = x;
        let charIndex = 0;
        let lastDy = 0;
        ctx.save();
        ctx.font = `700 18.5px ${MONO_BOLD}`;
        if (isPrompt) {
            ctx.shadowColor = 'rgba(132,182,255,.36)';
            ctx.shadowBlur = 7;
        }
        for (const seg of entry.segs || []) {
            ctx.fillStyle = seg.color || '#E7DAEA';
            const chars = Array.from(String(seg.text || ''));
            for (const ch of chars) {
                const w = ctx.measureText(ch).width;
                const phase = phaseBase + charIndex * 0.36;
                const dy = Math.sin(phase) * waveAmp + Math.sin(phase * 0.55 + time * 0.8) * waveAmp * 0.28;
                if (ch.trim()) ctx.fillText(ch, x, y + dy);
                x += w;
                lastDy = dy;
                charIndex += 1;
            }
            endX = x;
        }
        const isLastPrompt = isPrompt && i === visible.length - 1;
        if (isLastPrompt && cursorVisible) {
            ctx.shadowColor = 'rgba(247,236,245,.5)';
            ctx.shadowBlur = 8;
            ctx.fillStyle = '#F7ECF5';
            ctx.fillRect(endX + 4, y + lastDy - 9, 8, 18);
        }
        ctx.restore();
    }
    ctx.restore();

    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.04)';
    ctx.fillRect(0, Math.min(HEIGHT - 4, panelTop + height - 4), WIDTH, 1);
    ctx.restore();
    ctx.restore();
}

function drawVsCodeFrame(ctx, opts = {}) {
    const {
        title = 'Untitled',
        artist = 'Unknown Artist',
        layout,
        activeLine = 0,
        typed = null,
        camFocusY = layout.rows[activeLine]?.y || CODE_TOP,
        camFocusX = 0,
        camScale = layout.rows[activeLine]?.maxZoom || 2,
        activeWord = null,
        wordPulse = 0,
        cursorVisible = true,
        cursorAlpha = 1,
        terminalEntries = [],
        terminalHeight = 0,
        showPrompt = true,
        promptSlug = 'user',
        promptCommand = '',
        terminalCursorVisible = true,
        diagCount = 0,
        warnCount = 0,
        introOffset = 0,
        chromeAlpha = 1,
        glitch = 0,
        linePulse = 0,
        t = 0
    } = opts;

    drawBackground(ctx);
    const clipTop = chromeAlpha > 0.02 ? HEADER_H + introOffset : introOffset;
    const clipBottom = Math.max(clipTop + 10, HEIGHT - Math.max(0, terminalHeight));

    if (terminalHeight <= 0) {
        ctx.fillStyle = 'rgba(10,6,14,.78)';
        ctx.fillRect(0, clipTop, WIDTH, Math.max(0, HEIGHT - clipTop));
    }

    drawCodeView(ctx, {
        layout, activeLine, typed, camFocusY, camFocusX, camScale,
        cursorVisible, cursorAlpha, introOffset,
        clipTop, clipBottom, glitch, linePulse, wordPulse, activeWord,
        time: t
    });

    drawChrome(ctx, { layout, artist, introOffset, alpha: chromeAlpha });

    if (terminalHeight > 0) {
        drawTerminal(ctx, {
            panelTop: HEIGHT - terminalHeight,
            height: terminalHeight,
            entries: terminalEntries,
            showPrompt,
            promptSlug,
            promptCommand,
            cursorVisible: terminalCursorVisible,
            diagCount,
            warnCount,
            time: t
        });
    }

    const vig = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.48, HEIGHT * 0.3, WIDTH / 2, HEIGHT * 0.48, HEIGHT * 0.8);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,.26)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function makeTerminalEntries(layout, { title = 'Untitled', artist = 'Unknown Artist', exitCode = 0, slug = '' } = {}) {
    const safeSlug = slug || toCamel(artist || 'user').toLowerCase();
    const file = `${layout.camelTitle}.js`;
    const entries = [];
    for (const d of layout.diagnostics || []) {
        entries.push({
            type: 'diag',
            severity: d.severity,
            segs: [
                { text: d.severity === 'warn' ? 'awas ' : 'galat ', color: d.severity === 'warn' ? COL.amber : COL.pink },
                { text: `brs ${d.rowIndex}: ${d.message}`, color: '#E7DAEA' }
            ]
        });
    }
    entries.push({
        type: 'command',
        segs: [
            { text: `~/${safeSlug} `, color: COL.pinkSoft },
            { text: '➜ ', color: '#F7ECF5' },
            { text: `node ${file}`, color: '#F3E7F5' }
        ]
    });
    entries.push({
        type: 'success',
        segs: [
            { text: '✓ selesai — status: tersimpan sebagai ', color: COL.pinkSoft },
            { text: title || 'Untitled', color: COL.white },
            { text: ' ♥', color: COL.pink }
        ]
    });
    entries.push({
        type: 'exit',
        segs: [
            { text: `  proses keluar dengan kode ${exitCode} (tetap bertahan)`, color: '#A695B1' }
        ]
    });
    return { entries, safeSlug };
}

function fitFontSize(ctx, value, maxW, { family = BOLD, weight = 700, start = 54, min = 30 } = {}) {
    for (let s = start; s >= min; s -= 2) {
        ctx.save();
        ctx.font = `${weight} ${s}px ${family}`;
        const w = ctx.measureText(String(value)).width;
        ctx.restore();
        if (w <= maxW) return s;
    }
    return min;
}

function splitSnapshotRows(rows, maxBaseWidth = 580) {
    const out = [];
    for (const row of rows) {
        const tokens = row.tokens || [];
        const indentX = row.indentX || 0;
        const plain = tokens.map((t) => t.text).join('');
        out.push({
            source: row,
            tokens,
            plain,
            indentX,
            baseWidth: row.baseWidth || (indentX + Math.max(0, plain.length * 15)),
            lineNo: row.lineNo || (row.index + 1),
            showNumber: !row.continuation,
            showDiag: Boolean(row.diag)
        });
    }
    return out;
}

function pickSnapshotWindow(rows, maxRows = 26) {
    if (rows.length <= maxRows) return rows;
    let bestStart = 0;
    let bestScore = -Infinity;
    for (let start = 0; start + maxRows <= rows.length; start++) {
        let score = 0;
        for (let i = start; i < start + maxRows; i++) {
            const row = rows[i];
            const source = row.source || {};
            if (source.kind === 'lyric') score += 4;
            if (source.diag) score += 2;
            if (source.kind === 'header') score += 1;
            if (source.kind === 'code') score += 0.4;
        }
        if (score > bestScore) {
            bestScore = score;
            bestStart = start;
        }
    }
    return rows.slice(bestStart, bestStart + maxRows);
}
function renderFinalSnapshot({
    title = 'Untitled',
    artist = 'Unknown Artist',
    layout,
    terminalEntries = null,
    diagCount = null,
    warnCount = null,
    exitCode
} = {}) {
    if (!layout) {
        const measure = A.makeCanvas(100, 100).ctx;
        layout = buildVscodeLayout(measure, [], title);
    }
    const W = 660;
    const H = 650;
    const { canvas, ctx } = A.makeCanvas(W, H);
    const file = `${layout.camelTitle}.js`;
    const slug = toCamel(artist || 'user').toLowerCase();
    const diags = layout.diagnostics || [];
    const errs = dis => dis.filter((d) => d.severity === 'error').length;
    const warns = dis => dis.filter((d) => d.severity === 'warn').length;
    const totalErr = diagCount ?? errs(diags);
    const totalWarn = warnCount ?? warns(diags);
    const finalExit = exitCode ?? (totalErr > 0 ? 2 : totalWarn > 0 ? 1 : 0);
    let entries = terminalEntries;
    if (!entries) entries = makeTerminalEntries(layout, { title, artist, exitCode: finalExit, slug }).entries;

    roundRectPath(ctx, 0, 0, W, H, 14);
    ctx.save();
    ctx.clip();

    ctx.fillStyle = '#0B0710';
    ctx.fillRect(0, 0, W, H);

    const sideW = 112;
    const editorX = sideW;
    const editorW = W - editorX;
    const statusH = 23;
    const termTop = H - statusH - 138;

    ctx.fillStyle = '#0E0913';
    ctx.fillRect(0, 0, sideW, H);

    ctx.fillStyle = '#0D0813';
    ctx.fillRect(editorX, 0, editorW, 27);
    ['#FF5F7A', '#FFC857', '#5CE08A'].forEach((color, i) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(13 + i * 15, 13.5, 4.2, 0, Math.PI * 2);
        ctx.fill();
    });
    text(ctx, `${file} — ${artist}`, editorX + editorW / 2, 14, {
        size: 11.5, weight: 500, color: '#BCAEC7', align: 'center'
    });
    ctx.fillStyle = COL.faint;
    ctx.fillRect(editorX, 26.5, editorW, 1);

    text(ctx, 'EXPLORER', 12, 46, { size: 8.5, family: BOLD, weight: 700, color: '#8F7F9B' });
    const folderName = String(artist || 'ISSEI').replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/)[0] || 'ISSEI';
    text(ctx, `▾ ${folderName.toUpperCase().slice(0, 12)}`, 10, 66, { size: 10, family: BOLD, weight: 700, color: '#D6C7E0' });
    const files = [
        [file, true, 'JS'],
        ['perasaan.js', false, 'JS'],
        ['config.js', false, 'JS'],
        ['catatan.log', false, 'TXT'],
        ['README.md', false, 'MD']
    ];
    files.forEach(([name, active, badge], i) => {
        const y = 88 + i * 21;
        if (active) {
            ctx.fillStyle = 'rgba(255,92,147,.16)';
            ctx.fillRect(0, y - 10, sideW, 21);
            ctx.fillStyle = COL.pink;
            ctx.fillRect(0, y - 10, 2.5, 21);
        }
        ctx.fillStyle = badge === 'JS' ? '#F1D85A' : (badge === 'MD' ? '#8DB8FF' : '#9B8CA7');
        roundRectPath(ctx, 12, y - 6, 11, 11, 2);
        ctx.fill();
        text(ctx, badge === 'TXT' ? '≡' : badge, 17.5, y - 0.2, {
            size: badge === 'JS' ? 5.6 : 5.2, family: BOLD, weight: 700, color: '#160D0A', align: 'center'
        });
        text(ctx, name, 29, y - 0.2, {
            size: 10, family: MONO, weight: active ? 700 : 400,
            color: active ? COL.white : '#9C8DA7'
        });
    });
    ctx.fillStyle = COL.faint;
    ctx.fillRect(sideW - 1, 0, 1, H);

    const tabH = 25;
    ctx.fillStyle = '#0A0610';
    ctx.fillRect(editorX, 27, editorW, tabH);
    ctx.fillStyle = '#140C1B';
    ctx.fillRect(editorX, 27, 206, tabH);
    ctx.fillStyle = '#F1D85A';
    roundRectPath(ctx, editorX + 10, 33, 13, 13, 2.5);
    ctx.fill();
    text(ctx, 'JS', editorX + 16.5, 39.8, { size: 6.5, weight: 700, color: '#1A1305', align: 'center' });
    text(ctx, file, editorX + 30, 39.5, { size: 11, weight: 700, color: COL.white });
    ctx.fillStyle = COL.pinkSoft;
    ctx.beginPath();
    ctx.arc(editorX + 190, 39.5, 2.8, 0, Math.PI * 2);
    ctx.fill();
    const tg = ctx.createLinearGradient(editorX, 0, editorX + 206, 0);
    tg.addColorStop(0, '#FF7BA8');
    tg.addColorStop(0.55, '#C993FF');
    tg.addColorStop(1, '#FF6E9C');
    ctx.fillStyle = tg;
    ctx.fillRect(editorX, 27 + tabH - 2, 206, 2);
    ctx.fillStyle = '#3372B8';
    roundRectPath(ctx, editorX + 216, 34, 12, 12, 2.5);
    ctx.fill();
    text(ctx, 'JS', editorX + 222, 40, { size: 6, weight: 700, color: '#FFFFFF', align: 'center' });
    text(ctx, 'perasaan.js', editorX + 232, 39.5, { size: 10.5, weight: 500, color: '#8D7D98' });
    ctx.fillStyle = COL.line;
    ctx.fillRect(editorX, 27 + tabH - 1, editorW, 1);

    text(ctx, `src  ›  ${file}  ›  ○ ${layout.camelTitle}`, editorX + 10, 27 + tabH + 11, {
        size: 9.5, weight: 500, color: '#9B8CA7'
    });
    ctx.fillStyle = COL.faint;
    ctx.fillRect(editorX, 27 + tabH + 20, editorW, 1);

    const codeTop = 27 + tabH + 22;
    const codeAreaH = termTop - codeTop - 6;
    const codeLeft = editorX + 46;
    const codeRight = W - 16;
    const availW = codeRight - codeLeft - 16 - ((layout.diagnostics || []).length ? 122 : 0);
    const rows = layout.rows || [];
    const allSnapRows = splitSnapshotRows(rows, 580);
    const snapRows = pickSnapshotWindow(allSnapRows, 26);
    let lineH = Math.min(20, Math.floor(codeAreaH / Math.max(1, snapRows.length)));
    lineH = Math.max(7, lineH);
    let baseFont = Math.min(15.5, lineH * 0.72);
    let maxBaseW = 0;
    const snapFontK = baseFont / BASE_FONT;
    for (const row of snapRows) {
        const w = row.baseWidth * snapFontK;
        if (w > maxBaseW) maxBaseW = w;
    }
    const widthK = maxBaseW > availW ? availW / maxBaseW : 1;
    const fontSize = Math.max(5.5, baseFont * widthK);
    lineH = Math.max(6.5, Math.min(lineH, fontSize * 1.42));
    const lengthK = fontSize / BASE_FONT;
    const totalH = snapRows.length * lineH;
    const startY = codeTop + Math.max(0, (codeAreaH - totalH) / 2) + lineH * 0.55;

    snapRows.forEach((row, i) => {
        const y = startY + i * lineH;
        const src = row.source;
        if (src.diag) {
            ctx.fillStyle = src.diag.severity === 'warn' ? 'rgba(255,209,102,.07)' : 'rgba(255,84,112,.09)';
            ctx.fillRect(editorX, y - lineH * 0.48, editorW, lineH * 0.96);
        }
        if (src.kind === 'header') {
            ctx.fillStyle = 'rgba(132,170,255,.055)';
            ctx.fillRect(editorX, y - lineH * 0.48, editorW, lineH * 0.96);
        }
    });

    snapRows.forEach((row, i) => {
        const y = startY + i * lineH;
        const src = row.source;
        text(ctx, row.showNumber ? String(row.lineNo || (src.lineNo || src.index + 1)) : '', codeLeft - 10, y, {
            size: Math.max(6, Math.min(11, fontSize * 0.78)), family: MONO_BOLD, weight: 700,
            color: src.diag ? (src.diag.severity === 'warn' ? COL.amber : '#FF8BA0') : '#7E6E8A', align: 'right'
        });
        const textX = codeLeft + (row.indentX || 0) * lengthK;
        const cursorX = drawTokens(ctx, row.tokens, textX, y, fontSize, {
            typedCount: row.plain.length,
            active: false,
            alpha: 0.95,
            glow: false
        });
        if (row.showDiag && fontSize >= 7.5) {
            const color = src.diag.severity === 'warn' ? COL.amber : COL.pink;
            drawWavyLine(ctx, textX, Math.max(textX + 12, cursorX), y + fontSize * 0.62 + 1.5, color, 0.8, 1.2, Math.max(3.5, fontSize * 0.28));
            drawDiagBadge(ctx, W - 12, y, src.diag, Math.max(7.5, Math.min(10, fontSize * 0.72)));
        }
    });

    ctx.fillStyle = '#120A16';
    ctx.fillRect(editorX, termTop, editorW, 138);
    drawTerminalWaves(ctx, editorX, termTop + 1, editorW, 137, 0, 0.9);
    ctx.fillStyle = 'rgba(255,140,180,.16)';
    ctx.fillRect(editorX, termTop, editorW, 1);
    const tabs2 = [
        ['MASALAH', true, totalErr + totalWarn],
        ['KELUARAN', false, 0],
        ['KONSOL DEBUG', false, 0],
        ['TERMINAL', false, 0]
    ];
    let tx = editorX + 12;
    ctx.save();
    ctx.font = `700 8.5px ${BOLD}`;
    for (const [label, hasBadge, count] of tabs2) {
        const active = label === 'TERMINAL';
        text(ctx, label, tx, termTop + 14, {
            size: 8.5, family: BOLD, weight: 700, color: active ? COL.white : '#8D7D98'
        });
        const tw = ctx.measureText(label).width;
        let extra = 0;
        if (hasBadge && count > 0) {
            const bx = tx + tw + 10;
            ctx.fillStyle = COL.pink;
            ctx.beginPath();
            ctx.arc(bx, termTop + 14, 5.8, 0, Math.PI * 2);
            ctx.fill();
            text(ctx, String(count), bx, termTop + 14.3, { size: 7, family: BOLD, weight: 700, color: '#FFFFFF', align: 'center' });
            extra = 14;
        }
        if (active) {
            ctx.fillStyle = '#FF7BA8';
            ctx.fillRect(tx, termTop + 23, tw, 1.4);
        }
        tx += tw + 15 + extra;
    }
    ctx.restore();

    const termLineH = 16.5;
    const termLinesTop = termTop + 35;
    const maxTerm = Math.max(1, Math.floor((138 - 39) / termLineH));
    const shown = entries.slice(-maxTerm);
    shown.forEach((entry, i) => {
        const y = termLinesTop + i * termLineH + 5;
        let x = editorX + 12;
        ctx.save();
        ctx.font = `700 11.5px ${MONO_BOLD}`;
        for (const seg of entry.segs || []) {
            text(ctx, seg.text, x, y, {
                size: 11.5, family: MONO_BOLD, weight: 700, color: seg.color || '#E7DAEA'
            });
            x += ctx.measureText(String(seg.text || '')).width;
        }
        ctx.restore();
    });

    const sg = ctx.createLinearGradient(editorX, 0, W, 0);
    sg.addColorStop(0, '#D61F69');
    sg.addColorStop(0.55, '#B31C62');
    sg.addColorStop(1, '#7E1A55');
    ctx.fillStyle = sg;
    ctx.fillRect(editorX, H - statusH, editorW, statusH);
    const sy = H - statusH / 2 + 0.5;
    text(ctx, `⊗ ${totalErr} galat   ⚠ ${totalWarn} peringatan`, editorX + 10, sy, {
        size: 8.5, family: BOLD, weight: 700, color: '#FFFFFF'
    });
    text(ctx, `BrS ${layout.sourceLineCount || rows.length}, Kol 2`, W - 142, sy, {
        size: 8.5, family: BOLD, weight: 700, color: '#FFFFFF', align: 'right'
    });
    text(ctx, 'UTF-8', W - 94, sy, {
        size: 8.5, family: BOLD, weight: 700, color: '#FFFFFF', align: 'right'
    });
    text(ctx, 'JavaScript', W - 10, sy, {
        size: 8.5, family: BOLD, weight: 700, color: '#FFFFFF', align: 'right'
    });

    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(255,155,195,.32)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, 0.5, 0.5, W - 1, H - 1, 14);
    ctx.stroke();
    ctx.restore();

    return { canvas, entries, exitCode: finalExit, totalErr, totalWarn };
}

function drawFinalCard(ctx, {
    snapshot,
    title = 'Untitled',
    artist = 'Unknown Artist',
    exitCode = 0,
    t = 0,
    alpha = 1
} = {}) {
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    drawBackground(ctx);

    const glow = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.74, 0, WIDTH / 2, HEIGHT * 0.74, 520);
    glow.addColorStop(0, 'rgba(255,50,125,.26)');
    glow.addColorStop(0.55, 'rgba(180,40,140,.10)');
    glow.addColorStop(1, 'rgba(255,50,125,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const rnd = makeSeeded(9911);
    for (let i = 0; i < 70; i++) {
        const x = rnd() * WIDTH;
        const y = rnd() * HEIGHT;
        const len = 10 + rnd() * 58;
        ctx.strokeStyle = `rgba(255,225,242,${(0.02 + rnd() * 0.06).toFixed(3)})`;
        ctx.lineWidth = 0.7 + rnd() * 0.7;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 0.2 * len, y + len);
        ctx.stroke();
    }

    const snapX = 30;
    const snapY = 162;
    const snapW = 660;
    const snapH = 650;
    if (snapshot) {
        ctx.save();
        ctx.shadowColor = 'rgba(255,50,125,.42)';
        ctx.shadowBlur = 58;
        ctx.shadowOffsetY = 12;
        ctx.fillStyle = '#0B0710';
        roundRectPath(ctx, snapX, snapY, snapW, snapH, 14);
        ctx.fill();
        ctx.restore();
        ctx.save();
        roundRectPath(ctx, snapX, snapY, snapW, snapH, 14);
        ctx.clip();
        ctx.drawImage(snapshot, snapX, snapY, snapW, snapH);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = 'rgba(255,160,198,.34)';
        ctx.lineWidth = 1.5;
        roundRectPath(ctx, snapX + 0.5, snapY + 0.5, snapW - 1, snapH - 1, 14);
        ctx.stroke();
        ctx.restore();
    }

    const titleSize = fitFontSize(ctx, title || 'Untitled', 636, { start: 52, min: 28 });
    text(ctx, title || 'Untitled', WIDTH / 2, 958, {
        size: titleSize, family: BOLD, weight: 700, color: '#FFFFFF',
        align: 'center', glow: 26, glowColor: 'rgba(255,70,140,.36)'
    });

    const artistLine = `// ${artist || 'Unknown Artist'}  •  exit code: ${exitCode}`;
    text(ctx, artistLine, WIDTH / 2, 1020, {
        size: 22, family: MONO_BOLD, weight: 700, color: '#E9D4E2', align: 'center', alpha: 0.92
    });

    const bars = 37;
    const barW = 4;
    const gap = 5.5;
    const totalW = bars * barW + (bars - 1) * gap;
    const startX = (WIDTH - totalW) / 2;
    const waveY = 1082;
    const grad = ctx.createLinearGradient(startX, 0, startX + totalW, 0);
    grad.addColorStop(0, '#FF7BAA');
    grad.addColorStop(0.5, '#FF5C93');
    grad.addColorStop(1, '#C49BFF');
    ctx.save();
    ctx.fillStyle = grad;
    ctx.shadowColor = 'rgba(255,80,140,.55)';
    ctx.shadowBlur = 16;
    for (let i = 0; i < bars; i++) {
        const env = 0.28 + 0.72 * Math.sin((i / (bars - 1)) * Math.PI);
        const wobble = 0.55 + 0.45 * Math.sin(t * 3.15 + i * 0.57);
        const beat = 0.45 + 0.55 * Math.abs(Math.sin(t * 1.7 + i * 0.85));
        const h = 6 + 38 * env * wobble * beat;
        roundRectPath(ctx, startX + i * (barW + gap), waveY - h / 2, barW, h, 2);
        ctx.fill();
    }
    ctx.restore();

    ctx.restore();
}

async function renderVscodeCanvas(raw) {
    const parsed = parseVscodeInput(raw);
    registerFonts();
    const L = A.loadCanvas();
    if (!L) throw new Error('Modul canvas belum terpasang di server.');
    const measuring = A.makeCanvas(WIDTH, 100).ctx;
    const layout = buildVscodeLayout(measuring, parsed.lines, parsed.title);
    const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
    const activeLine = layout.rows.length - 1;
    const activeRow = layout.rows[activeLine] || layout.rows[0];
    const slug = toCamel(parsed.artist || 'user').toLowerCase();
    const exitCode = layout.diagnostics.some((d) => d.severity === 'error') ? 2 : (layout.diagnostics.length ? 1 : 0);
    const { entries } = makeTerminalEntries(layout, {
        title: parsed.title, artist: parsed.artist, exitCode, slug
    });
    drawVsCodeFrame(ctx, {
        title: parsed.title,
        artist: parsed.artist,
        layout,
        activeLine,
        typed: layout.rows.map((r) => r.plain.length),
        camFocusY: activeRow.y,
        camScale: clamp(activeRow.maxZoom * 0.88, MIN_ZOOM, MAX_ZOOM),
        cursorVisible: true,
        terminalEntries: entries,
        terminalHeight: TERMINAL_H,
        showPrompt: false,
        promptSlug: slug,
        diagCount: layout.diagnostics.filter((d) => d.severity === 'error').length,
        warnCount: layout.diagnostics.filter((d) => d.severity === 'warn').length,
        introOffset: 0,
        chromeAlpha: 1
    });
    return {
        buffer: canvas.toBuffer('image/jpeg', 93),
        width: WIDTH,
        height: HEIGHT,
        title: parsed.title,
        artist: parsed.artist,
        lines: parsed.lines.length
    };
}

function usage(prefix = '.') {
    return (
        `💻 *VS CODE LYRIC VIDEO — ROSE CODE*\n` +
        `━━━━━━━━━━━━━━\n` +
        `Buat video vertikal 720×1280 bergaya code editor gelap dengan kode JavaScript asli yang mengetik lirik lagu secara sinkron.\n\n` +
        `*Mode otomatis (judul lagu / link YouTube):*\n` +
        `• \`${prefix}vscode Hindia Evaluasi\`\n` +
        `• \`${prefix}vscode https://youtube.com/watch?v=...\`\n` +
        `• \`${prefix}vscode The Vamps Somebody To You --start 00:00 --end 00:35\`\n\n` +
        `*Mode manual (reply audio + lirik):*\n` +
        `• Reply audio lagu, lalu ketik:\n` +
        `  \`${prefix}vscode <lirik> | <lirik> | ...\`\n` +
        `• Opsional: \`--judul <judul>\` dan \`--artis <artis>\` untuk metadata.\n` +
        `• Lirik multi-baris dan LRC bertimestamp didukung.\n\n` +
        `*Opsi:*\n` +
        `• \`--start <waktu>\` / \`--end <waktu>\` — potong durasi\n` +
        `• \`--offset <detik>\` — geser waktu lirik\n` +
        `• \`--doc\` — kirim sebagai dokumen MP4\n\n` +
        `*Detail:*\n` +
        `• Kode JavaScript asli multi-fungsi dengan syntax highlight natural (tanpa blok pink), lirik wrap, efek kata/transisi halus, dan jendela editor.\n` +
        `• Lirik panjang dibungkus rapi; kamera vertikal mulus dengan spotlight, sparks, sweep, ghost blur, fokus kata aktif, dan ketikan sinkron timestamp LRC.
• Terminal bergaya ombak dengan ribbon gelombang bergerak dan teks yang berayun halus.\n` +
        `• Panel terminal muncul bertahap dengan log diagnostik, lalu zoom-out ke jendela editor penuh.\n` +
        `• Ditutup card judul lagu + artis + waveform animasi.\n` +
        `• Output: MP4 720×1280 • 30fps • H.264 + AAC, audio sinkron dengan lirik.`
    );
}

module.exports = {
    WIDTH,
    HEIGHT,
    MIN_HEIGHT,
    WIN_X,
    WIN_Y,
    WIN_W,
    WIN_H,
    EDITOR_TOP,
    EDITOR_X,
    EDITOR_RIGHT,
    TEXT_X,
    TERMINAL_Y: HEIGHT - TERMINAL_H,
    STATUS_Y,
    HEADER_H,
    CODE_TOP,
    LINE_H,
    STATUS_H,
    TERMINAL_H,
    MIN_ZOOM,
    MAX_ZOOM,
    MAX_LINE_W,
    MAX_LINES,
    MAX_LINE_CHARS,
    MAX_TOTAL_CHARS,
    TARGET_Y,
    registerFonts,
    parseVscodeInput,
    takeTextOption,
    buildVscodeLayout,
    makeTerminalEntries,
    drawVsCodeFrame,
    drawFinalCard,
    renderFinalSnapshot,
    renderVscodeCanvas,
    usage,
    _toCamel: toCamel
};
