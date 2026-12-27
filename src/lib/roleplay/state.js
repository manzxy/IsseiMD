const DEFAULTS = {
    enabled: true,
    minAge: 17,
    minLevel: 10,
    dateCooldownMs: 60 * 60 * 1000,
    maxTrust: 500,
    haremMax: 10,
    marriageTrust: 100
};
const SLOTS = ['waifu', 'husbu'];
const RELATION_LEVELS = [
    { key: 'kenalan', name: 'Kenalan', minTrust: 0 },
    { key: 'dekat', name: 'Dekat', minTrust: 25 },
    { key: 'pacar', name: 'Pacar', minTrust: 50 },
    { key: 'tunangan', name: 'Tunangan', minTrust: 75 }
];
const MOODS = {
    senang: { key: 'senang', label: 'Senang', emoji: '😊' },
    tenang: { key: 'tenang', label: 'Tenang', emoji: '😌' },
    kangen: { key: 'kangen', label: 'Kangen', emoji: '🥺' },
    bosan: { key: 'bosan', label: 'Bosan', emoji: '😐' },
    ngambek: { key: 'ngambek', label: 'Ngambek', emoji: '😤' }
};

function settings(config) {
    const raw = config?.roleplay && typeof config.roleplay === 'object' ? config.roleplay : {};
    const merged = { ...DEFAULTS, ...raw };
    const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
    return {
        enabled: merged.enabled !== false,
        minAge: num(merged.minAge, DEFAULTS.minAge),
        minLevel: num(merged.minLevel, DEFAULTS.minLevel),
        dateCooldownMs: num(merged.dateCooldownMs, DEFAULTS.dateCooldownMs),
        maxTrust: Math.max(1, num(merged.maxTrust, DEFAULTS.maxTrust)),
        haremMax: Math.max(2, num(merged.haremMax, DEFAULTS.haremMax)),
        marriageTrust: Math.max(1, num(merged.marriageTrust, DEFAULTS.marriageTrust))
    };
}

function ensure(user) {
    if (!user) return null;
    if (!user.roleplay || typeof user.roleplay !== 'object') user.roleplay = {};
    for (const slot of SLOTS) {
        const value = user.roleplay[slot];
        if (Array.isArray(value)) continue;
        user.roleplay[slot] = value && typeof value === 'object' ? [value] : [];
    }
    if (!user.roleplay.main || typeof user.roleplay.main !== 'object' || Array.isArray(user.roleplay.main)) user.roleplay.main = {};
    for (const slot of SLOTS) {
        const list = user.roleplay[slot];
        const mainId = String(user.roleplay.main[slot] || '');
        if (list.length && !list.some((partner) => String(partner.id) === mainId)) {
            user.roleplay.main[slot] = String(list[0].id);
        }
        if (!list.length) user.roleplay.main[slot] = '';
    }
    return user.roleplay;
}

function partnersOf(user, slot) {
    const rp = ensure(user);
    if (!rp || !SLOTS.includes(slot)) return [];
    return Array.isArray(rp[slot]) ? rp[slot] : [];
}

function primaryPartner(user, slot) {
    const list = partnersOf(user, slot);
    if (!list.length) return null;
    const mainId = String(user.roleplay?.main?.[slot] || '');
    return list.find((partner) => String(partner.id) === mainId) || list[0];
}

function setPrimaryPartner(user, slot, id) {
    const list = partnersOf(user, slot);
    const found = list.find((partner) => String(partner.id) === String(id));
    if (!found) return false;
    ensure(user).main[slot] = String(found.id);
    return true;
}

