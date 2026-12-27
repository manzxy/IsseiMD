/**
 * Plugin: Play Call (grup)
 * Memutar audio ke panggilan suara grup lewat @zapo-js/voip.
 * Audio diambil dari YouTube melalui y2down.cc (MP3, cadangan MP4) dan ytmp4.si.
 */
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const yts = require('yt-search');
const ytmp4si = require('../../lib/services/ytmp4si');
const savenow = require('../../lib/services/savenow');
const downloadFile = require('../../lib/services/downloadFile');
const { probeMedia, playVideoFile, VIDEO_FPS } = require('../../lib/wa/videoPlayback');
const { logInfo } = require('../../lib/core/logger');

const MAX_MEDIA_BYTES = 60 * 1024 * 1024;
const MAX_VIDEO_BYTES = 512 * 1024 * 1024;
const DEFAULT_PLAYBACK_TIMEOUT_MS = 30 * 60 * 1000;
const statesBySock = new WeakMap();
const strip = (jid) => String(jid || '').replace(/:\d+(?=@)/, '');

function extractVideoId(input) {
    const str = String(input || '').trim();
    if (!str) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(str)) return str;
    const m = str.match(/(?:youtu\.be\/|(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|v\/|live\/))([a-zA-Z0-9_-]{11})/i);
    return m ? m[1] : null;
}

function fmtSize(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
}

function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
}

async function resolveTarget(query) {
    const id = extractVideoId(query);
    if (id) {
        const url = `https://www.youtube.com/watch?v=${id}`;
        let meta = null;
        try { meta = await yts({ videoId: id }); } catch {}
        return {
            url,
            title: meta?.title || 'YouTube Video',
            channel: meta?.author?.name || '-',
            seconds: Number(meta?.seconds) || 0,
            thumbnail: meta?.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
        };
    }

    const { videos } = await yts(query);
    if (!Array.isArray(videos) || !videos.length) throw new Error('Lagu tidak ditemukan');
    const v = videos[0];
    return {
        url: v.url || `https://www.youtube.com/watch?v=${v.videoId}`,
        title: v.title || 'YouTube Video',
        channel: v.author?.name || '-',
        seconds: Number(v.seconds) || 0,
        thumbnail: v.thumbnail || (v.videoId ? `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg` : '')
    };
}

function downloadTimeoutMs(bytes) {
    const mb = Math.max(0, Number(bytes) || 0) / 1048576;
    return Math.max(15000, Math.min(35000, Math.round(10000 + mb * 400)));
}

