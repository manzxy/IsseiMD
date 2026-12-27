#!/usr/bin/env node
/**
 * Scrape katalog LENGKAP komiktap.info → database/komiktap_catalog.json
 *
 * Tahap: (1) enumerasi semua URL manga dari manga-sitemap*.xml,
 *        (2) detail tiap manga (judul, meta, genre, SEMUA chapter).
 * Resumable: progres disimpan tiap 25 detail.
 *
 * Pakai: node scripts/scrape_komiktap_catalog.js [--delay 150] [--workers 4]
 */
const fs = require('fs');
const path = require('path');
const komiktap = require('../src/lib/services/komiktap');

const OUT = path.join(__dirname, '..', 'database', 'komiktap_catalog.json');
const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : def;
};
const DELAY = Number(opt('--delay', 150)) || 150;
const WORKERS = Number(opt('--workers', 4)) || 4;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();

function load() {
    try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); }
    catch { return { source: komiktap.BASE, url_index: null, manga: {} }; }
}
function save(data) {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(data));
}

async function buildIndex(data) {
    if (data.url_index) { console.log(`[*] index URL sudah ada (${data.url_index.length}), dilewati`); return; }
    const urls = [];
    for await (const u of komiktap.walkCatalogUrls()) {
        urls.push(u);
        if (urls.length % 500 === 0) console.log(`[*] ${urls.length} URL...`);
    }
    data.url_index = urls;
    save(data);
    console.log(`[✓] index: ${urls.length} manga`);
}

async function scrapeDetails(data) {
    const pending = data.url_index.filter((u) => !data.manga[komiktap.slugOf(u)]?.detail_fetched_at);
    if (!pending.length) { console.log('[*] semua detail sudah ada, dilewati'); return; }
    console.log(`[*] mengambil detail ${pending.length} manga (${WORKERS} worker)...`);
    let done = 0;
    let idx = 0;
    const worker = async () => {
        while (idx < pending.length) {
            const url = pending[idx++];
            const slug = komiktap.slugOf(url);
            try {
                const detail = await komiktap.getManga(url);
                data.manga[slug] = { ...detail, detail_fetched_at: now() };
            } catch (e) {
                data.manga[slug] = { ...(data.manga[slug] || {}), url, error: e.message, detail_fetched_at: null };
                console.log(`[!] ${slug}: ${e.message}`);
            }
            done++;
            if (done % 25 === 0 || done === pending.length) {
                save(data);
                console.log(`[*] detail ${done}/${pending.length}`);
            }
            await sleep(DELAY);
        }
    };
    await Promise.all(Array.from({ length: WORKERS }, worker));
    save(data);
}

(async () => {
    console.log(`[*] target ${OUT}`);
    const data = load();
    await buildIndex(data);
    await scrapeDetails(data);
    const list = Object.values(data.manga);
    const ok = list.filter((m) => m.detail_fetched_at).length;
    const chapters = list.reduce((n, m) => n + (m.chapters?.length || 0), 0);
    console.log(`[✓] selesai: ${ok}/${data.url_index.length} manga lengkap, ${chapters} chapter tercatat`);
})().catch((e) => {
    console.error('[!] gagal:', e.message);
    process.exit(1);
});
