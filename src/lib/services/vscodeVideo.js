const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const A = require('../core/aurora');
const bv = require('./bratVideo');
const vc = require('./vscodeCanvas');

const WIDTH = vc.WIDTH;
const HEIGHT = vc.HEIGHT;
const FPS = 30;
const FOCUS_ANCHOR_X = 360;
const WORD_FOCUS_MAX_W = 500;
const LINE_FOCUS_MAX_ZOOM = 1.72;

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeInOutCubic = (x) => {
    const t = clamp(x);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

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

function slugifyArtist(artist) {
    return String(artist || 'user')
        .normalize('NFKD')
        .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '') || 'user';
}

function buildTerminalTimeline({ layout, title, artist, lines, duration, cardStart }) {
    const slug = slugifyArtist(artist);
    const exitCode = layout.diagnostics.some((d) => d.severity === 'error')
        ? 2
        : (layout.diagnostics.length ? 1 : 0);
    const base = vc.makeTerminalEntries(layout, { title, artist, exitCode, slug });
    const diagAt = layout.diagnostics.map((d) => {
        const line = lines[d.line];
        if (!line) return 0.4;
        const span = Math.max(0.3, (line.end || line.start + 1) - line.start);
        return Math.max(0.35, line.start + Math.min(0.45, span * 0.35));
    });
    const lastDiagAt = diagAt.length ? Math.max(...diagAt) : 0;
    const cmdAt = clamp(Math.max(duration * 0.84, lastDiagAt + 0.25), 0.6, Math.max(0.8, cardStart - 1.25));
    const successAt = Math.min(Math.max(cmdAt + 0.1, cardStart - 0.72), cmdAt + 0.55);
    const exitAt = Math.min(Math.max(successAt + 0.1, cardStart - 0.40), successAt + 0.35);
    let diagIdx = 0;
    const entries = base.entries.map((entry) => {
        if (entry.type === 'diag') return { ...entry, at: diagAt[diagIdx++] ?? 0.4 };
        if (entry.type === 'command') return { ...entry, at: cmdAt };
        if (entry.type === 'success') return { ...entry, at: successAt };
        return { ...entry, at: exitAt };
    });
    return {
        entries,
        slug,
        exitCode,
        cmdAt,
        successAt,
        exitAt,
        totalErr: layout.diagnostics.filter((d) => d.severity === 'error').length,
        totalWarn: layout.diagnostics.filter((d) => d.severity === 'warn').length
    };
}

const DEFAULT_TYPE_RATE = 12.5;
const MIN_TYPE_RATE = 6.5;
const MAX_TYPE_RATE = 20;
const TYPE_FILL_RATIO = 0.90;
const tempoCache = new WeakMap();

function computeActiveLine(t, lines, introHold) {
    let activeLyric = -1;
    for (let i = 0; i < lines.length; i++) {
        if (t >= lines[i].start) activeLyric = i;
    }
    return { activeLyric };
}

function lyricCharsFor(group, line) {
    const fromGroup = Number(group?.lyricChars) || 0;
    if (fromGroup > 0) return fromGroup;
    return Math.max(1, Array.from(String(line?.text || '')).length);
}

function typingRateFor(layout, lines) {
    if (!layout || !Array.isArray(lines) || !lines.length) return DEFAULT_TYPE_RATE;
    const cached = tempoCache.get(layout);
    if (cached) return cached;
    const rates = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const group = layout.lyricGroups?.[i];
        const chars = Number(group?.lyricChars) || Array.from(String(line?.text || '')).length;
        const start = Math.max(0, Number(line?.start) || 0);
        const end = Number.isFinite(line?.end) && line.end > start ? line.end : start + 1;
        const duration = Math.max(0.3, end - start);
        if (chars >= 4) {
            const required = chars / (duration * TYPE_FILL_RATIO);
            rates.push(clamp(required, MIN_TYPE_RATE, MAX_TYPE_RATE));
        }
    }
    let rate = DEFAULT_TYPE_RATE;
    if (rates.length) {
        rates.sort((a, b) => a - b);
        rate = rates[Math.floor(rates.length / 2)];
    }
    rate = clamp(rate, MIN_TYPE_RATE, MAX_TYPE_RATE);
    tempoCache.set(layout, rate);
    return rate;
}