async function fetchGuarded(url, maxBytes, expectedBytes, controller = new AbortController()) {
    const timer = setTimeout(() => controller.abort(new Error('Unduhan terlalu lambat')), downloadTimeoutMs(expectedBytes));
    try {
        const res = await fetch(url, {
            headers: { Referer: 'https://ytmp4.si/', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0 Safari/537.36' },
            signal: controller.signal
        });
        if (!res.ok) {
            const err = new Error(`HTTP ${res.status}`);
            err.status = res.status;
            throw err;
        }
        const length = Number(res.headers.get('content-length') || 0);
        if (length > maxBytes) throw new Error(`Berkas terlalu besar (${fmtSize(length)})`);

        const reader = res.body.getReader();
        const chunks = [];
        let size = 0;
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (!value?.length) continue;
                size += value.length;
                if (size > maxBytes) throw new Error(`Berkas terlalu besar (${fmtSize(size)})`);
                chunks.push(Buffer.from(value));
            }
        } finally {
            await reader.cancel().catch(() => {});
        }
        if (!size) throw new Error('Berkas kosong');
        return { buffer: Buffer.concat(chunks), contentType: res.headers.get('content-type') || '' };
    } catch (err) {
        if (controller.signal.aborted) throw new Error('Unduhan terlalu lambat');
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

async function fetchYtmp4si(url, maxBytes) {
    const info = await ytmp4si.parse(url);
    const candidates = [
        { format: ytmp4si.pickAudio(info.formats, '256k'), ext: 'mp3', attempts: 1 },
        { format: ytmp4si.pickFormat(info.formats, '720'), ext: 'mp4', attempts: 2 },
        { format: ytmp4si.pickAudio(info.formats, '48k'), ext: 'mp3', attempts: 1 }
    ];
    const errors = [];

    for (const item of candidates) {
        if (!item.format) continue;
        for (let attempt = 0; attempt < item.attempts; attempt++) {
            const controller = new AbortController();
            try {
                const data = await ytmp4si.resolveFormat(info, item.format);
                if (Number(data.filesize) > maxBytes) {
                    const err = new Error(`Berkas terlalu besar (${fmtSize(data.filesize)})`);
                    err.fatal = true;
                    throw err;
                }
                const file = await fetchGuarded(data.url, maxBytes, data.filesize || item.format.filesize, controller);
                return {
                    ...data,
                    ...file,
                    ext: item.ext,
                    filesize: file.buffer.length,
                    quality: data.quality || item.format.label
                };
            } catch (err) {
                errors.push(err.message);
                if (err.fatal) break;
            }
        }
    }

    throw new Error(errors.join(' | ') || 'Format audio tidak tersedia');
}

async function fetchSavenow(url, quality, maxBytes) {
    const data = await savenow.download(url, { quality, maxBytes });
    if (!data?.buffer?.length) throw new Error('Berkas kosong');
    return {
        ...data,
        title: data.title || 'YouTube Video',
        ext: String(quality).toLowerCase() === 'mp3' ? 'mp3' : 'mp4',
        filesize: data.filesize || data.buffer.length,
        quality: data.quality || quality
    };
}

async function fetchAudio(url) {
    const errors = [];

    try {
        return await fetchSavenow(url, 'mp3', MAX_MEDIA_BYTES);
    } catch (err) {
        errors.push(`y2down.cc MP3: ${err.message}`);
    }

    try {
        return await fetchSavenow(url, '360', MAX_MEDIA_BYTES);
    } catch (err) {
        errors.push(`y2down.cc MP4: ${err.message}`);
    }

    try {
        return await fetchYtmp4si(url, MAX_MEDIA_BYTES);
    } catch (err) {
        errors.push(err.message);
    }

    throw new Error(errors.join(' | ') || 'Format audio tidak tersedia');
}

async function fetchYtmp4siVideo(url, maxBytes, destination) {
    const info = await ytmp4si.parse(url);
    const errors = [];
    for (const quality of ['360', '720']) {
        const format = ytmp4si.pickFormat(info.formats, quality);
        if (!format) continue;
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const data = await ytmp4si.resolveFormat(info, format);
                if (Number(data.filesize) > maxBytes) {
                    errors.push(`Berkas terlalu besar (${fmtSize(data.filesize)})`);
                    break;
                }
                const file = await downloadFile(data.url, destination, maxBytes, { Referer: 'https://ytmp4.si/', 'User-Agent': 'Mozilla/5.0' });
                return {
                    ...data,
                    ...file,
                    ext: 'mp4',
                    quality: data.quality || format.label
                };
            } catch (err) {
                errors.push(err.message);
            }
        }
    }
    throw new Error(errors.join(' | ') || 'Format video tidak tersedia');
}

async function fetchVideo(url, destination) {
    const errors = [];
    try {
        const data = await savenow.download(url, { quality: '360', maxBytes: MAX_VIDEO_BYTES, destination, progressTimeoutMs: 10 * 60000 });
        if (String(data.contentType || '').toLowerCase().startsWith('audio/')) {
            throw new Error('Server mengembalikan audio, bukan video');
        }
        return data;
    } catch (err) {
        errors.push(`y2down.cc MP4: ${err.message}`);
    }

    try {
        return await fetchYtmp4siVideo(url, MAX_VIDEO_BYTES, destination);
    } catch (err) {
        errors.push(err.message);
    }

    throw new Error(errors.join(' | ') || 'Format video tidak tersedia');
}

function getVoip(sock) {
    const voip = sock?.zapo?.voip || sock?.zapo?.client?.voip;
    if (!voip) throw new Error('Plugin panggilan belum aktif. Restart bot setelah memasang @zapo-js/voip.');
    return voip;
}

function groupCalls(voip, from) {
    return (voip.getCalls?.() || []).filter((c) => c && !c.isEnded && (c.groupJid === from || c.peerJid === from));
}

