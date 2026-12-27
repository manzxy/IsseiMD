const fs = require('fs');
const path = require('path');

const DATA_PATH = path.join(__dirname, '..', '..', '..', 'database', 'myanimelist_characters.json');
const GENDER_PATH = path.join(__dirname, '..', '..', '..', 'database', 'myanimelist_genders.json');
const FAMOUS_MIN_FAVORITES = 5000;
const ALIASES = {
    '497': ['Artoria Pendragon', 'Altria Pendragon'],
    '36765': ['Kirito'],
    '137825': ['Tanya Degurechaff'],
    '2063': ['Youko Littner'],
    '16057': ['Nikaido'],
    '132966': ['Lucy Montgomery'],
    '2767': ['Tsunade Senju'],
    '502': ['Medusa'],
    '117921': ['Toshinori Yagi'],
    '174185': ['Sung Jin-Woo', 'Jin-U Seong']
};
let cache = null;

function normalize(value) {
    return String(value || '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function tokenKey(tokens) {
    return [...tokens].sort().join(' ');
}

function nameWordsOf(character) {
    if (!character.nameWords) {
        character.nameWords = [...new Set(`${character.nameNorm} ${character.displayNorm} ${(character.aliases || []).join(' ')}`.split(' ').filter(Boolean))];
    }
    return character.nameWords;
}

function searchWordsOf(character) {
    if (!character.searchWords) character.searchWords = character.searchNorm.split(' ').filter(Boolean);
    return character.searchWords;
}

function wordHit(words, token) {
    for (const word of words) {
        if (word === token || (token.length >= 3 && word.startsWith(token))) return true;
    }
    return false;
}

function displayName(raw) {
    const text = String(raw || '').trim();
    const comma = text.indexOf(',');
    if (comma < 0) return text;
    const family = text.slice(0, comma).trim();
    const given = text.slice(comma + 1).trim();
    if (!family || !given) return text;
    if (/^[A-Z][a-z'’-]+(?:\s+[A-Z]\.?)+$/.test(family)) return `${family} ${given}`;
    return `${given} ${family}`;
}

function load() {
    if (cache) return cache;
    if (!fs.existsSync(DATA_PATH)) throw new Error('Dataset karakter MyAnimeList belum tersedia.');
    const raw = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
    const genderMap = fs.existsSync(GENDER_PATH) ? JSON.parse(fs.readFileSync(GENDER_PATH, 'utf8')) : {};
    const animeMap = raw.anime || {};
    const ranks = new Map();
    for (const anime of Object.values(animeMap)) {
        ranks.set(String(anime.id), Number(anime.rank) || 999999);
    }

    const chars = [];
    const byId = new Map();
    for (const item of Object.values(raw.characters || {})) {
        const id = String(item.id);
        const name = displayName(item.malName || item.name);
        const malName = String(item.malName || item.name || '');
        const nameNorm = normalize(malName);
        const displayNorm = normalize(name);
        const anime = [];
        let primary = null;
        for (const entry of item.anime || []) {
            const animeId = String(entry.id);
            const rank = ranks.get(animeId) ?? 999999;
            const title = String(entry.title || animeMap[animeId]?.title || '');
            anime.push({ id: animeId, title, role: entry.role || '' });
            if (!primary || rank < primary.rank) primary = { id: animeId, title, rank };
        }
        const aliases = (ALIASES[id] || []).map(normalize).filter(Boolean);
        const record = {
            id,
            name,
            malName,
            gender: String(genderMap[id] || item.gender || '').toLowerCase(),
            aliases,
            image: item.image || item.thumbnail || '',
            thumbnail: item.thumbnail || '',
            url: item.url || '',
            role: item.role || '',
            favorites: Number(item.favorites) || 0,
            famous: (Number(item.favorites) || 0) >= FAMOUS_MIN_FAVORITES,
            anime,
            animeTitle: primary?.title || anime[0]?.title || '-',
            animeRank: primary?.rank ?? 999999,
            nameNorm,
            displayNorm,
            nameKey: tokenKey(nameNorm.split(' ').filter(Boolean)),
            searchNorm: `${nameNorm} ${displayNorm} ${aliases.join(' ')} ${anime.map((a) => normalize(a.title)).join(' ')}`.trim()
        };
        chars.push(record);
        byId.set(id, record);
    }

    const popular = [...chars].sort((a, b) => b.favorites - a.favorites || a.name.localeCompare(b.name));
    const famous = popular.filter((char) => char.famous);
    const byGender = {};
    for (const gender of ['female', 'male']) {
        const list = popular.filter((char) => char.gender === gender);
        const famousList = list.filter((char) => char.famous);
        const animeIds = new Set();
        for (const char of list) for (const entry of char.anime || []) animeIds.add(String(entry.id));
        byGender[gender] = {
            popular: list,
            famous: famousList,
            total: list.length,
            famousTotal: famousList.length,
            animeCount: animeIds.size
        };
    }
    cache = {
        chars,
        byId,
        popular,
        famous,
        byGender,
        total: chars.length,
        famousTotal: famous.length,
        animeCount: Object.keys(animeMap).length,
        famousMinFavorites: FAMOUS_MIN_FAVORITES
    };
    return cache;
}

function search(query, limit = 8, gender = '', page = 1) {
    const data = load();
    const rawQuery = String(query || '').trim();
    const targetGender = String(gender || '').toLowerCase();
    const allowed = (char) => !targetGender || char.gender === targetGender;
    const perPage = Math.max(1, Number(limit) || 8);
    const pageOf = (list, total) => {
        const totalPages = Math.max(1, Math.ceil(total / perPage));
        const current = Math.min(Math.max(1, Number(page) || 1), totalPages);
        const start = (current - 1) * perPage;
        return { items: list.slice(start, start + perPage), page: current, totalPages, perPage };
    };
    if (!rawQuery) {
        const pool = targetGender ? (data.byGender[targetGender]?.popular || []) : data.popular;
        return { ...pageOf(pool, pool.length), exact: null, total: pool.length, direct: false };
    }

    const directMatch = rawQuery.match(/^#?(\d+)$/);
    if (directMatch) {
        const direct = data.byId.get(directMatch[1]);
        if (!direct) return { items: [], exact: null, total: 0, direct: true, page: 1, totalPages: 1, perPage };
        if (!allowed(direct)) {
            return {
                items: [],
                exact: null,
                total: 0,
                direct: true,
                wrongGender: Boolean(direct.gender),
                targetCharacter: direct,
                page: 1,
                totalPages: 1,
                perPage
            };
        }
        return { items: [direct], exact: direct, total: 1, direct: true, page: 1, totalPages: 1, perPage };
    }

    const qNorm = normalize(rawQuery);
    if (!qNorm) return { items: [], exact: null, total: 0, direct: false, page: 1, totalPages: 1, perPage };
    const qTokens = qNorm.split(' ').filter(Boolean);
    const qKey = tokenKey(qTokens);
    const scored = [];

    for (const char of data.chars) {
        if (!allowed(char)) continue;
        const nameWords = nameWordsOf(char);
        const searchWords = searchWordsOf(char);
        let score = 0;
        let strong = false;

        if (char.nameKey === qKey || char.nameNorm === qNorm || char.displayNorm === qNorm) {
            score = 1000;
            strong = true;
        } else {
            const nameHits = qTokens.filter((token) => wordHit(nameWords, token)).length;
            const allHits = qTokens.filter((token) => wordHit(searchWords, token)).length;

            if (allHits === qTokens.length) {
                if (char.nameNorm.startsWith(qNorm) || char.displayNorm.startsWith(qNorm)) score += 250;
                if (nameHits === qTokens.length) {
                    score += 180 + qTokens.length * 10;
                    strong = true;
                } else {
                    score += 60 + qTokens.length * 5;
                }
                if (char.nameNorm.includes(qNorm) || char.displayNorm.includes(qNorm)) score += 80;
            } else if (qTokens.length >= 2 && nameHits >= 1 && nameHits >= qTokens.length - 1) {
                score = 50 + nameHits * 20;
            }
        }

        if (score > 0) scored.push({ char, score, strong });
    }

    scored.sort((a, b) => b.score - a.score || b.char.favorites - a.char.favorites || a.char.name.localeCompare(b.char.name));
    const strongList = scored.filter((entry) => entry.strong).map((entry) => entry.char);
    const paged = pageOf(scored.map((entry) => entry.char), scored.length);
    return {
        ...paged,
        exact: strongList.length === 1 ? strongList[0] : null,
        total: scored.length,
        direct: false
    };
}

function page(pageNumber = 1, perPage = 8, gender = '', { famousOnly = false } = {}) {
    const data = load();
    const targetGender = String(gender || '').toLowerCase();
    const group = targetGender ? data.byGender[targetGender] : null;
    const allPool = group ? group.popular : data.popular;
    const famousPool = group ? group.famous : data.famous;
    const pool = famousOnly ? famousPool : allPool;
    const total = pool.length;
    const totalAll = allPool.length;
    const animeCount = group ? group.animeCount : data.animeCount;
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const current = Math.min(Math.max(1, Number(pageNumber) || 1), totalPages);
    const start = (current - 1) * perPage;
    return {
        items: pool.slice(start, start + perPage),
        page: current,
        perPage,
        totalPages,
        total,
        totalAll,
        animeCount,
        famousOnly
    };
}

function get(id) {
    return load().byId.get(String(id)) || null;
}

module.exports = { load, search, page, get, normalize, displayName, DATA_PATH, FAMOUS_MIN_FAVORITES };