function typingSpanFor(line, cardStart = Infinity, lyricChars = null, typingRate = null) {
    const start = Math.max(0, Number(line?.start) || 0);
    const rawEnd = Number(line?.end);
    let availableEnd = Number.isFinite(rawEnd) && rawEnd > start + 0.05 ? rawEnd : start + 1;
    if (Number.isFinite(cardStart)) {
        availableEnd = Math.min(availableEnd, Math.max(start + 0.12, cardStart - 0.12));
    }
    const available = Math.max(0.12, availableEnd - start);
    const chars = Math.max(1, Number(lyricChars) || Array.from(String(line?.text || '')).length || 1);
    const rate = clamp(Number(typingRate) || DEFAULT_TYPE_RATE, MIN_TYPE_RATE, MAX_TYPE_RATE);
    const preferred = clamp(chars / rate, Math.max(0.12, chars / MAX_TYPE_RATE), Math.max(0.16, chars / MIN_TYPE_RATE));
    return Math.max(0.10, Math.min(available * TYPE_FILL_RATIO, preferred));
}

function wordLyricOffset(group, word, row) {
    if (Number.isFinite(word?.lyricOffset)) return Math.max(0, word.lyricOffset);
    if (group && Number.isFinite(word?.lyricPlainStart)) {
        return Math.max(0, word.lyricPlainStart - (group.lyricStartAbs || 0));
    }
    return Math.max(0, Number.isFinite(word?.lyricPlainStart) ? word.lyricPlainStart : (word?.plainStart || 0));
}

function wordRatioFor(group, word, row) {
    const chars = lyricCharsFor(group, null);
    return clamp(wordLyricOffset(group, word, row) / Math.max(1, chars));
}

function resolveActiveState(t, lines, layout, introHold, cardStart) {
    const { activeLyric } = computeActiveLine(t, lines, introHold);
    const groups = layout.lyricGroups || [];
    if (activeLyric < 0 || !groups[activeLyric]) {
        return {
            activeLyric: -1,
            activeVisualRow: 0,
            activeRow: layout.rows[0],
            group: null,
            line: null,
            activeWordIndex: -1,
            activeWord: null,
            totalTyped: 0,
            typingProgress: 0,
            lyricChars: 0,
            span: 0,
            lineStart: 0
        };
    }
    const group = groups[activeLyric];
    const line = lines[activeLyric];
    const rows = layout.rows;
    const lyricChars = lyricCharsFor(group, line);
    const span = typingSpanFor(line, cardStart, lyricChars, typingRateFor(layout, lines));
    const elapsed = Math.max(0, t - line.start);
    const typingProgress = clamp(elapsed / span);
    const totalTyped = elapsed >= span
        ? lyricChars
        : Math.max(0, Math.min(lyricChars, Math.floor(lyricChars * typingProgress + 1e-6)));
    let activeWord = null;
    let activeWordIndex = -1;
    for (const word of group.words) {
        const offset = wordLyricOffset(group, word);
        if (totalTyped > offset) {
            activeWord = word;
            activeWordIndex = word.index;
        } else {
            break;
        }
    }
    if (!activeWord && group.words.length) {
        activeWord = group.words[0];
        activeWordIndex = activeWord.index;
    }
    let cursorRow = group.rows[0];
    for (const rowIndex of group.rows) {
        const row = rows[rowIndex];
        const rowStart = Number.isFinite(row.lyricGroupStart) ? row.lyricGroupStart : (row.lyricPlainStart || 0);
        if (totalTyped >= rowStart) cursorRow = rowIndex;
        else break;
    }
    const activeVisualRow = activeWord && Number.isFinite(activeWord.rowIndex)
        ? activeWord.rowIndex
        : cursorRow;
    return {
        activeLyric,
        activeVisualRow,
        activeRow: rows[activeVisualRow] || rows[0],
        group,
        line,
        activeWordIndex,
        activeWord,
        totalTyped,
        typingProgress,
        lyricChars,
        span,
        lineStart: line.start
    };
}

