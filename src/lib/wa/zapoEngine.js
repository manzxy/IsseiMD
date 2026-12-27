/**
 * ZAPO ENGINE — bootstrap koneksi zapo-js yang menghasilkan `sock` ala Baileys.
 *
 * Dipakai oleh index.js / jadibotManager.js sebagai engine utama zapo-js.
 * Semua detail koneksi (store sqlite, auth, pairing, event translation, reconnect)
 * ditutup di sini supaya file inti tidak berubah banyak.
 */
'use strict';

const path = require('node:path');
const config = require('../../config');
const { WaClient, WA_VERSION } = require('zapo-js');
const { createZapoStore, buildSock } = require('./zapoCompat');
const { applyViewOnceResendPatch } = require('./viewOnce');
const { logInfo, logWarn, logError, logSuccess, logDebug } = require('../core/logger');
const { createZapoLogger } = require('../core/zapoLogger');

const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined));

// RVO: minta WhatsApp mengirim ulang media view-once dari perangkat primary.
applyViewOnceResendPatch();

/* Paket opsional resmi zapo. Semua bersifat soft-dependency: bila tidak
   terpasang, engine tetap jalan dengan fallback bawaan. */
const optional = (name) => { try { return require(name); } catch { return null; } };
const mediaUtils = optional('@zapo-js/media-utils');
const wamPkg = optional('@zapo-js/wam');
const voipPkg = optional('@zapo-js/voip');

function tuneVoipAudio() {
    try {
        const mediaEntry = require.resolve('@zapo-js/voip-media');
        const codecPath = path.join(path.dirname(mediaEntry), 'media', 'mlow-codec.js');
        const { MLowCodec } = require(codecPath);
        const tuned = Symbol.for('manzxy.voipAudioTuned');
        if (!MLowCodec || MLowCodec[tuned]) return;
        const create = MLowCodec.create;
        MLowCodec.create = (opts = {}) => create({ ...opts, bitrate: 24000, complexity: 10 });
        Object.defineProperty(MLowCodec, tuned, { value: true });
    } catch (err) {
        logWarn('VOIP', 'Tuning audio gagal: ' + (err?.message || err));
    }
}
tuneVoipAudio();

function voipCallSummary(call) {
    if (!call) return {};
    const s = call.stateData || {};
    const size = (map) => (map && typeof map.size === 'number' ? map.size : undefined);
    return {
        callId: call.callId,
        groupJid: call.groupJid || undefined,
        peerJid: call.peerJid || undefined,
        direction: call.direction || undefined,
        isGroupCall: call.isGroupCall === true,
        joinable: call.joinable === true,
        state: s.state || undefined,
        endReason: s.endReason || undefined,
        durationSecs: s.durationSecs,
        participants: call.groupComposition?.participants?.length,
        groupSenders: size(call.groupSenders),
        participantMedia: size(call.participantMedia),
    };
}

function attachVoipDiagnostics(client, joinableByGroup) {
    if (!client?.on) return () => {};
    const cleanups = [];
    const rememberJoinable = (call) => {
        if (!call?.isGroupCall || !call.groupJid || !call.joinable) return;
        joinableByGroup.set(call.groupJid, { callId: call.callId, at: Date.now() });
    };
    const listen = (event, fn) => {
        client.on(event, fn);
        cleanups.push(() => { try { client.off?.(event, fn); } catch {} });
    };
    listen('voip_call_incoming', (call) => { rememberJoinable(call); logInfo('VOIP', 'incoming ' + JSON.stringify(voipCallSummary(call))); });
    listen('voip_call_state', (call) => { rememberJoinable(call); logInfo('VOIP', 'state ' + JSON.stringify(voipCallSummary(call))); });
    listen('voip_call_ended', (call) => { rememberJoinable(call); logWarn('VOIP', 'ended ' + JSON.stringify(voipCallSummary(call))); });
    listen('voip_call_error', (err) => logWarn('VOIP', 'error ' + (err?.message || err)));
    listen('voip_call_participants_changed', (payload) => {
        const call = payload?.call || payload;
        const diff = payload?.diff || {};
        logInfo('VOIP', 'participants ' + JSON.stringify({ ...voipCallSummary(call), joined: diff.joined?.length, left: diff.left?.length, updated: diff.updated?.length }));
    });
    listen('voip_call_participant_media', (payload) => {
        if (typeof payload === 'string') return;
        const call = payload?.call;
        logInfo('VOIP', 'participant_media ' + JSON.stringify({ ...voipCallSummary(call), participantJid: payload?.participantJid, receiving: payload?.receiving }));
    });
    listen('voip_call_outbound_audio_finished', (call) => logInfo('VOIP', 'outbound_audio_finished ' + JSON.stringify(voipCallSummary(call))));
    return () => { for (const fn of cleanups) fn(); };
}

