'use strict';

const fs = require('fs');
const path = require('path');
const config = require('../../config');
const db = require('../data/database');
const { logInfo, logWarn, logDebug } = require('../core/logger');

const PRAYER_IMAGE_PATH = path.join(__dirname, '..', '..', '..', 'assets', 'sholat.png');
let prayerImageCache = null;

const DEFAULTS = {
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
};

const PRAYERS = [
    { key: 'subuh', label: 'Subuh' },
    { key: 'dzuhur', label: 'Dzuhur' },
    { key: 'ashar', label: 'Ashar' },
    { key: 'maghrib', label: 'Maghrib' },
    { key: 'isya', label: 'Isya' }
];

const TIME_ROWS = [
    ['imsak', 'Imsak'],
    ['subuh', 'Subuh'],
    ['terbit', 'Terbit'],
    ['dhuha', 'Dhuha'],
    ['dzuhur', 'Dzuhur'],
    ['ashar', 'Ashar'],
    ['maghrib', 'Maghrib'],
    ['isya', 'Isya']
];

const WIB = new Set([
    'ACEH', 'SUMATERA UTARA', 'SUMATERA BARAT', 'RIAU', 'JAMBI', 'BENGKULU',
    'SUMATERA SELATAN', 'KEPULAUAN BANGKA BELITUNG', 'BANGKA BELITUNG', 'LAMPUNG',
    'KEPULAUAN RIAU', 'DKI JAKARTA', 'JAWA BARAT', 'JAWA TENGAH', 'DI YOGYAKARTA',
    'DAERAH ISTIMEWA YOGYAKARTA', 'JAWA TIMUR', 'KALIMANTAN BARAT', 'KALIMANTAN TENGAH'
]);
const WITA = new Set([
    'BALI', 'NUSA TENGGARA BARAT', 'NUSA TENGGARA TIMUR', 'KALIMANTAN SELATAN',
    'KALIMANTAN TIMUR', 'KALIMANTAN UTARA', 'SULAWESI UTARA', 'GORONTALO',
    'SULAWESI TENGAH', 'SULAWESI BARAT', 'SULAWESI SELATAN', 'SULAWESI TENGGARA'
]);

const WIT = new Set([
    'MALUKU', 'MALUKU UTARA', 'PAPUA', 'PAPUA BARAT', 'PAPUA BARAT DAYA',
    'PAPUA TENGAH', 'PAPUA PEGUNUNGAN', 'PAPUA SELATAN'
]);

const cityCache = { list: null, at: 0 };
const cityTimezones = new Map();
const scheduleCache = new Map();
const lastSchedule = new Map();
const audioCache = new Map();
let sock = null;
let timer = null;
let initial = null;
let busy = false;

const settings = () => ({ ...DEFAULTS, ...(config.autoJadwalSholat || {}) });
const clampIndex = (n) => Math.max(1, Math.min(21, Math.floor(Number(n) || 1)));

function timezoneForProvince(province) {
    const name = String(province || '').toUpperCase().replace(/^PROVINSI\s+/, '').trim();
    if (WIT.has(name)) return 'Asia/Jayapura';
    if (WITA.has(name)) return 'Asia/Makassar';
    if (WIB.has(name)) return 'Asia/Jakarta';
    return 'Asia/Jakarta';
}

function timezoneLabel(tz) {
    return tz === 'Asia/Jayapura' ? 'WIT' : tz === 'Asia/Makassar' ? 'WITA' : 'WIB';
}

function localDateInZone(timeZone, now = Date.now()) {
    return new Date(now).toLocaleDateString('en-CA', { timeZone });
}