function findPartner(user, slot, query) {
    const list = partnersOf(user, slot);
    const raw = String(query ?? '').trim();
    if (!raw || !list.length) return null;
    if (/^\d{1,3}$/.test(raw)) {
        const item = list[Number(raw) - 1];
        if (item) return item;
    }
    const catalog = require('./catalog');
    const id = raw.replace(/^#/, '');
    const byId = list.find((partner) => String(partner.id) === id);
    if (byId) return byId;
    const qNorm = catalog.normalize(raw);
    if (!qNorm) return null;
    return list.find((partner) => catalog.normalize(partner.name).includes(qNorm)) || null;
}

function removePartner(user, slot, id) {
    const list = partnersOf(user, slot);
    const index = list.findIndex((partner) => String(partner.id) === String(id));
    if (index < 0) return false;
    list.splice(index, 1);
    const rp = ensure(user);
    if (String(rp.main?.[slot] || '') === String(id)) rp.main[slot] = list[0] ? String(list[0].id) : '';
    return true;
}

function maxTrustOf(config) {
    return settings(config).maxTrust;
}

function trustOf(partner, config) {
    const max = maxTrustOf(config);
    const value = Number(partner?.trust);
    return Number.isFinite(value) ? Math.max(0, Math.min(max, value)) : Math.min(10, max);
}

function makePartner(char, config, now = Date.now()) {
    const max = maxTrustOf(config);
    return {
        id: String(char.id),
        name: char.name,
        malName: char.malName || char.name,
        animeTitle: char.animeTitle || '-',
        image: char.image || '',
        url: char.url || '',
        role: char.role || '',
        gender: char.gender || '',
        favorites: Number(char.favorites) || 0,
        trust: Math.min(10, max),
        since: now,
        lastDate: 0,
        lastInteractionAt: now,
        married: false,
        marriedAt: 0,
        aiHistory: []
    };
}

function accessError(user, { isOwner = false, config, prefix = '.' } = {}) {
    const cfg = settings(config);
    if (!cfg.enabled) return '🚫 Fitur roleplay sedang dinonaktifkan.';
    if (!user) return '❌ Data user tidak tersedia.';
    if (isOwner) return null;
    if (!user.registered) return `❌ Kamu belum terdaftar.\nDaftar dulu: *${prefix}daftar Nama.Umur.L/P*`;
    if (Number(user.age) < cfg.minAge) return `❌ Umur minimal ${cfg.minAge} tahun untuk bermain roleplay.`;
    if ((Number(user.level) || 1) < cfg.minLevel) {
        return `❌ Minimal level ${cfg.minLevel} untuk melamar.\nLevelmu sekarang: ${Number(user.level) || 1}`;
    }
    return null;
}

function claimedMap(db) {
    const result = new Map();
    for (const user of Object.values(db?.data?.users || {})) {
        if (!user?.roleplay) continue;
        for (const slot of SLOTS) {
            for (const partner of partnersOf(user, slot)) {
                const id = partner?.id;
                if (id !== undefined && id !== null && !result.has(String(id))) result.set(String(id), user);
            }
        }
    }
    return result;
}

function partnerGenderMismatch(partner, slot) {
    const catalog = require('./catalog');
    const character = catalog.get(String(partner?.id || ''));
    const expected = slot === 'husbu' ? 'male' : 'female';
    return character?.gender && character.gender !== expected ? character.gender : '';
}

function claimOwner(db, characterId, exceptNumber = null) {
    const id = String(characterId);
    for (const user of Object.values(db?.data?.users || {})) {
        if (exceptNumber !== null && String(user.number) === String(exceptNumber)) continue;
        for (const slot of SLOTS) {
            if (partnersOf(user, slot).some((partner) => String(partner?.id || '') === id)) return user;
        }
    }
    return null;
}

function trustBar(trust, max) {
    const ratio = max > 0 ? Math.max(0, Math.min(1, Number(trust || 0) / max)) : 0;
    const filled = trust > 0 ? Math.max(1, Math.round(ratio * 10)) : 0;
    return `${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)}`;
}

function formatCooldown(ms) {
    const value = Number(ms);
    if (!Number.isFinite(value) || value <= 0) return 'tanpa cooldown';
    const minutes = Math.max(1, Math.round(value / 60000));
    if (minutes < 60) return `${minutes} menit`;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (hours >= 24) {
        const days = Math.floor(hours / 24);
        const remHours = hours % 24;
        return remHours ? `${days} hari ${remHours} jam` : `${days} hari`;
    }
    return rest ? `${hours} jam ${rest} menit` : `${hours} jam`;
}

function genderOf(user) {
    const value = String(user?.gender || '').toLowerCase();
    return value === 'male' || value === 'female' ? value : '';
}

function genderLabel(gender) {
    const value = String(gender || '').toLowerCase();
    if (value === 'male') return 'Laki-laki';
    if (value === 'female') return 'Perempuan';
    return 'Belum diisi';
}

function slotForUser(user) {
    const gender = genderOf(user);
    if (gender === 'male') return 'waifu';
    if (gender === 'female') return 'husbu';
    return '';
}

function relationLevel(partner, config) {
    const trust = trustOf(partner, config);
    if (partner?.married) {
        return { key: 'menikah', name: 'Menikah', minTrust: 100, next: null, nextTrust: 100, progress: 100 };
    }
    let index = 0;
    for (let i = 0; i < RELATION_LEVELS.length; i++) {
        if (trust >= RELATION_LEVELS[i].minTrust) index = i;
    }
    const current = RELATION_LEVELS[index];
    const next = trust >= 100 ? { name: 'Menikah', minTrust: 100 } : (RELATION_LEVELS[index + 1] || null);
    const nextTrust = next ? next.minTrust : 100;
    return {
        ...current,
        index,
        next: next?.name || null,
        nextTrust,
        progress: Math.min(100, Math.round((trust / Math.max(1, nextTrust)) * 100))
    };
}

function moodOf(partner, now = Date.now()) {
    const since = Number(partner?.lastInteractionAt || partner?.lastDate || partner?.since || now);
    const hours = Math.max(0, (now - since) / 3600000);
    if (hours >= 72) return MOODS.ngambek;
    if (hours >= 48) return MOODS.bosan;
    if (hours >= 24) return MOODS.kangen;
    if (hours >= 6) return MOODS.tenang;
    return MOODS.senang;
}

function touchMood(partner, now = Date.now()) {
    if (partner) partner.lastInteractionAt = now;
    return moodOf(partner, now);
}

function isPremiumUser(user) {
    const premium = user?.premium;
    return Boolean(premium?.active && (!premium.expire || premium.expire > Date.now()));
}

function canHarem(user, isOwner = false) {
    return Boolean(isOwner) || isPremiumUser(user);
}

function maxPartners(user, config, isOwner = false) {
    const cfg = settings(config);
    return canHarem(user, isOwner) ? cfg.haremMax : 1;
}

function genderAccessError(user, prefix = '.') {
    if (!user) return '❌ Data user tidak tersedia.';
    if (!user.registered) {
        return `❌ Kamu belum terdaftar.\nDaftar dulu: *${prefix}daftar Nama.Umur.L/P*\n_Contoh: ${prefix}daftar Budi.17.L_`;
    }
    if (!genderOf(user)) {
        return `❌ Gender akunmu belum diisi.\nSet dulu: *${prefix}setgender L* (laki-laki) atau *${prefix}setgender P* (perempuan).`;
    }
    return '';
}

function slotAccessError(user, slot, prefix = '.') {
    const access = genderAccessError(user, prefix);
    if (access) return access;
    const expected = slotForUser(user);
    if (slot === expected) return '';
    const label = genderLabel(genderOf(user));
    const target = expected === 'waifu' ? 'waifu (perempuan)' : 'husbu (laki-laki)';
    const list = expected === 'waifu' ? 'waifulist' : 'husbulist';
    return `❌ Kamu terdaftar sebagai *${label}*, jadi roleplay yang sesuai adalah *${target}*.\nGunakan daftar *${prefix}${list}*.`;
}

module.exports = {
    settings,
    ensure,
    partnersOf,
    primaryPartner,
    setPrimaryPartner,
    findPartner,
    removePartner,
    trustOf,
    maxTrustOf,
    makePartner,
    partnerGenderMismatch,
    accessError,
    claimedMap,
    claimOwner,
    trustBar,
    formatCooldown,
    genderOf,
    genderLabel,
    slotForUser,
    RELATION_LEVELS,
    MOODS,
    relationLevel,
    moodOf,
    touchMood,
    isPremiumUser,
    canHarem,
    maxPartners,
    genderAccessError,
    slotAccessError
};