function computeTypedRows(layout, lines, t, active, cardStart = Infinity) {
    const rows = layout.rows;
    const group = active?.group || (active && active.activeLyric >= 0 ? layout.lyricGroups?.[active.activeLyric] : null);
    const lyricTotal = active ? (active.lyricChars || lyricCharsFor(group, active.line)) : 0;
    const lyricTyped = active ? Math.max(0, Math.min(lyricTotal, active.totalTyped || 0)) : 0;
    const lineComplete = lyricTotal > 0 && lyricTyped >= lyricTotal;
    const activeLyricIndex = active?.activeLyric ?? -1;
    const typed = rows.map((row) => {
        if (row.kind === 'header') return Math.floor(row.plain.length * clamp(t / 0.62));
        if (row.kind === 'lyric') {
            if (activeLyricIndex < 0) return 0;
            if (row.lyricIndex < activeLyricIndex) return row.plain.length;
            if (row.lyricIndex > activeLyricIndex) return 0;
            if (!group) return row.plain.length;
            if (!Number.isFinite(row.lyricRowCount)) {
                const offset = row.lyricPlainStart || 0;
                return Math.max(0, Math.min(row.plain.length, lyricTyped - offset));
            }
            const rowStart = Number.isFinite(row.lyricGroupStart) ? row.lyricGroupStart : 0;
            const lyricOnRow = clamp(lyricTyped - rowStart, 0, row.lyricRowCount);
            if (lineComplete && row.afterCount > 0) return row.plain.length;
            return Math.max(0, Math.min(row.plain.length, (row.lyricRowStart || 0) + lyricOnRow));
        }
        return row.plain.length;
    });
    const activeRowIndex = active?.activeVisualRow ?? 0;
    const activeTyped = typed[activeRowIndex] ?? 0;
    const activeTotal = rows[activeRowIndex]?.plain.length ?? 0;
    const typingDone = active && active.activeLyric >= 0 ? lineComplete : activeTyped >= activeTotal;
    return { typed, activeTyped, activeTotal, typingDone };
}

function computeActiveWord(row, typedCount) {
    const words = row?.words || [];
    if (!words.length) return { index: -1, word: null };
    let index = 0;
    for (let i = 0; i < words.length; i++) {
        if (typedCount > words[i].plainStart) index = i;
        else break;
    }
    return { index, word: words[index] };
}

function wordStartTime(row, line, word, cardStart = Infinity, group = null, typingRate = null) {
    const lyricChars = lyricCharsFor(group, line);
    const span = typingSpanFor(line, cardStart, lyricChars, typingRate);
    const ratio = group
        ? wordRatioFor(group, word, row)
        : clamp((Number.isFinite(word?.lyricPlainStart) ? word.lyricPlainStart : (word?.plainStart || 0)) / Math.max(1, row?.lyricPlainLength || row?.plain?.length || 1));
    return line.start + span * ratio;
}

function sampleKeyframes(keys, t) {
    if (!keys.length) return 0;
    if (t <= keys[0].t) return keys[0].v;
    const last = keys[keys.length - 1];
    if (t >= last.t) return last.v;
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1].t) i++;
    const k0 = keys[Math.max(0, i - 1)];
    const k1 = keys[i];
    const k2 = keys[i + 1];
    const k3 = keys[Math.min(keys.length - 1, i + 2)];
    const dt = k2.t - k1.t;
    if (dt <= 1e-5) return k2.v;
    const u = clamp((t - k1.t) / dt);
    const m1 = i > 0 ? ((k2.v - k0.v) / Math.max(1e-5, k2.t - k0.t)) * dt : 0;
    const m2 = i + 2 < keys.length ? ((k3.v - k1.v) / Math.max(1e-5, k3.t - k1.t)) * dt : 0;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const value = h00 * k1.v + h10 * m1 + h01 * k2.v + h11 * m2;
    const lo = Math.min(k1.v, k2.v);
    const hi = Math.max(k1.v, k2.v);
    return Math.min(hi, Math.max(lo, value));
}