function zonedTimeToEpoch(dateStr, hhmm, timeZone) {
    const [y, mo, d] = String(dateStr).split('-').map(Number);
    const [h, mi] = String(hhmm).split(':').map(Number);
    if (![y, mo, d, h, mi].every(Number.isFinite)) return NaN;
    const utcGuess = Date.UTC(y, mo - 1, d, h, mi, 0, 0);
    const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    const offsetAt = (ms) => {
        const parts = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
        const hour = Number(parts.hour) % 24;
        const asUTC = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), hour, Number(parts.minute), Number(parts.second));
        return asUTC - ms;
    };
    const first = utcGuess - offsetAt(utcGuess);
    const second = utcGuess - offsetAt(first);
    return Math.abs(second - first) > 1000 ? second : first;
}

function getPrayerImage() {
    if (prayerImageCache) return prayerImageCache;
    try {
        if (!fs.existsSync(PRAYER_IMAGE_PATH)) return null;
        prayerImageCache = fs.readFileSync(PRAYER_IMAGE_PATH);
        return prayerImageCache;
    } catch {
        return null;
    }
}

function audioUrl(index = 1) {
    const cfg = settings();
    return String(cfg.audioUrlTemplate || DEFAULTS.audioUrlTemplate).replace('{index}', String(clampIndex(index)));
}

async function fetchJson(url, timeoutMs) {
    const res = await fetch(url, {
        headers: {
            'User-Agent': `${config.botName || 'IsseiMD'}/8.11.2`,
            'Accept': 'application/json'
        },
        signal: AbortSignal.timeout(timeoutMs || settings().timeoutMs)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} dari ${url}`);
    return await res.json();
}

async function getCities({ force = false } = {}) {
    const cfg = settings();
    if (!force && cityCache.list && Date.now() - cityCache.at < 24 * 3600 * 1000) return cityCache.list;
    const json = await fetchJson(cfg.cityApi, cfg.timeoutMs);
    const list = (Array.isArray(json?.data) ? json.data : [])
        .map((c) => ({ id: String(c?.id ?? '').trim(), name: String(c?.lokasi ?? '').trim() }))
        .filter((c) => c.id && c.name);
    if (!list.length) throw new Error('Daftar kota dari MyQuran kosong.');
    cityCache.list = list;
    cityCache.at = Date.now();
    return list;
}

async function findCity(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return { exact: null, matches: [] };
    const list = await getCities();
    const byId = list.find((c) => c.id.toLowerCase() === q);
    if (byId) return { exact: byId, matches: [byId] };
    const exact = list.find((c) => c.name.toLowerCase() === q) || null;
    const matches = list.filter((c) => c.name.toLowerCase() === q || c.name.toLowerCase().includes(q));
    return { exact: exact || (matches.length === 1 ? matches[0] : null), matches };
}

function normalizeSchedule(cityId, data) {
    const j = data?.jadwal || {};
    const times = {};
    for (const [key] of TIME_ROWS) times[key] = String(j[key] || '');
    return {
        cityId: String(data?.id ?? cityId),
        cityName: String(data?.lokasi || '').trim(),
        province: String(data?.daerah || '').trim(),
        tanggal: String(j.tanggal || '').trim(),
        date: String(j.date || '').trim(),
        timezone: timezoneForProvince(data?.daerah),
        times,
        source: 'https://api.myquran.com/v2/sholat'
    };
}

async function fetchSchedule(cityId, date) {
    const cfg = settings();
    const [year, month, day] = String(date).split('-');
    const url = String(cfg.scheduleApi || DEFAULTS.scheduleApi)
        .replace('{cityId}', encodeURIComponent(cityId))
        .replace('{year}', year)
        .replace('{month}', month)
        .replace('{day}', day);
    const json = await fetchJson(url, cfg.timeoutMs);
    if (!json?.data?.jadwal) throw new Error('Respons jadwal sholat tidak valid.');
    return normalizeSchedule(cityId, json.data);
}

async function getSchedule(cityId, now = Date.now()) {
    const cfg = settings();
    const id = String(cityId || '').trim();
    if (!id) throw new Error('Kota belum diatur.');
    const tz = cityTimezones.get(id) || 'Asia/Jakarta';
    const date = localDateInZone(tz, now);
    const cached = scheduleCache.get(`${id}:${date}`);
    const ttl = Math.max(5, Number(cfg.cacheMinutes) || 360) * 60 * 1000;
    if (cached && Date.now() - cached.at < ttl) return cached.data;
    try {
        let data = await fetchSchedule(id, date);
        cityTimezones.set(id, data.timezone);
        const actualDate = localDateInZone(data.timezone, now);
        if (actualDate !== date) {
            data = await fetchSchedule(id, actualDate);
            cityTimezones.set(id, data.timezone);
        }
        scheduleCache.set(`${id}:${data.date}`, { data, at: Date.now() });
        lastSchedule.set(id, data);
        if (scheduleCache.size > 80) scheduleCache.delete(scheduleCache.keys().next().value);
        return data;
    } catch (err) {
        const stale = lastSchedule.get(id);
        if (stale) {
            logDebug('PRAYER', `Gagal ambil jadwal ${id}, memakai cache terakhir: ${err.message}`);
            return stale;
        }
        throw err;
    }
}

async function getAudioBuffer(index = 1, { force = false } = {}) {
    const cfg = settings();
    const idx = clampIndex(index);
    const cached = audioCache.get(idx);
    if (!force && cached && Date.now() - cached.at < 24 * 3600 * 1000) return cached;
    const url = audioUrl(idx);
    const res = await fetch(url, {
        headers: { 'User-Agent': `${config.botName || 'IsseiMD'}/8.11.2` },
        signal: AbortSignal.timeout(cfg.timeoutMs)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} dari ${url}`);
    const type = String(res.headers.get('content-type') || 'audio/mpeg').split(';')[0];
    if (!/^audio\/|octet-stream/i.test(type)) throw new Error(`Konten audio tidak valid (${type}).`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 1024) throw new Error('File audio adzan terlalu kecil / kosong.');
    const result = { buffer, mimetype: /mpeg|mp3/i.test(type) ? 'audio/mpeg' : type, fileName: `azan${idx}.mp3`, url, at: Date.now() };
    audioCache.set(idx, result);
    if (audioCache.size > 4) audioCache.delete(audioCache.keys().next().value);
    return result;
}