function pickCall(voip, from) {
    const calls = groupCalls(voip, from);
    return calls.find((c) => c.isActive) || calls.find((c) => c.canAccept) || calls[0] || null;
}

function rememberedJoinable(sock, from) {
    const map = sock?.zapo?.voipJoinableByGroup;
    if (!map || typeof map.get !== 'function') return null;
    const entry = map.get(from);
    if (!entry?.callId) return null;
    if (Date.now() - (entry.at || 0) > 6 * 60 * 60 * 1000) {
        map.delete(from);
        return null;
    }
    return entry;
}

function buildParticipants(meta, sock) {
    const selfPn = strip(sock.user?.id);
    const selfLid = strip(sock.user?.lid);
    const seen = new Set();
    const participants = [];
    for (const p of meta?.participants || []) {
        if (!p) continue;
        const pn = strip(p.phoneNumber || p.phoneJid || p.jid);
        const lid = strip(p.lid || p.lidJid || (String(p.id || '').endsWith('@lid') ? p.id : ''));
        if (!lid || seen.has(lid)) continue;
        if (selfLid && lid === selfLid) continue;
        if (selfPn && pn === selfPn) continue;
        seen.add(lid);
        participants.push({ jid: lid });
    }
    return participants;
}

function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitActive(voip, callId, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const call = voip.getCall(callId);
        if (!call || call.isEnded) throw new Error('Panggilan berakhir sebelum media diputar');
        if (call.isActive) return call;
        await wait(400);
    }
    throw new Error('Panggilan belum aktif. Pastikan ada peserta lain yang masuk ke panggilan.');
}

async function withAudioFile(buffer, ext, fn) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'manzxy-playcall-'));
    const file = path.join(dir, `audio.${ext || 'mp3'}`);
    try {
        await fs.writeFile(file, buffer);
        return await fn(file);
    } finally {
        await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
}

async function stopGroupCalls(voip, from) {
    let stopped = 0;
    for (const call of groupCalls(voip, from)) {
        try {
            if (call.isActive || call.stateData?.state === 'connecting') await voip.leaveCall(call.callId);
            else if (call.direction === 'incoming') await voip.rejectCall(call.callId);
            else await voip.endCall(call.callId);
            stopped++;
        } catch {}
    }
    return stopped;
}

function getGroupState(sock, from) {
    let states = statesBySock.get(sock);
    if (!states) {
        states = new Map();
        statesBySock.set(sock, states);
    }
    let state = states.get(from);
    if (!state) {
        state = {
            queue: [],
            processing: false,
            current: null,
            stopRequested: false
        };
        states.set(from, state);
    }
    return state;
}

function createSilenceWav(ms = 400, sampleRate = 16000) {
    const samples = Math.max(1, Math.floor(sampleRate * ms / 1000));
    const dataSize = samples * 2;
    const buffer = Buffer.alloc(44 + dataSize);
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(36 + dataSize, 4);
    buffer.write('WAVE', 8);
    buffer.write('fmt ', 12);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20);
    buffer.writeUInt16LE(1, 22);
    buffer.writeUInt32LE(sampleRate, 24);
    buffer.writeUInt32LE(sampleRate * 2, 28);
    buffer.writeUInt16LE(2, 32);
    buffer.writeUInt16LE(16, 34);
    buffer.write('data', 36);
    buffer.writeUInt32LE(dataSize, 40);
    return buffer;
}

const SILENCE_WAV = createSilenceWav();

async function playSilence(voip, callId) {
    if (!callId) return false;
    try {
        await withAudioFile(SILENCE_WAV, 'wav', async (file) => {
            await voip.loadAudio(callId, file);
        });
        return true;
    } catch {
        return false;
    }
}

function playbackTimeoutMs(target, durationSecs) {
    const seconds = Number(durationSecs) || Number(target?.seconds) || 0;
    if (seconds > 0) return Math.max(30000, Math.ceil((seconds + 45) * 1000));
    return DEFAULT_PLAYBACK_TIMEOUT_MS;
}