// Satu processor bisa dipakai bersama semua session (main + jadibot).
const rawMediaProcessor = mediaUtils?.createMediaProcessor ? mediaUtils.createMediaProcessor() : undefined;

/**
 * Bungkus processor media agar kegagalan langkah opsional (thumbnail/probe)
 * tidak tercatat sebagai *error* tiap kali dokumen non-gambar dikirim.
 * Perilakunya sama dengan zapo (langkah dilewati), hanya level lognya turun.
 */
function withQuietMediaSteps(processor) {
    if (!processor) return undefined;
    const wrapped = { ...processor };
    for (const name of ['generateImageThumbnail', 'generateVideoThumbnail', 'generateStickerThumbnail', 'probeMedia', 'computeWaveform', 'normalizeVoiceNote']) {
        const fn = processor[name];
        if (typeof fn !== 'function') continue;
        wrapped[name] = async (...args) => {
            try { return await fn.apply(processor, args); }
            catch (err) { logDebug('ZAPO', `${name} dilewati: ${err?.message || err}`); return null; }
        };
    }
    return wrapped;
}
const mediaProcessor = withQuietMediaSteps(rawMediaProcessor);
const basePlugins = [];
if (wamPkg?.wamPlugin) {
    try { basePlugins.push(wamPkg.wamPlugin()); } catch (e) { logWarn('ZAPO', 'wamPlugin gagal dipasang: ' + e.message); }
}
if (voipPkg?.voipPlugin) {
    try { basePlugins.push(voipPkg.voipPlugin({ maxConcurrentCalls: 1, mlowRed: true })); } catch (e) { logWarn('ZAPO', 'voipPlugin gagal dipasang: ' + e.message); }
}

/**
 * Buat engine zapo untuk satu sesi.
 *
 * @param {object} o
 *   sessionId   {string}  id sesi unik (main: config.sessionName, jadibot: nomor)
 *   dbDir       {string}  folder untuk file sqlite
 *   phone       {string}  nomor untuk pairing (opsional)
 *   onEvent     {function(name, payload)}  terjemahan event -> handler
 *   onQr        {function(qr)}
 *   onPairing   {function(code)}
 *   onConnection{function(update)} update ala Baileys {connection,lastDisconnect}
 *
 * @returns {Promise<{sock, client, store, connect, disconnect, requestPairingCode}>}
 */