function nextPrayer(schedule, now = Date.now()) {
    for (const prayer of PRAYERS) {
        const time = schedule?.times?.[prayer.key];
        if (!time) continue;
        const at = zonedTimeToEpoch(schedule.date, time, schedule.timezone);
        if (Number.isFinite(at) && at > now) return { ...prayer, time, at, ms: at - now };
    }
    return null;
}

function formatSchedule(schedule, now = Date.now()) {
    const tzLabel = timezoneLabel(schedule.timezone);
    const next = nextPrayer(schedule, now);
    return (
        `🕌 *JADWAL SHOLAT HARI INI*\n` +
        `━━━━━━━━━━━━━━\n` +
        `📍 *${schedule.cityName || '-'}*${schedule.province ? ` (${schedule.province})` : ''}\n` +
        `📅 ${schedule.tanggal || schedule.date}\n` +
        `🕒 Zona waktu: *${tzLabel}*\n\n` +
        TIME_ROWS.map(([key, label]) => `• ${label.padEnd(7, ' ')}: *${schedule.times[key] || '-'}*`).join('\n') +
        `\n\n` +
        (next ? `⏭️ Berikutnya: *${next.label}* pukul *${next.time} ${tzLabel}*` : '✅ Semua waktu sholat hari ini sudah lewat.') +
        `\n\n_Data: Bimas Islam Kemenag via api.myquran.com_`
    );
}