function createVideoWaiter() {
    const controller = new AbortController();
    return {
        signal: controller.signal,
        skip() {
            if (!controller.signal.aborted) controller.abort('skipped');
        },
        stop() {
            if (!controller.signal.aborted) controller.abort('stopped');
        },
        dispose() {
            if (!controller.signal.aborted) controller.abort('cancelled');
        }
    };
}

function abortResult(signal) {
    const reason = signal?.reason;
    if (reason === 'skipped' || reason === 'stopped' || reason === 'timeout') return reason;
    return 'cancelled';
}

async function ensureVideoSend(voip, callId, signal) {
    let call = voip.getCall(callId);
    if (!call || call.isEnded) throw new Error('Panggilan berakhir sebelum video diputar.');
    if (call.mediaType === 'video') {
        await voip.setVideoEnabled(callId, true);
        return voip.getCall(callId) || call;
    }

    const onAbort = () => {
        try {
            const pending = voip.cancelVideoUpgrade?.(callId);
            if (pending?.catch) pending.catch(() => {});
        } catch {}
    };
    if (signal) {
        if (signal.aborted) return null;
        signal.addEventListener('abort', onAbort, { once: true });
    }
    let result;
    try {
        result = await voip.requestVideoUpgrade(callId);
    } finally {
        if (signal) {
            try { signal.removeEventListener('abort', onAbort); } catch {}
        }
    }
    if (signal?.aborted) return null;
    if (result !== 'accepted') {
        const reasons = {
            rejected: 'ditolak peserta lain',
            rejected_by_timeout: 'tidak dijawab',
            timeout: 'server tidak merespons',
            error: 'gagal',
            cancelled: 'dibatalkan'
        };
        throw new Error(`Panggilan tidak bisa diubah ke video (${reasons[result] || result}).`);
    }
    call = voip.getCall(callId);
    if (!call || call.isEnded) throw new Error('Panggilan berakhir saat mengaktifkan video.');
    return call;
}

function watchPlayback(voip, callId, timeoutMs) {
    let settled = false;
    let resolvePromise;
    let rejectPromise;
    const promise = new Promise((resolve, reject) => {
        resolvePromise = resolve;
        rejectPromise = reject;
    });
    const cleanup = () => {
        clearTimeout(timer);
        clearInterval(poll);
        if (typeof voip.off === 'function') {
            try { voip.off('call_outbound_audio_finished', onFinished); } catch {}
        }
    };
    const finish = (value, err) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (err) rejectPromise(err);
        else resolvePromise(value);
    };
    const onFinished = (call) => {
        if (String(call?.callId) === String(callId)) finish('finished');
    };
    const timer = setTimeout(() => finish('timeout'), timeoutMs);
    const poll = setInterval(() => {
        const call = voip.getCall?.(callId);
        if (!call || call.isEnded) finish(null, new Error('Panggilan berakhir saat lagu diputar'));
    }, 1000);
    if (typeof voip.on === 'function') voip.on('call_outbound_audio_finished', onFinished);
    return {
        promise,
        skip: () => finish('skipped'),
        stop: () => finish('stopped'),
        dispose: () => finish('cancelled')
    };
}

function songCaption(target, song, call, state) {
    const lines = [
        '🎧 *PLAY CALL*',
        `🎵 *Judul:* ${song.title || target.title}`,
        `👤 *Channel:* ${target.channel}`,
        `⏱️ *Durasi:* ${formatDuration(target.seconds)}`,
        `💾 *Ukuran:* ${fmtSize(song.filesize)}`,
        `📞 *Panggilan:* ${call?.stateData?.state || (call?.isActive ? 'active' : 'terhubung')}`,
        '✅ Audio sedang diputar ke panggilan grup.'
    ];
    if (state?.queue?.length) {
        lines.push(`⏳ *Berikutnya:* ${state.queue[0].query}`);
        lines.push(`📋 *Antrean:* ${state.queue.length} lagu`);
    }
    return lines.join('\n');
}