function groupFocusScaleFor(group, zoomFactor) {
    const baseWidth = group?.baseWidth || 1;
    const fit = clamp(vc.MAX_LINE_W / Math.max(1, baseWidth), vc.MIN_ZOOM, vc.MAX_ZOOM);
    return clamp(Math.min(fit, LINE_FOCUS_MAX_ZOOM) * zoomFactor, vc.MIN_ZOOM, LINE_FOCUS_MAX_ZOOM);
}

function lineFocusScaleFor(row, zoomFactor) {
    return groupFocusScaleFor({ baseWidth: row?.baseWidth || 1 }, zoomFactor);
}

function scaleForVisualRow(layout, row, zoomFactor) {
    if (!row) return 1;
    if (row.kind === 'lyric') {
        const group = layout.lyricGroups?.[row.lyricIndex] || { baseWidth: row.baseWidth };
        return groupFocusScaleFor(group, zoomFactor);
    }
    return clamp((row.maxZoom || 1) * zoomFactor, vc.MIN_ZOOM, vc.MAX_ZOOM);
}

function focusForWord(row, word, scale) {
    if (!word) return 0;
    if (row.baseWidth * scale <= vc.MAX_LINE_W) return 0;
    return Math.max(0, word.centerX - (FOCUS_ANCHOR_X - vc.TEXT_X) / scale);
}

function buildWordFocusKeys(row, line, scale, cardStart, group = null, typingRate = null) {
    const words = row.words || [];
    if (!words.length) return [{ t: line.start, v: 0 }];
    const lyricChars = lyricCharsFor(group, line);
    const span = typingSpanFor(line, cardStart, lyricChars, typingRate);
    const minGap = 0.035;
    const keys = [];
    let lastT = line.start - minGap;
    for (const word of words) {
        const ratio = group
            ? wordRatioFor(group, word, row)
            : clamp((Number.isFinite(word.lyricPlainStart) ? word.lyricPlainStart : word.plainStart) / Math.max(1, row.lyricPlainLength || row.plain.length || 1));
        const wordTime = line.start + span * ratio;
        const keyTime = Math.max(lastT + minGap, wordTime + 0.05);
        keys.push({ t: keyTime, v: focusForWord(row, word, scale) });
        lastT = keyTime;
    }
    return keys;
}

function wordPulseFor(activeWord, activeLyricLine, t, wordAt) {
    if (!activeWord || !activeLyricLine) return 0;
    const sinceWord = t - wordAt;
    if (sinceWord < -0.02) return 0;
    return clamp(1 - Math.max(0, sinceWord) / 0.36);
}