function formatAnnouncement(schedule, prayerKey, { test = false } = {}) {
    const prayer = PRAYERS.find((p) => p.key === prayerKey) || PRAYERS[1];
    const time = schedule?.times?.[prayer.key] || '-';
    const tzLabel = timezoneLabel(schedule.timezone);
    return (
        `🕌 *WAKTU SHOLAT • ${prayer.label.toUpperCase()}*\n` +
        `━━━━━━━━━━━━━━\n` +
        `السلام عليكم ورحمة الله وبركاته\n` +
        `Assalamu'alaikum warahmatullahi wabarakatuh.\n\n` +
        (test ? `🧪 _Mode test — bukan jadwal asli_\n\n` : '') +
        `🕊️ Telah masuk waktu sholat *${prayer.label}*.\n\n` +
        `📍 *${schedule.cityName || '-'}*${schedule.province ? ` (${schedule.province})` : ''}\n` +
        `📅 ${schedule.tanggal || schedule.date}\n` +
        `⏰ *${time} ${tzLabel}*\n\n` +
        `📋 *Jadwal Hari Ini*\n` +
        `Imsak ${schedule.times.imsak || '-'} • Subuh ${schedule.times.subuh || '-'}\n` +
        `Terbit ${schedule.times.terbit || '-'} • Dhuha ${schedule.times.dhuha || '-'}\n` +
        `Dzuhur ${schedule.times.dzuhur || '-'} • Ashar ${schedule.times.ashar || '-'}\n` +
        `Maghrib ${schedule.times.maghrib || '-'} • Isya ${schedule.times.isya || '-'}\n\n` +
        `🤲 Mari sejenak tinggalkan aktivitas, sempurnakan wudhu, dan tunaikan sholat tepat waktu. Semoga Allah menerima amal ibadah kita.\n` +
        `✨ _Semoga harimu penuh berkah dan ketenangan._\n\n` +
        `_Jadwal: Bimas Islam Kemenag (api.myquran.com)_\n` +
        `_Audio adzan: IslamCan.com_`
    );
}

function groupSettings(group, create = false) {
    if (!group) return null;
    if (!group.settings && !create) return null;
    if (!group.settings) group.settings = {};
    if (!group.settings.autoJadwalSholat) {
        if (!create) return null;
        group.settings.autoJadwalSholat = {
            enabled: false,
            cityId: '',
            cityName: '',
            audio: true,
            audioIndex: Number(settings().audioIndex) || 1,
            lastSentKey: '',
            lastSentAt: 0
        };
    }
    const rec = group.settings.autoJadwalSholat;
    if (rec.enabled === undefined) rec.enabled = false;
    if (rec.cityId === undefined) rec.cityId = '';
    if (rec.cityName === undefined) rec.cityName = '';
    if (typeof rec.audio !== 'boolean') rec.audio = true;
    const idx = Number(rec.audioIndex);
    if (!Number.isFinite(idx) || idx < 1 || idx > 21) rec.audioIndex = Number(settings().audioIndex) || 1;
    if (typeof rec.lastSentKey !== 'string') rec.lastSentKey = '';
    if (!Number.isFinite(rec.lastSentAt)) rec.lastSentAt = 0;
    return rec;
}

async function sendPrayer(targetSock, jid, group, schedule, prayerKey, { audio, audioIndex, quoted = null, test = false } = {}) {
    const cfg = settings();
    const text = formatAnnouncement(schedule, prayerKey, { test });
    const opts = quoted ? { quoted } : undefined;
    const image = getPrayerImage();
    if (image) await targetSock.sendMessage(jid, { image, mimetype: 'image/png', caption: text }, opts);
    else await targetSock.sendMessage(jid, { text }, opts);
    let audioSent = false;
    let audioError = '';
    const useAudio = audio === undefined ? cfg.audioEnabled !== false : Boolean(audio);
    if (useAudio) {
        const index = clampIndex(audioIndex === undefined ? cfg.audioIndex : audioIndex);
        try {
            const file = await getAudioBuffer(index);
            await targetSock.sendMessage(jid, {
                audio: file.buffer,
                mimetype: file.mimetype,
                ptt: false,
                fileName: file.fileName
            });
            audioSent = true;
        } catch (err) {
            audioError = err?.message || String(err);
            logWarn('PRAYER', `Gagal mengirim audio adzan #${index}: ${audioError}`);
        }
    }
    return { text, audioSent, audioError };
}