function videoCaption(target, song, call, state, media) {
    const lines = [
        '🎬 *PLAY VIDEO*',
        `🎵 *Judul:* ${song.title || target.title}`,
        `👤 *Channel:* ${target.channel}`,
        `⏱️ *Durasi:* ${formatDuration(media.durationSecs || target.seconds)}`,
        `💾 *Ukuran:* ${fmtSize(song.filesize)}`,
        `📺 *Video:* H.264 ${media.outputHeight || 360}p @ ${VIDEO_FPS} fps`,
        `🔊 *Audio:* ${media.hasAudio ? 'live 16 kHz' : 'tanpa audio'}`,
        `📞 *Panggilan:* ${call?.stateData?.state || (call?.isActive ? 'active' : 'terhubung')}`,
        '✅ Video sedang diputar ke panggilan grup.'
    ];
    if (state?.queue?.length) {
        lines.push(`⏳ *Berikutnya:* ${state.queue[0].query}`);
        lines.push(`📋 *Antrean:* ${state.queue.length} media`);
    }
    return lines.join('\n');
}

function errorText(err, video = false) {
    return `❌ *Gagal memutar ${video ? 'video' : 'audio'}!*\nAlasan: ${err?.message || err}`;
}

async function playJob(sock, from, voip, state, job) {
    const current = {
        phase: 'preparing',
        query: job.query,
        video: Boolean(job.video),
        target: null,
        song: null,
        callId: null,
        skipRequested: false,
        waiter: null
    };
    state.current = current;
    let weJoined = false;
    let startedId = null;
    let videoDir;
    let callId = null;
    let call = job.startNew ? null : pickCall(voip, from);

    try {
        if (!job.startNew) {
            if (!call) {
                const joinable = rememberedJoinable(sock, from);
                if (joinable) {
                    try {
                        await job.reply('📞 Bergabung kembali ke panggilan grup...').catch(() => {});
                        await voip.joinCall(joinable.callId);
                        call = voip.getCall(joinable.callId);
                        weJoined = true;
                    } catch {
                        sock.zapo?.voipJoinableByGroup?.delete(from);
                        call = pickCall(voip, from) || call;
                    }
                }
            }
            if (!call) throw new Error('Tidak ada panggilan grup yang bisa diputar.');
            callId = call.callId;
            if (!call.isActive) {
                if (call.isAcceptBlocked) throw new Error('Panggilan masuk sedang diblokir oleh batas panggilan bersamaan.');
                if (call.canAccept) {
                    await voip.acceptCall(call.callId);
                    weJoined = true;
                }
            }
            await job.reply(`🎧 Menyiapkan *"${job.query}"* untuk panggilan grup...`).catch(() => {});
        } else {
            await job.reply(`🎧 Memulai panggilan grup dan menyiapkan *"${job.query}"*...`).catch(() => {});
        }

        const target = await resolveTarget(job.query);
        current.target = target;
        current.phase = 'resolving';
        await job.reply(`🔎 *${target.title}*\n👤 ${target.channel}\n⏳ Mengunduh ${job.video ? 'video' : 'audio'}...`).catch(() => {});

        if (job.video) videoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'manzxy-playcall-'));
        const file = videoDir && path.join(videoDir, 'video.mp4');
        const song = job.video ? await fetchVideo(target.url, file) : await fetchAudio(target.url);
        current.song = song;

        if (current.skipRequested || state.stopRequested) {
            if (!state.queue.length && !state.stopRequested) {
                await job.reply(`⏭️ *${target.title}* dilewati.`).catch(() => {});
            }
            return state.stopRequested ? 'stop' : 'skipped';
        }

        if (job.startNew) {
            const meta = await sock.groupMetadata(from).catch(() => job.groupMetadata);
            const participants = buildParticipants(meta, sock);
            if (!participants.length) throw new Error('Tidak ada peserta grup dengan LID yang bisa dihubungi.');
            startedId = await voip.startCall({
                groupJid: from,
                participants,
                ...(job.video ? { isVideo: true } : {})
            });
            callId = startedId;
            current.callId = callId;
        } else {
            const latest = pickCall(voip, from) || call;
            if (!latest) throw new Error('Panggilan grup berakhir saat menyiapkan media.');
            callId = latest.callId;
            current.callId = callId;
        }

        const activeCall = await waitActive(voip, callId, job.startNew ? 60000 : 45000);
        if (current.skipRequested || state.stopRequested) {
            if (!state.queue.length && startedId) await voip.endCall(startedId).catch(() => {});
            if (!state.queue.length && !state.stopRequested) {
                await job.reply(`⏭️ *${target.title}* dilewati.`).catch(() => {});
            }
            return state.stopRequested ? 'stop' : 'skipped';
        }

        let playbackResult = 'cancelled';
        if (job.video) {
            const waiter = createVideoWaiter();
            current.waiter = waiter;
            current.phase = 'upgrading';
            if (state.stopRequested) waiter.stop();
            else if (current.skipRequested) waiter.skip();
            try {
                if (!waiter.signal.aborted) {
                    await ensureVideoSend(voip, callId, waiter.signal);
                }
                if (waiter.signal.aborted) {
                    playbackResult = abortResult(waiter.signal);
                } else {
                    const media = await probeMedia(file);
                    if (waiter.signal.aborted) {
                        playbackResult = abortResult(waiter.signal);
                    } else {
                        if (media.hasAudio) voip.setExternalAudioMode(callId, true);
                        const timeoutMs = media.durationSecs || target.seconds ? playbackTimeoutMs(target, media.durationSecs) : 6 * 3600000;
                        const ended = await playVideoFile({
                            voip,
                            callId,
                            file,
                            info: media,
                            signal: waiter.signal,
                            timeoutMs,
                            onStarted: () => {
                                current.phase = 'playing';
                                return job.reply(videoCaption(target, song, voip.getCall(callId) || activeCall, state, media)).catch(() => {});
                            }
                        });
                        playbackResult = ended.result;
                        logInfo('PLAYCALL', `video ${ended.result}: ${ended.framesAccepted}/${ended.sourceFrames} frame, drop=${ended.framesDropped} (late=${ended.sourceSkippedLate}, backlog=${ended.sourceSkippedBacklog}, enc=${ended.sourceSkippedEncoder}), audio=${ended.audioMs}ms`);
                    }
                }
            } finally {
                current.waiter = null;
                try { voip.setExternalAudioMode(callId, false); } catch {}
                try { await voip.setVideoEnabled(callId, false); } catch {}
            }
        } else {
            const waiter = watchPlayback(voip, callId, playbackTimeoutMs(target));
            current.waiter = waiter;
            current.phase = 'playing';
            try {
                await withAudioFile(song.buffer, song.ext, async (file) => {
                    await voip.loadAudio(callId, file);
                });
                if (current.skipRequested || state.stopRequested) waiter.stop();
                if (!current.skipRequested && !state.stopRequested) {
                    await job.reply(songCaption(target, song, activeCall, state)).catch(() => {});
                }
                playbackResult = await waiter.promise;
            } finally {
                waiter.dispose();
                current.waiter = null;
            }
        }

        const mediaLabel = job.video ? 'Video' : 'Lagu';
        if (!state.stopRequested) {
            if (playbackResult === 'skipped') {
                await playSilence(voip, callId);
                if (!state.queue.length) {
                    await job.reply(`⏹️ ${mediaLabel} dilewati. Antrean kosong, pemutaran dihentikan.`).catch(() => {});
                }
            } else if (playbackResult === 'timeout') {
                await job.reply(`⏱️ Batas waktu pemutaran *${song.title || target.title}* habis, lanjut ke antrean berikutnya.`).catch(() => {});
            } else if (playbackResult === 'finished' && !state.queue.length) {
                await job.reply(`✅ ${mediaLabel} selesai diputar. Antrean kosong.`).catch(() => {});
            }
        }

        return playbackResult === 'stopped' || state.stopRequested ? 'stop' : 'ok';
    } catch (err) {
        if (startedId) await voip.endCall(startedId).catch(() => {});
        else if (weJoined && callId) await voip.leaveCall(callId).catch(() => {});
        if (!pickCall(voip, from)) state.queue.length = 0;
        if (!state.stopRequested) await job.reply(errorText(err, job.video)).catch(() => {});
        return 'error';
    } finally {
        if (state.current === current) state.current = null;
        if (videoDir) await fs.rm(videoDir, { recursive: true, force: true }).catch(() => {});
    }
}