function computeCameraState({
    t,
    lines,
    layout,
    activeLyric,
    activeVisualRow,
    activeWordIndex = -1,
    activeWord = null,
    duration,
    cardStart
}) {
    const rows = layout.rows;
    const activeRow = rows[activeVisualRow] || rows[0];
    const activeGroup = activeLyric >= 0 ? (layout.lyricGroups || [])[activeLyric] : null;
    const activeLyricLine = activeGroup ? lines[activeLyric] : null;
    const typingRate = typingRateFor(layout, lines);

    const lastStart = lines.length ? lines[lines.length - 1].start : 0;
    const zoomOutStart = Math.min(
        Math.max(0.2, cardStart - 0.35),
        Math.max(duration * 0.70, lastStart + 0.35)
    );
    const zoomOutSpan = Math.max(0.3, (cardStart - 0.1) - zoomOutStart);
    const zoomOut = easeInOutCubic(clamp((t - zoomOutStart) / zoomOutSpan));
    const zoomFactor = lerp(1, 0.74, zoomOut);
    const scaleForRow = (row) => scaleForVisualRow(layout, row, zoomFactor);

    const lineStart = activeLyricLine ? activeLyricLine.start : 0;
    const lineEnd = activeLyricLine ? (activeLyricLine.end || lineStart + 1) : lineStart + 1;
    const lineDuration = Math.max(0.3, lineEnd - lineStart);
    const currentScale = scaleForRow(activeRow);

    let prevRow = activeRow;
    let transitionProgress = 1;
    if (activeLyricLine && activeVisualRow > 0) {
        prevRow = rows[activeVisualRow - 1] || activeRow;
        const partIndex = activeGroup ? activeGroup.rows.indexOf(activeVisualRow) : 0;
        let transitionStart;
        let transitionDur;
        const rowDistance = Math.abs((activeRow.y || 0) - (prevRow.y || 0)) / Math.max(1, layout.lineHeight || 48);
        if (partIndex > 0) {
            const lyricChars = lyricCharsFor(activeGroup, activeLyricLine);
            const span = typingSpanFor(activeLyricLine, cardStart, lyricChars, typingRate);
            const partOffset = Number.isFinite(activeRow.lyricGroupStart) ? activeRow.lyricGroupStart : (activeRow.lyricPlainStart || 0);
            transitionStart = lineStart + span * clamp(partOffset / Math.max(1, lyricChars)) - 0.07;
            transitionDur = clamp(0.44 + rowDistance * 0.018, 0.44, 0.72);
        } else {
            transitionStart = lineStart - 0.04;
            const baseDur = clamp(lineDuration * 0.38, 0.28, 0.62);
            transitionDur = clamp(baseDur + rowDistance * 0.014, 0.30, 0.68);
        }
        transitionProgress = easeInOutCubic(clamp((t - transitionStart) / transitionDur));
    }

    const prevY = activeVisualRow > 0 && activeLyricLine ? prevRow.y : activeRow.y;
    const camFocusY = lerp(prevY, activeRow.y, transitionProgress);

    let currentFocus = 0;
    let wordAt = lineStart;
    if (activeGroup && activeRow.kind === 'lyric' && activeLyricLine) {
        const keys = buildWordFocusKeys(activeRow, activeLyricLine, currentScale, cardStart, activeGroup, typingRate);
        currentFocus = sampleKeyframes(keys, t);
        if (activeWord) {
            const wordRow = rows[activeWord.rowIndex] || activeRow;
            wordAt = wordStartTime(wordRow, activeLyricLine, activeWord, cardStart, activeGroup, typingRate);
        }
    }
    let camFocusX = currentFocus;
    let camScale = currentScale;
    if (transitionProgress < 1 && activeLyricLine) {
        const prevScale = scaleForRow(prevRow);
        const prevWords = prevRow.words || [];
        const prevLast = prevWords[prevWords.length - 1] || null;
        const prevFocus = prevRow.kind === 'lyric' && prevLast
            ? focusForWord(prevRow, prevLast, prevScale)
            : 0;
        camFocusX = lerp(prevFocus, currentFocus, transitionProgress);
        camScale = lerp(prevScale, currentScale, transitionProgress);
    }

    const travelPulse = transitionProgress < 1
        ? Math.pow(1 - transitionProgress, 0.7) * 0.92
        : 0;
    const wordPulse = wordPulseFor(activeWord, activeLyricLine, t, wordAt);
    if (wordPulse > 0) {
        camScale = Math.min(LINE_FOCUS_MAX_ZOOM, camScale * (1 + wordPulse * 0.006));
    }

    return {
        camFocusY,
        camFocusX,
        camScale,
        zoomOut,
        activeRow,
        lineStart,
        lineProgress: transitionProgress,
        lineBreathe: 1,
        travelPulse,
        activeWordIndex,
        wordAt,
        wordPulse
    };
}
function computeChromeState(t, duration) {
    const escapeProgress = clamp(t / 2.1);
    const introOffset = (1 - easeOutCubic(escapeProgress)) * 200;
    const fade = clamp((t - duration * 0.44) / Math.max(0.001, duration * 0.14));
    return { introOffset, chromeAlpha: 1 - fade };
}

