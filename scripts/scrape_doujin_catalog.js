#!/usr/bin/env node
/**
 * Scrape katalog LENGKAP doujin.desu.xxx → database/doujin_catalog.json
 *
 * Dua tahap, resumable (progres disimpan tiap halaman / tiap 10 detail):
 *   1. daftar katalog  : semua halaman /api/manga (paginasi offset)
 *   2. detail manga    : semua chapter per judul (/api/manga/<slug>)
 *
 * Pakai: node scripts/scrape_doujin_catalog.js [--details] [--delay 300]
 */
const fs = require('fs');
const path = require('path');
const desu = require('../src/lib/services/desu');

const OUT = path.join(__dirname, '..', 'database', 'doujin_catalog.json');
const args = process.argv.slice(2);
const withDetails = args.includes('--details');
const delayArg = args.indexOf('--delay');
const DELAY = delayArg >= 0 ? Number(args[delayArg + 1]) || 300 : 300;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();

function load() {
    try {
        return JSON.parse(fs.readFileSync(OUT, 'utf8'));
    } catch {
        return { source: desu.BASE, list_scraped_at: null, total: 0, manga: {} };
    }
}

function save(data) {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(data));
}

async function scrapeList(data) {
    if (data.list_scraped_at) {
        console.log(`[*] daftar sudah lengkap (${data.total} manga), dilewati`);
        return;
    }
    let page = data.list_page || 1;
    for (;;) {
        const items = await desu.apiGet('/api/manga', { offset: (page - 1) * 50, limit: 50 });
        if (!items.length) break;
        for (const raw of items) {
            const m = desu.normalizeManga(raw);
            const prev = data.manga[m.slug] || {};
            data.manga[m.slug] = { ...m, detail_fetched_at: prev.detail_fetched_at || null };
        }
        data.total = Object.keys(data.manga).length;
        data.list_page = page + 1;
        save(data);
        console.log(`[*] halaman ${page}: +${items.length} → total ${data.total}`);
        page++;
        await sleep(DELAY);
    }
    data.list_scraped_at = now();
    data.total = Object.keys(data.manga).length;
    save(data);
    console.log(`[✓] daftar katalog selesai: ${data.total} manga`);
}

async function scrapeDetails(data) {
    const pending = Object.values(data.manga).filter((m) => !m.detail_fetched_at);
    if (!pending.length) {
        console.log('[*] semua detail sudah diambil, dilewati');
        return;
    }
    console.log(`[*] mengambil detail ${pending.length} manga...`);
    let done = 0;
    let idx = 0;
    const WORKERS = 4;
    const worker = async () => {
        while (idx < pending.length) {
            const item = pending[idx++];
            try {
                const detail = await desu.getManga(item.slug);
                data.manga[item.slug] = { ...detail, detail_fetched_at: now() };
            } catch (e) {
                console.log(`[!] ${item.slug}: ${e.message}`);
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
    console.log('[✓] detail selesai');
}

(async () => {
    console.log(`[*] target ${OUT}`);
    const data = load();
    await scrapeList(data);
    if (withDetails) await scrapeDetails(data);
    const chapters = Object.values(data.manga)
        .reduce((n, m) => n + (m.chapters?.length || 0), 0);
    console.log(`[✓] selesai: ${data.total} manga, ${chapters} chapter tercatat`);
})().catch((e) => {
    console.error('[!] gagal:', e.message);
    process.exit(1);
});
