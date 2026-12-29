/**
 * NILAI BAWAAN config. Dipakai untuk melengkapi config.js lama milikmu: saat bot diperbarui,
 * kunci baru (mis. `kipay`, `renewal`) otomatis tersedia tanpa harus menyalin config.js baru.
 * Nilai yang sudah ada di config.js TIDAK pernah ditimpa.
 */
const DEFAULTS = {
    botName: 'IsseiMD',
    version: '8.11.2',
    ownerName: 'Manzxy',
    ownerNumber: ['6281234567890'],
    timezone: 'Asia/Jakarta',
    prefix: '.', multiPrefix: true, prefixes: ['.', '!', '#', '/', '~'], noPrefix: false,
    sessionName: 'session', selfMode: true, usePairingCode: true, pairingNumber: '',
    pairingPrefix: 'MANZKENZ', customPairingCode: 'MANZKENZ',
    jadibot: {
        enabled: true, max: 10, autoRestore: true, restoreDelayMs: 2500, pairingTimeoutSec: 180, maxReconnect: 10,
        maxPerUser: 2, botAccountIsOwner: false, freeForOwner: true, freeForPremium: true,
        price: { perDay: 1000, minDays: 1, maxDays: 90, packages: { '7d': 5000, '30d': 15000, '90d': 35000 } },
        welcomeMessage: true
    },
    sewa: {
        enabled: true, enforce: false, freeForOwner: true, freeForPremium: false,
        leaveOnExpire: true, remindBeforeHours: 72,
        price: { perDay: 700, minDays: 2, maxDays: 3650, packages: { '7d': 5000, '30d': 15000, '90d': 35000 } }
    },
    renewal: { enabled: true, checkIntervalMin: 10, remindAt: ['3d', '1d', '3h'], graceHours: 24, notifyGroup: true, maxSendPerCycle: 30, defaultPackage: { prem: '30d', jadibot: '30d', rent: '30d' } },
    yt: { searchLimit: 10 },
    welcome: { enabled: true, maxIndividual: 5, width: 1000, height: 420, accent: ['#ff4de1', '#00e5ff'], byeAccent: ['#ffa36c', '#ff5e8a'] },
    limit: { daily: 50, freeCategories: ['main', 'jadibot', 'premium', 'sewa', 'owner', 'plugin'] },
    premium: { enabled: true, freeForOwner: true, freeForPremium: false, price: { perDay: 2000, perHour: 1000, minHours: 1, maxDays: 3650 } },
    hotReload: true,
    cleaner: { auto: true, intervalHours: 6, orphanSessionDays: 3, senderKeyHours: 24 },
    exec: { timeoutSec: 120 },
    // Timeout unggah/muat media WhatsApp (ms). Bawaan zapo 30000 terlalu sempit
    // untuk dokumen besar (mis. .backupsc) → error "The operation was aborted".
    engine: { mediaTimeoutMs: 300000 },
    kipay: { api_key: '', pollIntervalSec: 5 },
    turnstile: { siteKey: '', secretKey: '' },
    database: { path: './database/db.json', saveDelayMs: 3000, autoBackup: true },
    button: { botNode: false, fallbackText: true, listMode: 'legacy' },   // native = tombol native-flow (modern, sesuai zapo-js) • legacy = listMessage lama
    console: { clear: true, logCommands: true, logAllMessages: false, stack: true, debug: false, zapoDebug: false },
    groupCacheTTL: 300, queueConcurrency: 3, queueMaxSize: 30, ignoreOldSeconds: 90,
    enableKeepAliveServer: true, port: process.env.PORT || 3000,
    waVersion: null, statusCommand: true, channelCommand: true,
    upsw: { maxViewers: 1500 },
    wink: { pollMs: 3000, timeoutMs: 600000, retries: 8, allowJadibot: true },
    typography: { maxPhotos: 10, maxPhotoBytes: 20 * 1024 * 1024 },
    accessGate: {
        enabled: true,
        requireChannel: true,
        requireGroup: true,
        channelInvite: '0029VbBS8ys0G0XnmJFRiV2v',
        channelUrl: 'https://whatsapp.com/channel/0029VbBS8ys0G0XnmJFRiV2v',
        groupInvite: 'KWdFVJRekex5eXorrEGGxp',
        groupUrl: 'https://chat.whatsapp.com/KWdFVJRekex5eXorrEGGxp?s=cl&p=a&iam=2',
        exemptRent: true,
        exemptJadibot: true,
        notifyCooldownSec: 30,
        refCacheSec: 3600,
        membersCacheSec: 45,
        followersCacheSec: 120,
        channelFollowerCount: 1000,
        verifyCommands: ['verify', 'cekjoin', 'cekgate', 'cekakses']
    },
    primbon: { timeoutMs: 20000, cacheMinutes: 10 },
    bratVideo: { maxDurationSec: 600, maxAudioBytes: 26214400, size: 720, fps: 30 },
    autoJadwalSholat: {
        enabled: true,
        defaultCityId: '1301',
        defaultCityName: 'KOTA JAKARTA',
        cityApi: 'https://api.myquran.com/v2/sholat/kota/semua',
        scheduleApi: 'https://api.myquran.com/v2/sholat/jadwal/{cityId}/{year}/{month}/{day}',
        audioUrlTemplate: 'https://islamcan.com/audio/adhan/azan{index}.mp3',
        audioEnabled: true,
        audioIndex: 1,
        sendWindowMin: 5,
        tickSec: 20,
        cacheMinutes: 360,
        timeoutMs: 20000
    },
    githubNotify: { enabled: false, repo: '', branch: 'main', intervalSec: 15 },
    replyStyle: 'forward',
    channel: { jid: '', name: 'IsseiMD', serverMessageId: -1 },
    card: { fileName: 'IsseiMD', mimetype: 'image/png', sizeTB: 777, pageCount: 0, thumbnailUrl: '', externalAd: false },
    guard: { enabled: true, intervalMin: 5, maxFailures: 2, mediaCheckEvery: 3, minReconnectGapSec: 90 },
    antiSpam: { cooldownMs: 1500, maxBodyLength: 10000 },
    roleplay: { enabled: true, minAge: 17, minLevel: 10, dateCooldownMs: 60 * 60 * 1000, maxTrust: 500, haremMax: 10, marriageTrust: 100, anniversaryReminder: true, aiTimeoutMs: 20000, aiMemoryMessages: 16 },
    watchdog: { minutes: 10 },
    menu: { useButtons: true, useList: true, perPage: 10, style: 'box' },
    adReply: { enabled: true, title: '', body: '', thumbnailUrl: '', sourceUrl: '', largeThumbnail: false, inlineThumbnail: true },
    register: { enabled: true, enforce: false, exemptCategories: ['main', 'premium', 'jadibot', 'sewa', 'owner', 'plugin'], minAge: 5, maxAge: 100 },
    botSettings: { online: false, typing: false, recording: false, autoRead: false, autoReadStatus: false, antiCall: false, antiCallBlock: false },
    groupDetect: { enabled: true, cooldownSec: 20 },
    poll: { voteAsCommand: true },
    footerText: 'IsseiMD • Button & Rich Engine',
    thumbnailUrl: 'https://lunara.softbotz.my.id/f/IoiSOS6jIVV4.jpeg',
    sourceUrl: 'https://zapo.to',
    categoryMeta: {
        main:        { icon: '🏠', label: 'MAIN',        order: 1 },
        jadibot:     { icon: '🤖', label: 'JADIBOT',     order: 2 },
        sewa:        { icon: '🏷️', label: 'SEWA BOT',    order: 2.5 },
        premium:     { icon: '⭐', label: 'PREMIUM',     order: 2.7 },
        interactive: { icon: '🎛️', label: 'INTERACTIVE', order: 3 },
        game:        { icon: '🎮', label: 'GAME',        order: 3.5 },
        roleplay:    { icon: '💞', label: 'ROLEPLAY',    order: 3.6 },
        group:       { icon: '👥', label: 'GROUP',       order: 4 },
        anime:       { icon: '🎌', label: 'ANIME',       order: 4.5 },
        search:      { icon: '🔎', label: 'SEARCH',      order: 4.55 },
        downloader:  { icon: '📥', label: 'DOWNLOADER',  order: 4.6 },
        canvas:      { icon: '🎨', label: 'CANVAS',      order: 4.7 },
        ai:          { icon: '🧠', label: 'AI',          order: 4.8 },
        tools:       { icon: '🛠️', label: 'TOOLS',       order: 5 },
        info:        { icon: 'ℹ️', label: 'INFO',        order: 5.5 },
        plugin:      { icon: '🧩', label: 'PLUGIN',      order: 6 },
        owner:       { icon: '👑', label: 'OWNER',       order: 7 }
    }
};

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function merge(target, defaults, path, added) {
    for (const key of Object.keys(defaults)) {
        const here = path ? `${path}.${key}` : key;
        if (target[key] === undefined || target[key] === null) {
            target[key] = JSON.parse(JSON.stringify(defaults[key]));
            added.push(here);
        } else if (isObj(defaults[key]) && isObj(target[key])) merge(target[key], defaults[key], here, added);
    }
}

/** Lengkapi `config` yang dimuat. Aman dipanggil berkali-kali. Mengembalikan daftar kunci yang ditambahkan. */
function apply(config) {
    const added = [];
    merge(config, DEFAULTS, '', added);
    if (added.length) {
        const prev = config.__addedDefaults || [];
        Object.defineProperty(config, '__addedDefaults', { value: [...prev, ...added], enumerable: false, writable: true, configurable: true });
    }
    return added;
}

module.exports = { DEFAULTS, apply };
