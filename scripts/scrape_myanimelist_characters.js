#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const mal = require('../src/lib/services/myanimelist');

const OUT = path.join(__dirname, '..', 'database', 'myanimelist_characters.json');
const args = process.argv.slice(2);

function option(name, fallback) {
    const index = args.indexOf(name);
    return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback;
}

const LIMIT = Math.max(50, Number(option('--limit', 500)) || 500);
const WORKERS = Math.max(1, Math.min(4, Number(option('--workers', 2)) || 2));
const DELAY = Math.max(0, Number(option('--delay', 500)) || 500);
const PAGE_SIZE = 50;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => new Date().toISOString();

function createData() {
    return {
        source: mal.BASE,
        scraped_at: null,
        target_anime: LIMIT,
        list_complete: false,
        pages: {},
        anime: {},
        characters: {},
        stats: {
            anime_fetched: 0,
            skipped_no_image: 0,
        },
    };
}

function load() {
    try {
        const parsed = JSON.parse(fs.readFileSync(OUT, 'utf8'));
        parsed.pages = parsed.pages || {};
        parsed.anime = parsed.anime || {};
        parsed.characters = parsed.characters || {};
        parsed.stats = parsed.stats || {};
        if (!Number.isFinite(parsed.stats.anime_fetched)) parsed.stats.anime_fetched = 0;
        if (!Number.isFinite(parsed.stats.skipped_no_image)) parsed.stats.skipped_no_image = 0;
        parsed.target_anime = LIMIT;
        return parsed;
    } catch {
        return createData();
    }
}

function save(data) {
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(data));
}

async function scrapeList(data) {
    if (data.list_complete) {
        console.log(`[skip] daftar Top ${LIMIT} anime sudah lengkap`);
        return;
    }

    for (let offset = 0; offset < LIMIT; offset += PAGE_SIZE) {
        const pageKey = String(offset);
        if (data.pages[pageKey] !== undefined) {
            console.log(`[skip] halaman ranking offset ${offset} sudah ada`);
            continue;
        }

        const items = await mal.getTopAnimePage(offset);
        let accepted = 0;
        for (const item of items) {
            if (accepted >= PAGE_SIZE || offset + accepted >= LIMIT) break;
            const previous = data.anime[item.id] || {};
            data.anime[item.id] = {
                ...previous,
                ...item,
                characters_fetched_at: previous.characters_fetched_at || null,
                character_count: previous.character_count || 0,
            };
            accepted++;
        }
        data.pages[pageKey] = accepted;
        save(data);
        console.log(`[list] offset ${offset}: ${accepted} anime, total ${Object.keys(data.anime).length}`);
        if (items.length < PAGE_SIZE) break;
        await sleep(DELAY);
    }

    data.list_complete = true;
    save(data);
    console.log(`[ok] daftar anime selesai: ${Object.keys(data.anime).length}`);
}

async function scrapeCharacters(data) {
    const pending = Object.values(data.anime)
        .sort((a, b) => (a.rank || Number.MAX_SAFE_INTEGER) - (b.rank || Number.MAX_SAFE_INTEGER))
        .filter((item) => !item.characters_fetched_at);

    if (!pending.length) {
        console.log('[skip] karakter semua anime sudah diambil');
        return;
    }

    console.log(`[start] mengambil karakter ${pending.length} anime (${WORKERS} worker, delay ${DELAY}ms)`);
    let next = 0;
    let done = 0;

    async function worker() {
        while (next < pending.length) {
            const item = pending[next++];
            try {
                const characters = await mal.getAnimeCharacters(item.url);
                let withImage = 0;
                for (const character of characters) {
                    if (!character.image) {
                        data.stats.skipped_no_image++;
                        continue;
                    }
                    withImage++;
                    const existing = data.characters[character.id] || {
                        id: character.id,
                        name: character.name,
                        image: character.image,
                        thumbnail: character.thumbnail,
                        url: character.url,
                        role: character.role,
                        favorites: 0,
                        anime: [],
                    };
                    existing.name = character.name;
                    existing.image = character.image;
                    existing.thumbnail = character.thumbnail;
                    existing.url = character.url;
                    existing.favorites = Math.max(existing.favorites || 0, character.favorites || 0);
                    if (character.role === 'Main' || !existing.role) existing.role = character.role;
                    if (!existing.anime.some((entry) => entry.id === item.id)) {
                        existing.anime.push({
                            id: item.id,
                            title: item.title,
                            role: character.role,
                        });
                    }
                    data.characters[character.id] = existing;
                }
                item.characters_fetched_at = now();
                item.character_count = withImage;
                delete item.error;
                data.stats.anime_fetched++;
            } catch (error) {
                item.error = error.message;
                console.log(`[fail] ${item.rank || '?'} ${item.title}: ${error.message}`);
            }

            done++;
            if (done % 10 === 0 || done === pending.length) {
                save(data);
                console.log(
                    `[progress] ${done}/${pending.length} anime | `
                    + `${Object.keys(data.characters).length} karakter | `
                    + `gagal ${Object.values(data.anime).filter((a) => a.error).length}`
                );
            }
            await sleep(DELAY);
        }
    }

    await Promise.all(Array.from({ length: WORKERS }, worker));
    save(data);
}

function finalize(data) {
    const anime = Object.values(data.anime);
    const characters = Object.values(data.characters);
    data.scraped_at = now();
    data.list_complete = true;
    data.stats.anime_total = anime.length;
    data.stats.anime_done = anime.filter((item) => item.characters_fetched_at).length;
    data.stats.anime_failed = anime.filter((item) => item.error && !item.characters_fetched_at).length;
    data.stats.characters_total = characters.length;
    data.stats.characters_with_image = characters.filter((item) => item.image).length;
    data.stats.main_characters = characters.filter((item) => item.role === 'Main').length;
    data.stats.supporting_characters = characters.filter((item) => item.role === 'Supporting').length;
    save(data);

    console.log(`[done] anime ${data.stats.anime_done}/${data.stats.anime_total} | karakter ${data.stats.characters_total} | gambar ${data.stats.characters_with_image}`);
    console.log(`[file] ${OUT} (${(fs.statSync(OUT).size / 1024 / 1024).toFixed(2)} MB)`);
}

(async () => {
    console.log(`[target] Top ${LIMIT} anime -> ${OUT}`);
    const data = load();
    await scrapeList(data);
    await scrapeCharacters(data);
    finalize(data);
})().catch((error) => {
    console.error(`[fatal] ${error.stack || error.message}`);
    process.exitCode = 1;
});