function computeTerminalState(t, duration, terminalTimeline) {
    const termStart = Math.max(2.2, duration * 0.28);
    const termEnd = Math.max(termStart + 0.6, duration * 0.62);
    const progress = clamp((t - termStart) / Math.max(0.1, termEnd - termStart));
    const terminalHeight = Math.round(vc.TERMINAL_H * progress);
    const entries = terminalTimeline.entries.filter((entry) => entry.at <= t);
    return {
        terminalHeight,
        entries,
        diagCount: entries.filter((entry) => entry.type === 'diag').length,
        warnCount: entries.filter((entry) => entry.type === 'diag' && entry.severity === 'warn').length,
        showPrompt: t < terminalTimeline.cmdAt,
        terminalCursorVisible: Math.floor(t * 2.2) % 2 === 0
    };
}

function computeCursorState({ t, activeLine, activeRow, typingDone, lineStart }) {
    const blinkOn = Math.floor(t * 2.05) % 2 === 0;
    const cursorVisible = activeLine === 0
        ? (t < 1.3 || blinkOn)
        : (!typingDone || blinkOn);
    const sinceStart = activeLine > 0 ? Math.max(0, t - lineStart) : 10;
    const linePulse = activeLine > 0 ? clamp(1 - sinceStart / 0.55) : 0;
    const glitch = activeLine > 0 ? clamp(1 - sinceStart / 0.16) : 0;
    return { cursorVisible, cursorAlpha: 1, linePulse, glitch };
}

function drawEditorFrame(ctx, t, params) {
    const { lines, layout, title, artist, duration, cardStart, terminalTimeline } = params;
    const rows = layout.rows;
    const introHold = clamp(duration * 0.014, 0.35, 0.7);
    const active = resolveActiveState(t, lines, layout, introHold, cardStart);
    const activeLine = Math.max(0, Math.min(rows.length - 1, active.activeVisualRow));
    const activeRow = rows[activeLine] || rows[0];
    const typedInfo = computeTypedRows(layout, lines, t, active, cardStart);
    const camera = computeCameraState({
        t, lines, layout, activeLyric: active.activeLyric,
        activeVisualRow: activeLine,
        activeWordIndex: active.activeWordIndex,
        activeWord: active.activeWord,
        duration, cardStart
    });
    const chrome = computeChromeState(t, duration);
    const terminal = computeTerminalState(t, duration, terminalTimeline);
    const cursor = computeCursorState({
        t, activeLine, activeRow, typingDone: typedInfo.typingDone,
        lineStart: camera.lineStart
    });

    vc.drawVsCodeFrame(ctx, {
        title,
        artist,
        layout,
        activeLine,
        typed: typedInfo.typed,
        camFocusY: camera.camFocusY,
        camFocusX: camera.camFocusX,
        camScale: camera.camScale,
        activeWord: camera.activeWordIndex,
        wordPulse: camera.wordPulse,
        cursorVisible: cursor.cursorVisible,
        cursorAlpha: cursor.cursorAlpha,
        linePulse: Math.max(cursor.linePulse, camera.travelPulse),
        terminalEntries: terminal.entries,
        terminalHeight: terminal.terminalHeight,
        showPrompt: terminal.showPrompt,
        promptSlug: terminalTimeline.slug,
        promptCommand: '',
        terminalCursorVisible: terminal.terminalCursorVisible,
        diagCount: terminal.diagCount,
        warnCount: terminal.warnCount,
        introOffset: chrome.introOffset,
        chromeAlpha: chrome.chromeAlpha,
        glitch: cursor.glitch,
        t
    });
}