async function tick(now = Date.now()) {
    if (busy) return { skipped: true };
    const cfg = settings();
    if (!cfg.enabled || !sock?.user?.id) return { skipped: true };
    busy = true;
    const result = { checked: 0, sent: 0, failed: 0 };
    try {
        const windowMs = Math.max(1, Number(cfg.sendWindowMin) || 5) * 60 * 1000;
        for (const group of Object.values(db.data?.groups || {})) {
            const rec = group?.settings?.autoJadwalSholat;
            if (!rec?.enabled || !String(group.id || '').endsWith('@g.us')) continue;
            const cityId = rec.cityId || cfg.defaultCityId;
            if (!cityId) continue;
            result.checked++;
            let schedule;
            try {
                schedule = await getSchedule(cityId, now);
            } catch (err) {
                result.failed++;
                logDebug('PRAYER', `Jadwal ${cityId} gagal diambil: ${err.message}`);
                continue;
            }
            if (rec.cityName !== schedule.cityName && schedule.cityName) {
                rec.cityName = schedule.cityName;
                db.markDirty?.();
            }
            for (const prayer of PRAYERS) {
                const time = schedule.times[prayer.key];
                if (!time) continue;
                const at = zonedTimeToEpoch(schedule.date, time, schedule.timezone);
                if (!Number.isFinite(at) || now < at || now - at > windowMs) continue;
                const key = `${schedule.date}:${prayer.key}`;
                if (rec.lastSentKey === key) continue;
                try {
                    await sendPrayer(sock, group.id, group, schedule, prayer.key, {
                        audio: rec.audio !== false,
                        audioIndex: rec.audioIndex
                    });
                    rec.lastSentKey = key;
                    rec.lastSentAt = now;
                    result.sent++;
                    db.markDirty?.();
                    logInfo('PRAYER', `${prayer.label} → ${group.name || group.id} (${schedule.cityName || cityId})`);
                } catch (err) {
                    result.failed++;
                    logWarn('PRAYER', `Gagal kirim ${prayer.label} ke ${group.id}: ${err.message}`);
                }
            }
        }
    } finally {
        busy = false;
    }
    return result;
}

function setSock(next) {
    sock = next;
}

function start() {
    if (timer) return;
    const cfg = settings();
    const every = Math.max(5, Number(cfg.tickSec) || 20) * 1000;
    initial = setTimeout(() => tick().catch(() => {}), 10000);
    if (initial.unref) initial.unref();
    timer = setInterval(() => tick().catch((err) => logWarn('PRAYER', err.message)), every);
    if (timer.unref) timer.unref();
    logInfo('PRAYER', 'Penjadwal sholat otomatis & audio adzan aktif.');
}

function stop() {
    if (initial) { clearTimeout(initial); initial = null; }
    if (timer) { clearInterval(timer); timer = null; }
}

function resetCache() {
    cityCache.list = null;
    cityCache.at = 0;
    cityTimezones.clear();
    scheduleCache.clear();
    lastSchedule.clear();
    audioCache.clear();
}

module.exports = {
    DEFAULTS, PRAYERS, TIME_ROWS,
    settings, timezoneForProvince, timezoneLabel, localDateInZone, zonedTimeToEpoch,
    audioUrl, getCities, findCity, getSchedule, fetchSchedule, normalizeSchedule,
    getPrayerImage, getAudioBuffer, nextPrayer, formatSchedule, formatAnnouncement,
    groupSettings, sendPrayer, tick, setSock, start, stop, resetCache
};