async function runQueue(sock, from, voip, state) {
    if (state.processing) return;
    state.processing = true;
    try {
        while (state.queue.length && !state.stopRequested) {
            const job = state.queue.shift();
            const result = await playJob(sock, from, voip, state, job);
            if (result === 'stop' || state.stopRequested) break;
        }
    } finally {
        state.processing = false;
        if (state.stopRequested) state.current = null;
        if (state.queue.length && !state.stopRequested) {
            setImmediate(() => { runQueue(sock, from, voip, state).catch(() => {}); });
        }
    }
}

module.exports = {
    name: 'Play Call',
    command: ['playcall', 'playvideo'],
    category: 'group',
    description: 'Putar audio/video YouTube ke panggilan grup dengan antrean, skip, dan stop',
    usage: '.playcall <judul lagu> | .playcall video <judul> | .playvideo <judul> | .playcall start <judul> | .playvideo start <judul> | .playcall skip|stop|status',
    group: true,

    async execute(sock, m, { args, from, prefix, command, reply, groupMetadata, isAdmin, isOwner }) {
        let voip;
        try { voip = getVoip(sock); }
        catch (err) { return reply(`❌ ${err.message}`); }
        const tokens = Array.isArray(args) ? args.map(String) : [];
        if (String(tokens[0] || '').toLowerCase() === 'video' &&
            ['status', 'skip', 'next', 'stop', 'help'].includes(String(tokens[1] || '').toLowerCase())) {
            tokens.shift();
        }
        const sub = String(tokens[0] || '').toLowerCase();
        const state = getGroupState(sock, from);
        const isVideoCommand = String(command || '').toLowerCase() === 'playvideo';

        if (!tokens.length || sub === 'help') {
            return reply([
                '🎧 *PLAY CALL / VIDEO*',
                `• \`${prefix}playcall <judul lagu>\` — putar audio YouTube ke panggilan grup`,
                `• \`${prefix}playcall video <judul>\` — putar video YouTube ke panggilan grup`,
                `• \`${prefix}playvideo <judul>\` — alias untuk memutar video`,
                `• \`${prefix}playcall start <judul lagu>\` — mulai panggilan grup lalu putar audio (admin)`,
                `• \`${prefix}playvideo start <judul>\` — mulai panggilan video grup lalu putar (admin)`,
                `• \`${prefix}playcall skip\` — lewati audio/video yang sedang diputar`,
                `• \`${prefix}playcall stop\` — hapus antrean dan keluar dari panggilan grup`,
                `• \`${prefix}playcall status\` — lihat panggilan, media aktif, dan antrean`,
                '',
                '📋 Jika media masih diputar, permintaan baru otomatis masuk antrean dan diputar setelah selesai.',
                '🎬 Video membutuhkan panggilan video grup; panggilan audio akan di-upgrade otomatis.'
            ].join('\n'));
        }

        if (sub === 'status') {
            const calls = groupCalls(voip, from);
            const lines = [];
            if (calls.length) {
                lines.push('📞 *PANGGILAN GRUP*');
                lines.push(...calls.map((c) => {
                    const duration = Number(c.stateData?.durationSecs) || 0;
                    const kind = c.mediaType === 'video' ? '🎬 video' : '🎧 audio';
                    return `• \`${c.stateData?.state || 'unknown'}\` — ${duration ? formatDuration(duration) : 'baru saja'} — ${kind} — \`${c.callId}\``;
                }));
            } else {
                lines.push('📞 Tidak ada panggilan grup yang dilacak.');
            }
            if (state.current) {
                const title = state.current.song?.title || state.current.target?.title || state.current.query;
                const kind = state.current.video ? 'video' : 'lagu';
                const icon = state.current.video ? '🎬' : '🎵';
                const phase = state.current.phase === 'playing' ? `sedang memutar ${kind}` : 'sedang disiapkan';
                lines.push(`${icon} *${phase}:* ${title}`);
            } else if (state.queue.length) {
                lines.push('🎵 Tidak ada media yang sedang diputar.');
            }
            if (state.queue.length) {
                lines.push(`📋 *Antrean (${state.queue.length}):*`);
                lines.push(...state.queue.slice(0, 5).map((job, i) => `${i + 1}. ${job.video ? '🎬' : '🎵'} ${job.query}`));
                if (state.queue.length > 5) lines.push(`… +${state.queue.length - 5} media lagi`);
            }
            return reply(lines.join('\n'));
        }

        if (sub === 'skip' || sub === 'next') {
            const current = state.current;
            if (!current) {
                if (state.queue.length) return reply(`⏳ Belum ada media yang diputar. Ada ${state.queue.length} media dalam antrean.`);
                return reply('📭 Tidak ada media yang sedang diputar.');
            }
            current.skipRequested = true;
            if (current.waiter) current.waiter.skip();
            const title = current.song?.title || current.target?.title || current.query;
            if (current.phase === 'preparing' || current.phase === 'resolving') {
                return reply(`⏭️ *${title}* akan dilewati setelah proses unduh selesai.`);
            }
            return reply(`⏭️ Melewati *${title}*...`);
        }

        if (sub === 'stop') {
            const hadQueue = state.queue.length > 0;
            const hadCurrent = !!state.current;
            state.stopRequested = true;
            state.queue.length = 0;
            if (state.current) {
                state.current.skipRequested = true;
                state.current.waiter?.stop();
            }
            const stopped = await stopGroupCalls(voip, from).catch(() => 0);
            const parts = [];
            if (hadQueue || hadCurrent) parts.push('Antrean dibersihkan.');
            if (stopped) parts.push(`Berhenti dari ${stopped} panggilan grup.`);
            if (!parts.length) parts.push('Tidak ada media atau panggilan grup aktif.');
            return reply(`⏹️ ${parts.join(' ')}`);
        }

        let startNew = false;
        let video = isVideoCommand;
        while (tokens.length) {
            const head = String(tokens[0]).toLowerCase();
            if (head === 'start') {
                startNew = true;
                tokens.shift();
                continue;
            }
            if (head === 'video') {
                video = true;
                tokens.shift();
                continue;
            }
            break;
        }
        const query = tokens.join(' ').trim();
        if (!query) {
            const label = video ? 'video' : 'lagu';
            const sample = isVideoCommand
                ? `${prefix}playvideo${startNew ? ' start' : ''} <judul video>`
                : `${prefix}playcall${startNew ? ' start' : ''}${video ? ' video' : ''} <judul ${label}>`;
            return reply(`❌ Masukkan judul ${label}.\nContoh: \`${sample}\``);
        }
        if (startNew && !(isAdmin || isOwner)) return reply('❌ Hanya admin grup yang boleh memulai panggilan baru.');

        const call = pickCall(voip, from);
        const busy = state.processing || !!state.current || state.queue.length > 0;
        if (startNew && busy) startNew = false;
        if (!startNew && !call && !state.current && !rememberedJoinable(sock, from)) {
            return reply([
                '📞 Tidak ada panggilan grup yang bisa diputar.',
                video
                    ? `Mulai panggilan video dulu, atau ketik \`${prefix}playvideo start <judul>\` untuk memulai dari bot (admin).`
                    : `Mulai panggilan grup dulu, atau ketik \`${prefix}playcall start <judul lagu>\` untuk memulai dari bot (admin).`
            ].join('\n'));
        }

        const job = { query, startNew, video, reply, groupMetadata };
        state.stopRequested = false;
        state.queue.push(job);

        if (busy) {
            const position = state.queue.length;
            if (!state.processing && !state.current) {
                runQueue(sock, from, voip, state).catch((err) => reply(errorText(err, job.video)).catch(() => {}));
            }
            const currentTitle = state.current?.song?.title || state.current?.target?.title || state.current?.query;
            const currentKind = state.current?.video ? 'video' : 'lagu';
            return reply([
                `⏳ *Masuk antrean #${position}*`,
                `${video ? '🎬' : '🎵'} ${query}`,
                currentTitle ? `▶️ Sedang diputar: ${currentTitle}` : '▶️ Menunggu giliran diputar.',
                '',
                `_Akan diputar otomatis setelah ${currentKind} saat ini selesai. Ketik \`${prefix}${command} skip\` untuk melewati._`
            ].join('\n'));
        }

        runQueue(sock, from, voip, state).catch((err) => reply(errorText(err, job.video)).catch(() => {}));
    }
};