function cardStartFor(duration, lines) {
    const last = lines[lines.length - 1];
    const remaining = last ? duration - last.start : duration;
    if (remaining < 1.2) return duration + 1;
    const cardMaxLen = Math.min(2.8, Math.max(1.2, duration * 0.14));
    let cardStart = Math.max(0, duration - cardMaxLen);
    if (last) {
        const minShow = Math.min(1.8, Math.max(0.7, remaining * 0.5));
        if (last.start + minShow > cardStart) {
            cardStart = Math.min(Math.max(0, duration - 0.6), last.start + minShow);
        }
    }
    return Math.max(0, cardStart);
}

function drawFinalCardFrame(ctx, t, params) {
    const cardStart = params.cardStart;
    const alpha = easeOutCubic(clamp((t - cardStart) / 0.24));
    if (alpha < 1) drawEditorFrame(ctx, t, params);
    vc.drawFinalCard(ctx, {
        snapshot: params.snapshot,
        title: params.title,
        artist: params.artist,
        exitCode: params.exitCode,
        t,
        alpha
    });
}

function drawAt(ctx, t, params) {
    if (params.cardStart <= params.duration && t >= params.cardStart) {
        drawFinalCardFrame(ctx, t, params);
        return;
    }
    drawEditorFrame(ctx, t, params);
}

function buildRenderParams({ lines, title, artist, duration }) {
    vc.registerFonts();
    const measuring = A.makeCanvas(WIDTH, 100).ctx;
    const layout = vc.buildVscodeLayout(measuring, lines.map((line) => line.text), title);
    const cardStart = cardStartFor(duration, lines);
    const terminalTimeline = buildTerminalTimeline({ layout, title, artist, lines, duration, cardStart });
    const snap = vc.renderFinalSnapshot({
        title,
        artist,
        layout,
        terminalEntries: terminalTimeline.entries,
        diagCount: terminalTimeline.totalErr,
        warnCount: terminalTimeline.totalWarn,
        exitCode: terminalTimeline.exitCode
    });
    return {
        lines, layout, title, artist, duration, cardStart,
        terminalTimeline,
        snapshot: snap.canvas,
        exitCode: terminalTimeline.exitCode
    };
}

function renderThumbnail(params) {
    const thumbW = 320;
    const thumbH = Math.round((thumbW * HEIGHT) / WIDTH);
    const { canvas, ctx } = A.makeCanvas(thumbW, thumbH);
    ctx.save();
    ctx.scale(thumbW / WIDTH, thumbH / HEIGHT);
    vc.drawFinalCard(ctx, {
        snapshot: params.snapshot,
        title: params.title,
        artist: params.artist,
        exitCode: params.exitCode,
        t: params.duration - 0.2,
        alpha: 1
    });
    ctx.restore();
    return canvas.toBuffer('image/jpeg', 82);
}

