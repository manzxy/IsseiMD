'use strict';

const cheerio = require('cheerio');
const config = require('../../config');

const BASE_URL = 'https://www.primbon.com';
const SOURCES = {
    weton: `${BASE_URL}/weton_jawa.htm`,
    jodoh: `${BASE_URL}/ramalan_jodoh.htm`,
    mimpi: `${BASE_URL}/tafsir_mimpi.htm`,
    nama: `${BASE_URL}/arti_nama.htm`
};
const WETON_LABELS = [
    'Jumlah Neptu', 'Watak Kelahiran', 'Hari Naas', 'Jodoh Yang Cocok',
    'Arah Hadap Rumah Yang Cocok', 'Batu/Permata Yang Cocok', 'Pekerjaan Yang Cocok',
    'Sifat Berkaitan Hubungan Bisnis', 'Gambaran Rejeki (Hoki)',
    'Penghidupan Menurut Hari Lahir Ayah', 'Fluktuasi Rejeki/Hoki Menurut Primbon Pal Srigati',
    'Nasib & Rejeki'
];

const cache = new Map();
let lastRequestAt = 0;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clean = (s) => String(s ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
const clip = (s, n) => { const t = clean(s); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

function parseDateInput(raw) {
    const s = String(raw || '').trim();
    let y, mo, d;
    let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
    if (m) { d = Number(m[1]); mo = Number(m[2]); y = Number(m[3]); }
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) { y = Number(m[1]); mo = Number(m[2]); d = Number(m[3]); }
    if (![y, mo, d].every(Number.isFinite)) return null;
    if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return { day: d, month: mo, year: y, iso: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
}

async function politeWait() {
    const wait = lastRequestAt + 1200 - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = Date.now();
}

async function fetchPage(kind, url, { method = 'GET', form = null, cacheKey = '' } = {}) {
    const key = cacheKey || `${kind}:${url}:${form ? new URLSearchParams(form).toString() : ''}`;
    const cached = cache.get(key);
    const ttl = Math.max(1, Number(config.primbon?.cacheMinutes) || 10) * 60 * 1000;
    if (cached && Date.now() - cached.at < ttl) return cached.html;
    await politeWait();
    const timeout = Number(config.primbon?.timeoutMs) || 20000;
    const res = await fetch(url, {
        method,
        headers: {
            'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
            'Referer': SOURCES[kind] || BASE_URL,
            ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {})
        },
        body: form ? new URLSearchParams(form).toString() : undefined,
        signal: AbortSignal.timeout(timeout)
    });
    const html = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} dari primbon.com`);
    if (/just a moment|checking your browser|verify you are human/i.test(html) && !/PRIMBON/i.test(html)) {
        throw new Error('primbon.com meminta verifikasi browser/captcha.');
    }
    cache.set(key, { html, at: Date.now() });
    if (cache.size > 100) cache.delete(cache.keys().next().value);
    return html;
}

function nodesToText($, nodes) {
    const html = nodes.map((n) => $.html(n)).join('');
    const doc = cheerio.load(`<div id="root">${html}</div>`);
    doc('#root br').replaceWith('\n');
    return clean(doc('#root').text());
}

function parseWeton(html) {
    const $ = cheerio.load(html);
    const nodes = $('#body').contents().toArray();
    const start = nodes.findIndex((n) => n.type === 'tag' && n.tagName === 'h1' && /Tgl\./i.test($(n).text()));
    if (start < 0) throw new Error('Hasil weton tidak ditemukan di halaman primbon.com.');
    let end = nodes.findIndex((n, i) => i > start && n.type === 'tag' && n.tagName === 'h1');
    if (end < 0) end = nodes.length;
    const title = clean($(nodes[start]).text());
    const known = new Set(WETON_LABELS);
    const sections = {};
    let current = null;
    for (const node of nodes.slice(start + 1, end)) {
        if (node.type === 'tag' && node.tagName === 'b') {
            const label = clean($(node).text());
            if (known.has(label)) { current = label; sections[label] = []; continue; }
        }
        if (!current) continue;
        if (node.type === 'tag' && node.tagName === 'br') continue;
        const text = clean($(node).text());
        if (text && text !== 'Cek disini ⟿') sections[current].push(text);
    }
    const cleaned = {};
    for (const [k, v] of Object.entries(sections)) {
        const joined = clean(v.join('\n'));
        if (joined) cleaned[k] = joined;
    }
    return {
        title,
        weton: title.split(',')[0].trim(),
        sections: cleaned,
        source: SOURCES.weton
    };
}

async function weton(dateInput) {
    const d = typeof dateInput === 'object' && dateInput ? dateInput : parseDateInput(dateInput);
    if (!d) throw new Error('Tanggal lahir tidak valid. Gunakan format DD-MM-YYYY.');
    const html = await fetchPage('weton', `${BASE_URL}/weton_jawa.php`, {
        method: 'POST',
        form: { tgl: d.day, bln: d.month, thn: d.year, submit: 'Cek WETON JAWA »' },
        cacheKey: `weton:${d.iso}`
    });
    return { ...parseWeton(html), date: d };
}

function parseJodoh(html) {
    const $ = cheerio.load(html);
    const people = [];
    $('#body i').each((i, el) => {
        const raw = clean($(el).text());
        if (!/^Tgl\.\s*Lahir:/i.test(raw)) return;
        const name = clean($(el).prevAll('b').first().text()) || `Orang ${people.length + 1}`;
        people.push({ name, birth: raw.replace(/^Tgl\.\s*Lahir:\s*/i, '').trim() });
    });
    const nodes = $('#body').contents().toArray();
    const start = nodes.findIndex((n) => n.type === 'tag' && n.tagName === 'h1' && /^RAMALAN JODOH$/i.test(clean($(n).text())));
    let end = nodes.findIndex((n, i) => i > start && n.type === 'tag' && n.tagName === 'h1' && /MENURUT WETON JAWA/i.test(clean($(n).text())));
    if (start < 0) throw new Error('Hasil ramalan jodoh tidak ditemukan di halaman primbon.com.');
    if (end < 0) end = nodes.length;
    const text = nodesToText($, nodes.slice(start, end));
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const petung = [];
    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^(\d+)\.\s+(.+)$/);
        if (!m) continue;
        const no = Number(m[1]);
        const basis = m[2].trim();
        let desc = '';
        let score = '';
        for (let j = i + 1; j < lines.length; j++) {
            if (/^Skor kecocokan:/i.test(lines[j])) { score = lines[j].replace(/^Skor kecocokan:\s*/i, '').trim(); break; }
            if (/^KECOCOKAN JODOH/i.test(lines[j]) || /^HASIL RAMALAN/i.test(lines[j])) break;
            desc = desc ? `${desc} ${lines[j]}` : lines[j];
        }
        if (score) petung.push({ no, basis, desc: desc.trim(), score });
    }
    const percent = (text.match(/Kecocokan:\s*([0-9.,]+%)/) || [])[1] || '';
    const totalScore = (text.match(/Total skor:\s*([0-9/]+)/) || [])[1] || '';
    const starMatch = text.match(/(★+)([0-9.]+)\/5 bintang/);
    return {
        people,
        petung,
        summary: {
            stars: starMatch ? starMatch[1] : '',
            average: starMatch ? starMatch[2] : '',
            percent,
            totalScore
        },
        source: SOURCES.jodoh
    };
}

async function jodoh({ name1, date1, name2, date2 }) {
    const d1 = typeof date1 === 'object' && date1 ? date1 : parseDateInput(date1);
    const d2 = typeof date2 === 'object' && date2 ? date2 : parseDateInput(date2);
    if (!d1 || !d2) throw new Error('Tanggal lahir tidak valid. Gunakan format DD-MM-YYYY.');
    const n1 = clean(name1).slice(0, 60) || 'Orang 1';
    const n2 = clean(name2).slice(0, 60) || 'Orang 2';
    const html = await fetchPage('jodoh', `${BASE_URL}/ramalan_jodoh.php`, {
        method: 'POST',
        form: {
            nama1: n1, tgl1: d1.day, bln1: d1.month, thn1: d1.year,
            nama2: n2, tgl2: d2.day, bln2: d2.month, thn2: d2.year,
            submit: 'CEK RAMALAN JODOH »'
        },
        cacheKey: `jodoh:${n1}:${d1.iso}:${n2}:${d2.iso}`
    });
    return parseJodoh(html);
}

function parseMimpi(html, query) {
    const $ = cheerio.load(html);
    const items = [];
    $('#body .tm-result-card').each((i, el) => {
        const $el = $(el);
        items.push({
            rank: clean($el.find('.tm-rank').text()),
            score: clean($el.find('.tm-score').text()),
            title: clean($el.find('.tm-result-title').text()),
            meaning: clean($el.find('.tm-result-meaning').text())
        });
    });
    return {
        query,
        info: clean($('#body .tm-result-info').text()).replace(/\s+/g, ' '),
        noResult: clean($('#body .tm-no-result').text()),
        items,
        source: SOURCES.mimpi
    };
}

async function mimpi(query) {
    const q = clean(query).slice(0, 120);
    if (q.length < 2) throw new Error('Kata kunci mimpi minimal 2 karakter.');
    const url = `${BASE_URL}/tafsir_mimpi.php?${new URLSearchParams({ mimpi: q, submit: '1' })}`;
    const html = await fetchPage('mimpi', url, { cacheKey: `mimpi:${q.toLowerCase()}` });
    return parseMimpi(html, q);
}

function parseArtiNama(html) {
    const $ = cheerio.load(html);
    const nodes = $('#body').contents().toArray();
    const start = nodes.findIndex((n) => n.type === 'tag' && n.tagName === 'h1' && /ARTI NAMA/i.test(clean($(n).text())));
    if (start < 0) throw new Error('Hasil arti nama tidak ditemukan di halaman primbon.com.');
    let end = nodes.findIndex((n, i) => i > start && n.type === 'tag' && (n.tagName === 'table' || n.tagName === 'h1'));
    if (end < 0) end = nodes.length;
    const text = nodesToText($, nodes.slice(start + 1, end));
    const name = (text.match(/Nama\s+(.+?),\s+memiliki arti:/i) || [])[1] || '';
    return { name: clean(name), text, source: SOURCES.nama };
}

async function artiNama(input) {
    const name = clean(input).slice(0, 60);
    if (name.length < 1) throw new Error('Nama tidak boleh kosong.');
    const url = `${BASE_URL}/arti_nama.php?${new URLSearchParams({ nama1: name, proses: 'Submit!' })}`;
    const html = await fetchPage('nama', url, { cacheKey: `nama:${name.toLowerCase()}` });
    return parseArtiNama(html);
}

function resetCache() {
    cache.clear();
    lastRequestAt = 0;
}

module.exports = {
    BASE_URL, SOURCES, WETON_LABELS,
    parseDateInput, parseWeton, parseJodoh, parseMimpi, parseArtiNama,
    weton, jodoh, mimpi, artiNama, clip, clean, resetCache
};
