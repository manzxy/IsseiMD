'use strict';

const axios = require('axios');
const cheerio = require('cheerio');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

const BASE = 'https://myanimelist.net';
const UA = 'Mozilla/5.0 (compatible; IsseiMD/8.11.2; +https://manzxy.biz.id)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const http = axios.create({
    baseURL: BASE,
    timeout: 45000,
    maxContentLength: 25 * 1024 * 1024,
    maxBodyLength: 25 * 1024 * 1024,
    headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: BASE + '/',
    },
});

function absUrl(value) {
    if (!value) return null;
    const text = String(value).trim();
    if (text.startsWith('//')) return 'https:' + text;
    if (text.startsWith('/')) return BASE + text;
    return text;
}

function fullImage(value) {
    const url = absUrl(value);
    if (!url) return null;
    const cleanUrl = url.split('?')[0];
    if (/questionmark/i.test(cleanUrl)) return null;
    return cleanUrl.replace(/\/r\/\d+x\d+\/images\//, '/images/');
}

function parseCount(value) {
    const digits = String(value ?? '').replace(/[^\d]/g, '');
    return digits ? Number(digits) : 0;
}

async function fetchHtml(path, { retries = 3 } = {}) {
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const { data } = await http.get(path);
            return data;
        } catch (error) {
            lastError = error;
            const status = error.response?.status;
            const retryable = !status || [202, 403, 408, 425, 429, 500, 502, 503, 504].includes(status);
            if (!retryable || attempt === retries) break;
            await sleep(1200 * (attempt + 1));
        }
    }
    const status = lastError?.response?.status;
    const wrapped = new Error(
        status
            ? `MyAnimeList HTTP ${status} untuk ${path}`
            : `Gagal mengambil ${path}: ${lastError?.message || 'unknown error'}`
    );
    wrapped.status = status;
    throw wrapped;
}

async function fetchCurl(path) {
    const url = /^https?:/i.test(path) ? path : BASE + path;
    const { stdout } = await execFileAsync('curl', [
        '-sS',
        '-L',
        '--compressed',
        '--max-time',
        '45',
        '-A',
        UA,
        '-H',
        'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        '-H',
        'Accept-Language: en-US,en;q=0.9',
        '-H',
        `Referer: ${BASE}/`,
        url,
    ], {
        maxBuffer: 30 * 1024 * 1024,
        timeout: 50000,
    });
    return stdout;
}

function parseAnimeList(html) {
    const $ = cheerio.load(html);
    const out = [];
    const seen = new Set();

    $('tr.ranking-list').each((_, element) => {
        const $row = $(element);
        const $link = $row.find('h3.anime_ranking_h3 a[href*="/anime/"]').first();
        const href = absUrl($link.attr('href'));
        const id = Number((String(href || '').match(/\/anime\/(\d+)/) || [])[1]);
        if (!id || seen.has(id)) return;

        const $image = $row.find('a.hoverinfo_trigger img, img.lazyload').first();
        const thumb = absUrl($image.attr('data-src') || $image.attr('src'));
        const rank = Number(clean($row.find('.rank .top-anime-rank-text, .rank').first().text())) || null;
        const scoreText = clean($row.find('.score .score-label, .score').first().text());

        const infoHtml = $row.find('.information').first().html() || '';
        const infoLines = infoHtml
            .split(/<br\s*\/?>/i)
            .map((line) => clean(cheerio.load(line).text()))
            .filter(Boolean);
        const firstLine = infoLines[0] || '';
        const type = clean(firstLine.split('(')[0]) || null;
        const episodesMatch = firstLine.match(/(\d+)\s*eps/i);

        seen.add(id);
        out.push({
            id,
            rank,
            title: clean($link.text()) || clean($image.attr('alt')).replace(/^Anime:\s*/i, ''),
            score: /^\d/.test(scoreText) ? scoreText : null,
            type,
            episodes: episodesMatch ? Number(episodesMatch[1]) : null,
            image: fullImage(thumb),
            thumbnail: thumb,
            url: href,
        });
    });

    return out;
}

function parseCharacters(html) {
    const $ = cheerio.load(html);
    const out = new Map();

    $('table.js-anime-character-table').each((_, element) => {
        const $table = $(element);
        const $link = $table.find('a[href*="/character/"]').first();
        const href = absUrl($link.attr('href'));
        const id = Number((String(href || '').match(/\/character\/(\d+)/) || [])[1]);
        if (!id || out.has(id)) return;

        const $image = $link.find('img').first().length
            ? $link.find('img').first()
            : $table.find('img').first();
        const thumb = absUrl($image.attr('data-src') || $image.attr('src'));
        const name = clean(
            $table.find('h3.h3_character_name').first().text()
            || $image.attr('alt')
            || $link.text()
        );
        if (!name) return;

        let role = null;
        $table.find('.spaceit_pad').each((__, pad) => {
            const text = clean($(pad).text());
            if (text === 'Main' || text === 'Supporting') role = text;
        });

        let favorites = parseCount($table.find('.js-anime-character-favorites').first().text());
        if (!favorites) {
            const match = clean($table.text()).match(/([\d,]+)\s+Favorites/i);
            if (match) favorites = parseCount(match[1]);
        }

        out.set(id, {
            id,
            name,
            image: fullImage(thumb),
            thumbnail: thumb,
            url: href,
            role,
            favorites,
        });
    });

    return [...out.values()];
}

async function getTopAnimePage(offset = 0) {
    const html = await fetchHtml(`/topanime.php?limit=${Math.max(0, Number(offset) || 0)}`);
    return parseAnimeList(html);
}

async function getAnimeCharacters(idOrUrl) {
    const value = String(idOrUrl || '');
    const path = /^https?:/i.test(value)
        ? value.replace(/\/+$/, '') + '/characters'
        : `/anime/${encodeURIComponent(value)}/characters`;

    let lastError;
    for (let attempt = 0; attempt < 4; attempt++) {
        let html = '';
        try {
            html = await fetchCurl(path);
            if (/js-anime-character-container|js-anime-character-table/.test(html)) {
                return parseCharacters(html);
            }
            lastError = new Error(`Halaman karakter via curl tidak valid untuk ${path}`);
        } catch (error) {
            lastError = error;
        }

        try {
            html = await fetchHtml(path, { retries: 1 });
            if (/js-anime-character-container|js-anime-character-table/.test(html)) {
                return parseCharacters(html);
            }
            lastError = new Error(`Halaman karakter tidak valid atau kosong untuk ${path}`);
        } catch (error) {
            lastError = error;
        }

        await sleep(2000 * (attempt + 1));
    }
    throw lastError;
}

module.exports = {
    BASE,
    fetchHtml,
    fetchCurl,
    fullImage,
    parseAnimeList,
    parseCharacters,
    getTopAnimePage,
    getAnimeCharacters,
};