async function createZapoEngine(o = {}) {
    const sessionId = o.sessionId || 'main';
    const dbDir = o.dbDir || path.join(process.cwd(), 'session_zapo');
    require('node:fs').mkdirSync(dbDir, { recursive: true });
    const dbPath = path.join(dbDir, `${sessionId}.sqlite`);

    const store = createZapoStore(dbPath);
    const logger = o.logger || createZapoLogger();

    const client = new WaClient(clean({
        store,
        sessionId,
        connectTimeoutMs: o.connectTimeoutMs ?? 60000,
        keepAliveIntervalMs: o.keepAliveIntervalMs ?? 25000,
        deadSocketTimeoutMs: o.deadSocketTimeoutMs ?? 90000,
        // Unggah media (dokumen/video besar) — bawaan zapo 30s bikin .backupsc gagal
        // dengan "The operation was aborted".
        mediaTimeoutMs: o.mediaTimeoutMs ?? config.engine?.mediaTimeoutMs ?? 300000,
        markOnlineOnConnect: false,
        recoverFromClientTooOld: true,
        history: { enabled: false },
        addons: { autoDecrypt: true, persistAllSecrets: true },
        deviceBrowser: 'Chrome',
        deviceOsDisplayName: 'Ubuntu',
        media: mediaProcessor ? { processor: mediaProcessor } : undefined,
        plugins: basePlugins.length ? basePlugins : undefined,
    }), logger);

    const voipJoinableByGroup = new Map();
    const disposeVoipDiagnostics = attachVoipDiagnostics(client, voipJoinableByGroup);
    const sock = buildSock({ client, store, sessionId, getMessage: o.getMessage });

    // Ekspos semua coordinator resmi zapo ke sock agar plugin bisa memakai
    // kemampuan penuh library tanpa menulis ulang (group, newsletter, status,
    // privacy, profile, business, bot, email, mobile, presence, lowlevel, auth).
    sock.zapo = {
        client,
        auth: client.auth,
        message: client.message,
        presence: client.presence,
        chat: client.chat,
        group: client.group,
        status: client.status,
        broadcastList: client.broadcastList,
        newsletter: client.newsletter,
        privacy: client.privacy,
        profile: client.profile,
        business: client.business,
        bot: client.bot,
        email: client.email,
        mobile: client.mobile,
        lowlevel: client.lowlevel,
        wam: client.wam,
        voip: client.voip,
        voipJoinableByGroup,
    };

    // Event koneksi & pairing -> callback ala Baileys
    client.on('auth_qr', ({ qr }) => { try { o.onQr?.(qr); } catch {} });
    client.on('auth_pairing_code', ({ code }) => { try { o.onPairing?.(code); } catch {} });
    client.on('connection', (ev) => {
        try { o.onConnection?.(ev); } catch {}
    });

    // Event lain: buildSock() sudah meneruskan semuanya ke sock.ev lewat
    // translateEvent. Di sini hanya callback opsional onEvent (tanpa emit ulang,
    // supaya message/call/group tidak diproses dua kali).
    const relay = ['message', 'group', 'call', 'message_addon', 'message_protocol', 'presence', 'chatstate', 'picture', 'receipt',
        'newsletter', 'newsletter_message_update', 'business', 'privacy', 'blocklist',
        'mex_notification', 'message_unavailable', 'offline_resume', 'stream_failure'];
    for (const name of relay) {
        client.on(name, (payload) => {
            try { o.onEvent?.(name, payload); } catch {}
        });
    }

    const connect = async () => {
        logInfo('ZAPO', `Menyambung sesi ${sessionId}...`);
        await client.connect();
        // `connect()` hanya membuka store + socket. Sesi baru benar-benar
        // terautentikasi bila `registered` true (ada meJid tersimpan).
        // Tanpa cek ini, log akan menulis "tersambung" padahal belum pairing.
        let state = null;
        try { state = client.getState?.() || null; } catch {}
        if (state && state.registered === false) {
            // Normal saat pertama kali jalan: socket terbuka, tinggal pairing.
            logInfo('ZAPO', `Sesi ${sessionId} siap — belum tertaut, menunggu pairing/QR`);
        } else {
            logSuccess('ZAPO', `Sesi ${sessionId} tersambung`);
        }
    };
    const disconnect = async () => { try { await client.disconnect(); } catch {} };
    // Lepas resource sqlite saat sesi diganti / shutdown (hindari handle bocor).
    const dispose = async () => {
        await disconnect();
        try { disposeVoipDiagnostics(); } catch {}
        try { sock._unbind?.(); } catch {}
        try { await store.destroy?.(); } catch {}
    };
    const requestPairingCode = (phone, custom) => client.auth.requestPairingCode(
        String(phone).replace(/\D/g, ''), true, custom || undefined
    );

    return { sock, client, store, dbPath, connect, disconnect, dispose, requestPairingCode };
}

module.exports = { createZapoEngine, WA_VERSION };
