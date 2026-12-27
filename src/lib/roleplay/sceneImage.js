const pinterest = require('../services/pinterest');
const { logWarn } = require('../core/logger');

const SEARCH_TTL = 30 * 60 * 1000;
const IMAGE_TTL = 2 * 60 * 60 * 1000;
const MAX_SEARCH = 30;
const MAX_IMAGE = 20;
const searches = new Map();
const images = new Map();

function shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

function sizedUrl(url) {
    const value = String(url || '');
    if (!/i\.pinimg\.com/i.test(value)) return value;
    return value
        .replace('/originals/', '/736x/')
        .replace(/\.png(\?|$)/i, '.jpg$1');
}

async function searchPins(query) {
    const key = String(query || '').trim();
    if (!key) return [];
    const found = searches.get(key);
    if (found && Date.now() - found.at < SEARCH_TTL) return found.results;
    const data = await pinterest.search(key, { pageSize: 10 });
    if (searches.size >= MAX_SEARCH) searches.delete(searches.keys().next().value);
    searches.set(key, { results: data.results || [], at: Date.now() });
    return data.results || [];
}

async function loadImage(url) {
    const found = images.get(url);
    if (found && Date.now() - found.at < IMAGE_TTL) return found.buffer;
    const buffer = await pinterest.downloadMedia(url, { retries: 1, timeout: 20000 });
    if (!buffer?.length) throw new Error('Gambar kosong');
    if (images.size >= MAX_IMAGE) images.delete(images.keys().next().value);
    images.set(url, { buffer, at: Date.now() });
    return buffer;
}

async function getSceneImage(query, { tries = 4 } = {}) {
    try {
        const results = await searchPins(query);
        const photos = shuffle((results || []).filter((pin) =>
            pin?.image && pin.type !== 'video' && pin.type !== 'gif'
        ));
        for (const pin of photos.slice(0, tries)) {
            const candidates = [...new Set([
                sizedUrl(pin.image),
                pin.image,
                pin.thumbnail
            ].filter(Boolean))];
            for (const url of candidates) {
                try {
                    const buffer = await loadImage(url);
                    return { buffer, pin, url };
                } catch {
                }
            }
        }
    } catch (err) {
        logWarn('ROLEPLAY', `Gambar Pinterest gagal: ${err?.message || err}`);
    }
    return null;
}

module.exports = { getSceneImage, sizedUrl };