async function renderFrames({ tempDir, lines, title, artist, duration, fps, clipStart, audioPath, outPath }) {
    const params = buildRenderParams({ lines, title, artist, duration });
    const thumbnail = renderThumbnail(params);
    const { canvas, ctx } = A.makeCanvas(WIDTH, HEIGHT);
    const totalFrames = Math.max(1, Math.round(duration * fps));

    const ffmpeg = spawn('ffmpeg', [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${WIDTH}x${HEIGHT}`, '-r', String(fps), '-i', '-',
        '-ss', String(Math.max(0, Number(clipStart) || 0)),
        '-i', audioPath,
        '-map', '0:v:0', '-map', '1:a:0',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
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
            drawAt(ctx, f / fps, params);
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

async function makeVscodeVideoInline({
    audioBuffer,
    audioExt = 'mp3',
    lyricsText = '',
    syncedLyrics = '',
    plainLyrics = '',
    title = '',
    artist = '',
    offsetSec = 0,
    startSec = 0,
    endSec = null
} = {}) {
    if (!audioBuffer?.length) throw new Error('Audio kosong.');
    const c = bv.cfg();
    if (audioBuffer.length > c.maxAudioBytes) {
        throw new Error(`Ukuran audio terlalu besar (maks ${Math.round(c.maxAudioBytes / 1024 / 1024)} MB).`);
    }
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vscodevideo-'));
    try {
        const ext = String(audioExt || 'mp3').replace(/[^a-z0-9]/gi, '') || 'mp3';
        const audioPath = path.join(tempDir, `audio.${ext}`);
        fs.writeFileSync(audioPath, audioBuffer);
        const probed = await bv.probeDuration(audioPath);
        const clipStart = Math.max(0, Number(startSec) || 0);
        if (clipStart > probed - 0.1) throw new Error(`Waktu mulai melebihi durasi lagu (${bv.formatClock(probed)}).`);
        let clipEnd = endSec === null || endSec === undefined || endSec === '' ? probed : Math.max(0, Number(endSec));
        if (!Number.isFinite(clipEnd) || clipEnd <= clipStart) {
            throw new Error('Waktu selesai harus lebih besar dari waktu mulai.');
        }
        clipEnd = Math.min(clipEnd, probed);
        const duration = Math.min(clipEnd - clipStart, c.maxDurationSec);
        if (duration < 0.5) throw new Error('Durasi potongan terlalu pendek (minimal 0,5 detik).');

        const segments = prepareSegments({
            syncedLyrics, plainLyrics, lyricsText, title, offsetSec, clipStart, duration, probed
        });
        if (!segments.length) throw new Error('Lirik kosong atau tidak valid.');

        const displayTitle = bv.songTitleOnly(title, artist) || bv.songTitleOnly(title) || title || 'Untitled';
        const displayArtist = bv.artistFromTitle(title, artist) || artist || 'Unknown Artist';
        const lyricSegments = segments.filter((s) => !s.intro);
        const useSegments = lyricSegments.length ? lyricSegments : segments;
        const lines = useSegments.map((s) => ({ text: s.text, start: s.start, end: s.end }));

        const outPath = path.join(tempDir, 'vscode.mp4');
        const { thumbnail } = await renderFrames({
            tempDir, lines, title: displayTitle, artist: displayArtist,
            duration, fps: FPS, clipStart, audioPath, outPath
        });
        const buffer = fs.readFileSync(outPath);
        if (!buffer.length) throw new Error('Hasil video kosong.');
        return {
            buffer,
            durationSec: duration,
            probedSec: probed,
            trimmed: probed > duration + 0.05,
            clipStart,
            clipEnd: clipStart + duration,
            clipped: clipStart > 0.001 || duration < probed - 0.05,
            segments: useSegments.map(({ start, end, text }) => ({ start, end, text })),
            title: displayTitle,
            artist: displayArtist,
            fps: FPS,
            width: WIDTH,
            height: HEIGHT,
            thumbnail
        };
    } finally {
        try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* abaikan */ }
    }
}

async function makeVscodeVideo(args = {}) {
    return require('./mediaRenderWorker').runMediaRender('vscodeVideo', args);
}

module.exports = {
    WIDTH,
    HEIGHT,
    FPS,
    prepareSegments,
    buildTerminalTimeline,
    computeActiveLine,
    resolveActiveState,
    typingRateFor,
    typingSpanFor,
    computeTypedRows,
    computeActiveWord,
    wordStartTime,
    sampleKeyframes,
    lineFocusScaleFor,
    focusForWord,
    buildWordFocusKeys,
    computeCameraState,
    computeChromeState,
    computeTerminalState,
    computeCursorState,
    cardStartFor,
    drawEditorFrame,
    makeVscodeVideo,
    makeVscodeVideoInline
};
