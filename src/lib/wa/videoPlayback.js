const { spawn } = require('node:child_process');

const VIDEO_FPS = 24;
const VIDEO_BITRATE = '500k';
const VIDEO_MAXRATE = '600k';
const VIDEO_BUFSIZE = '1200k';
const VIDEO_KEYFRAME_SECS = 2;
const AUDIO_RATE = 16000;
const AUDIO_TICK_MS = 20;
const AUDIO_CHUNK_SAMPLES = (AUDIO_RATE * AUDIO_TICK_MS) / 1000;
const SOURCE_QUEUE_HIGH = 16;
const SOURCE_QUEUE_LOW = 4;
const VIDEO_PREFILL = 4;
const MAX_ENCODE_QUEUE = 2;
const MAX_SEND_BACKLOG_BYTES = 15000;
const AUDIO_QUEUE_HIGH_BYTES = AUDIO_RATE * 4 * 4;
const AUDIO_QUEUE_LOW_BYTES = AUDIO_RATE * 4 * 1;
const AUDIO_FEED_TARGET_MS = 120;
const AUDIO_FEED_TOPUP_LIMIT = 8;
const AUDIO_FEED_REJECT_LIMIT = 25;
const MAX_SOURCE_HEIGHT = 360;
const VIDEO_START_TIMEOUT_MS = 12000;
const MAX_STDERR_CHARS = 2000;
const MAX_CATCHUP_STEPS = 60;

function targetHeightFor(height) {
    const h = Number(height) || 0;
    const capped = Math.min(MAX_SOURCE_HEIGHT, h > 0 ? h : MAX_SOURCE_HEIGHT);
    return Math.max(2, Math.floor(capped / 2) * 2);
}

function targetSizeFor(width, height) {
    const w = Math.max(0, Number(width) || 0);
    const h = Math.max(0, Number(height) || 0);
    const outHeight = targetHeightFor(h);
    if (!w || !h) return { width: 640, height: outHeight };
    const outWidth = Math.max(2, Math.round(((w * outHeight) / h) / 2) * 2);
    return { width: outWidth, height: outHeight };
}

function videoRotation(video) {
    const values = [];
    if (video?.tags?.rotate !== undefined) values.push(Number(video.tags.rotate));
    if (Array.isArray(video?.side_data_list)) {
        for (const item of video.side_data_list) {
            if (item?.rotation !== undefined) values.push(Number(item.rotation));
        }
    }
    for (const value of values) {
        if (Number.isFinite(value) && value !== 0) return value;
    }
    return 0;
}

function probeMedia(file) {
    return new Promise((resolve, reject) => {
        const proc = spawn('ffprobe', [
            '-v', 'error',
            '-print_format', 'json',
            '-show_format',
            '-show_streams',
            file
        ], { stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        let err = '';
        proc.stdout.on('data', (chunk) => {
            out += chunk.toString();
            if (out.length > 1024 * 1024) proc.kill('SIGKILL');
        });
        proc.stderr.on('data', (chunk) => {
            err += chunk.toString();
            if (err.length > MAX_STDERR_CHARS) err = err.slice(-MAX_STDERR_CHARS);
        });
        proc.on('error', (error) => {
            reject(new Error(`ffprobe tidak dapat dijalankan: ${error.message}`));
        });
        proc.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(err.trim() || `ffprobe gagal (kode ${code})`));
                return;
            }
            let data;
            try {
                data = JSON.parse(out);
            } catch {
                reject(new Error('Hasil ffprobe tidak valid.'));
                return;
            }
            const streams = Array.isArray(data.streams) ? data.streams : [];
            const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
            if (!video) {
                reject(new Error('Berkas tidak memiliki stream video.'));
                return;
            }
            const audio = streams.find((s) => s.codec_type === 'audio');
            const rawWidth = Number(video.width) || 0;
            const rawHeight = Number(video.height) || 0;
            const rotation = videoRotation(video);
            const sideways = Math.abs(rotation) % 180 === 90;
            const displayWidth = sideways ? rawHeight : rawWidth;
            const displayHeight = sideways ? rawWidth : rawHeight;
            const size = targetSizeFor(displayWidth, displayHeight);
            resolve({
                durationSecs: Math.max(0, Number(data.format?.duration) || 0),
                hasAudio: Boolean(audio),
                videoIndex: Number(video.index),
                audioIndex: audio ? Number(audio.index) : -1,
                width: rawWidth,
                height: rawHeight,
                displayWidth,
                displayHeight,
                rotation,
                outputWidth: size.width,
                outputHeight: size.height
            });
        });
    });
}

function findAud(buffer, from = 0) {
    for (let i = from; i + 4 < buffer.length; i++) {
        if (buffer[i] !== 0 || buffer[i + 1] !== 0) continue;
        if (buffer[i + 2] === 0 && buffer[i + 3] === 1 && buffer[i + 4] === 9) return i;
        if (buffer[i + 2] === 1 && buffer[i + 3] === 9) return i;
    }
    return -1;
}

function isH264KeyFrame(buffer) {
    if (!buffer?.length) return false;
    for (let i = 0; i + 3 < buffer.length; i++) {
        if (buffer[i] !== 0 || buffer[i + 1] !== 0) continue;
        let header = -1;
        if (buffer[i + 2] === 1) header = i + 3;
        else if (buffer[i + 2] === 0 && buffer[i + 3] === 1) header = i + 4;
        if (header >= 0 && header < buffer.length && (buffer[header] & 0x1f) === 5) return true;
    }
    return false;
}

class AccessUnitSplitter {
    constructor() {
        this.buffer = Buffer.alloc(0);
    }

    push(chunk) {
        if (!chunk?.length) return [];
        this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : Buffer.from(chunk);
        return this.drain(false);
    }

    end() {
        return this.drain(true);
    }

    drain(final) {
        const out = [];
        let start = findAud(this.buffer, 0);
        if (start < 0) {
            if (!final && this.buffer.length > 4) {
                this.buffer = this.buffer.subarray(this.buffer.length - 4);
            } else if (final) {
                this.buffer = Buffer.alloc(0);
            }
            return out;
        }
        if (start > 0) this.buffer = this.buffer.subarray(start);
        while (true) {
            const next = findAud(this.buffer, 5);
            if (next < 0) break;
            out.push(this.buffer.subarray(0, next));
            this.buffer = this.buffer.subarray(next);
        }
        if (final && this.buffer.length) {
            out.push(this.buffer);
            this.buffer = Buffer.alloc(0);
        }
        return out;
    }
}

class RawFrameSplitter {
    constructor(frameSize) {
        this.frameSize = Math.max(1, frameSize | 0);
        this.buffer = Buffer.allocUnsafe(this.frameSize);
        this.offset = 0;
        this.partial = false;
    }

    push(chunk) {
        const out = [];
        let at = 0;
        while (at < chunk.length) {
            const take = Math.min(chunk.length - at, this.frameSize - this.offset);
            chunk.copy(this.buffer, this.offset, at, at + take);
            this.offset += take;
            at += take;
            if (this.offset === this.frameSize) {
                out.push(this.buffer);
                this.buffer = Buffer.allocUnsafe(this.frameSize);
                this.offset = 0;
            }
        }
        if (out.length) this.partial = this.offset > 0;
        return out;
    }

    get leftover() {
        return this.offset;
    }
}

class PcmQueue {
    constructor(options = {}) {
        this.chunks = [];
        this.head = 0;
        this.bytes = 0;
        this.pending = Buffer.alloc(0);
        this.paused = false;
        this.onHigh = options.onHigh || null;
        this.onLow = options.onLow || null;
    }

    get available() {
        return Math.floor(this.bytes / 4);
    }

    push(chunk) {
        if (!chunk?.length) return;
        const data = this.pending.length ? Buffer.concat([this.pending, chunk]) : chunk;
        const usable = data.length - (data.length % 4);
        if (usable > 0) {
            this.chunks.push(usable === data.length ? data : data.subarray(0, usable));
            this.bytes += usable;
        }
        this.pending = usable < data.length ? Buffer.from(data.subarray(usable)) : Buffer.alloc(0);
        if (!this.paused && this.bytes >= AUDIO_QUEUE_HIGH_BYTES) {
            const pause = this.onHigh ? this.onHigh() !== false : true;
            this.paused = pause;
        }
    }

    finish() {
        this.pending = Buffer.alloc(0);
    }

    consumeBytes(amount) {
        let left = Math.min(Math.max(0, amount), this.bytes);
        const removed = left;
        while (left > 0) {
            const first = this.chunks[0];
            const available = first.length - this.head;
            if (available <= left) {
                left -= available;
                this.bytes -= available;
                this.chunks.shift();
                this.head = 0;
            } else {
                this.head += left;
                this.bytes -= left;
                left = 0;
            }
        }
        if (this.paused && this.bytes <= AUDIO_QUEUE_LOW_BYTES) {
            this.paused = false;
            try { this.onLow?.(); } catch {}
        }
        return removed;
    }

    skipSamples(samples) {
        return Math.floor(this.consumeBytes(Math.max(0, samples) * 4) / 4);
    }

    takeSamples(maxSamples) {
        const count = Math.min(Math.max(0, maxSamples), this.available);
        if (!count) return null;
        const out = new Float32Array(count);
        let written = 0;
        while (written < count) {
            const first = this.chunks[0];
            const availableBytes = first.length - this.head;
            const takeSamples = Math.min((availableBytes / 4) | 0, count - written);
            for (let i = 0; i < takeSamples; i++) {
                out[written + i] = first.readFloatLE(this.head + i * 4);
            }
            this.head += takeSamples * 4;
            written += takeSamples;
            if (this.head >= first.length) {
                this.chunks.shift();
                this.head = 0;
            }
        }
        this.bytes -= written * 4;
        if (this.paused && this.bytes <= AUDIO_QUEUE_LOW_BYTES) {
            this.paused = false;
            try { this.onLow?.(); } catch {}
        }
        return out;
    }
}

function killProcess(proc) {
    if (!proc) return;
    try { proc.kill('SIGKILL'); } catch {}
    try { proc.stdout?.destroy(); } catch {}
    try { proc.stderr?.destroy(); } catch {}
    try { proc.stdin?.destroy(); } catch {}
}

function resolveBacklogProbe(voip, callId) {
    try {
        const plane = voip?.manager?.calls?.get?.(callId)?.media?.plane;
        if (plane && typeof plane.sendBacklog === 'function') {
            return () => {
                try { return Math.max(0, Number(plane.sendBacklog()) || 0); } catch { return 0; }
            };
        }
    } catch {}
    return null;
}

function playVideoFile(options) {
    const { voip, callId, file, info, signal, timeoutMs, onStarted } = options;
    return new Promise((resolve, reject) => {
        let settled = false;
        let pacing = false;
        let videoStarted = false;
        let audioStarted = false;
        let audioDone = !info.hasAudio;
        let videoDone = false;
        let sourceDone = false;
        let decoderClosed = false;
        let decoderPaused = false;
        let encoderClosed = false;
        let encoderDrainBlocked = false;
        let audioSourceEnded = false;
        let videoProc = null;
        let encoderProc = null;
        let audioProc = null;
        let sourceFrames = [];
        let encodeQueue = [];
        let encodedFrames = [];
        let reader = new AccessUnitSplitter();
        let rawSplitter = null;
        let audioQueue = null;
        let sourceIndex = 0;
        let sourceFramesRead = 0;
        let sourceSubmitted = 0;
        let sourceSkippedLate = 0;
        let sourceSkippedBacklog = 0;
        let sourceSkippedEncoder = 0;
        let inFlightEncode = 0;
        let framesSent = 0;
        let framesDroppedEncoded = 0;
        let packets = 0;
        let firstFrameIndex = -1;
        let firstAcceptedAt = 0;
        let startedAt = 0;
        let audioSkipRemaining = 0;
        let audioSkippedSamples = 0;
        let audioFedSamples = 0;
        let audioFeedRejected = 0;
        let videoStderr = '';
        let audioStderr = '';
        let gateTimer = null;
        let videoStartTimer = null;
        let timeoutTimer = null;
        let pollTimer = null;
        let videoTimer = null;
        let audioTimer = null;
        const backlogProbe = resolveBacklogProbe(voip, callId);
        const outputWidth = Math.max(2, Number(info.outputWidth) || 0) || targetSizeFor(info.displayWidth || info.width, info.displayHeight || info.height).width;
        const outputHeight = Math.max(2, Number(info.outputHeight) || 0) || targetHeightFor(info.height);
        const frameBytes = Math.ceil((outputWidth * outputHeight * 3) / 2);
        const frameMs = 1000 / VIDEO_FPS;

        const clearTimer = (timer) => { if (timer) clearTimeout(timer); };
        const clearIntervalSafe = (timer) => { if (timer) clearInterval(timer); };

        function cleanup() {
            clearTimer(gateTimer);
            clearTimer(videoStartTimer);
            clearTimer(timeoutTimer);
            clearIntervalSafe(pollTimer);
            clearIntervalSafe(videoTimer);
            clearIntervalSafe(audioTimer);
            gateTimer = null;
            videoStartTimer = null;
            timeoutTimer = null;
            pollTimer = null;
            videoTimer = null;
            audioTimer = null;
            if (signal) {
                try { signal.removeEventListener('abort', onAbort); } catch {}
            }
            killProcess(videoProc);
            killProcess(encoderProc);
            killProcess(audioProc);
            videoProc = null;
            encoderProc = null;
            audioProc = null;
            sourceFrames = [];
            encodeQueue = [];
            encodedFrames = [];
            audioQueue = null;
        }

        function finish(result, error) {
            if (settled) return;
            settled = true;
            cleanup();
            if (error) {
                reject(error);
                return;
            }
            resolve({
                result,
                frames: framesSent,
                framesAccepted: framesSent,
                framesSubmitted: sourceSubmitted,
                framesDropped: sourceSkippedLate + sourceSkippedBacklog + sourceSkippedEncoder + framesDroppedEncoded,
                sourceFrames: sourceFramesRead,
                sourceSkippedLate,
                sourceSkippedBacklog,
                sourceSkippedEncoder,
                encodedDropped: framesDroppedEncoded,
                firstFrame: firstFrameIndex,
                packets,
                audioFedSamples,
                audioSkippedSamples,
                audioMs: Math.round((audioFedSamples / AUDIO_RATE) * 1000)
            });
        }

        function fail(error) {
            finish('error', error instanceof Error ? error : new Error(String(error)));
        }

        function onAbort() {
            const reason = signal?.reason;
            if (reason === 'skipped' || reason === 'stopped' || reason === 'timeout') {
                finish(reason);
                return;
            }
            finish('cancelled');
        }

        if (signal) {
            if (signal.aborted) {
                onAbort();
                return;
            }
            signal.addEventListener('abort', onAbort, { once: true });
        }

        function maybeFinish() {
            if (settled) return;
            if (videoDone && audioDone) finish('finished');
        }

        function currentBacklog() {
            return backlogProbe ? backlogProbe() : 0;
        }

        function maybeFinishVideo() {
            if (settled || videoDone || !sourceDone || !encoderClosed) return;
            if (inFlightEncode > 0 || encodeQueue.length > 0 || encodedFrames.length > 0) {
                pumpEncoded();
                if (inFlightEncode > 0 || encodeQueue.length > 0 || encodedFrames.length > 0) return;
            }
            if (!videoStarted) {
                fail(new Error('Video tidak dapat dikirim ke panggilan.'));
                return;
            }
            videoDone = true;
            maybeFinish();
        }

        function pumpEncoded() {
            if (settled) return;
            let guard = 0;
            while (encodedFrames.length && guard++ < 4) {
                const item = encodedFrames[0];
                if (videoStarted && currentBacklog() > MAX_SEND_BACKLOG_BYTES) return;
                let sent = 0;
                try {
                    sent = voip.feedLiveVideo(callId, item.data, item.timestampUs);
                } catch (error) {
                    fail(new Error(`Gagal mengirim video: ${error?.message || error}`));
                    return;
                }
                if (sent > 0) {
                    encodedFrames.shift();
                    packets += sent;
                    framesSent++;
                    if (!videoStarted) {
                        videoStarted = true;
                        firstFrameIndex = item.sourceIndex;
                        firstAcceptedAt = Date.now();
                        clearTimer(videoStartTimer);
                        videoStartTimer = null;
                        startTimeout();
                        try {
                            const pending = onStarted?.();
                            if (pending?.catch) pending.catch(() => {});
                        } catch {}
                        startAudio(Math.round((item.timestampUs * AUDIO_RATE) / 1000000));
                    }
                    continue;
                }
                if (item.keyFrame) return;
                encodedFrames.shift();
                framesDroppedEncoded++;
            }
        }

        function onEncodedUnit(unit) {
            if (settled) return;
            const meta = encodeQueue.shift();
            if (meta) inFlightEncode = Math.max(0, inFlightEncode - 1);
            if (!meta) return;
            encodedFrames.push({
                data: unit,
                timestampUs: meta.timestampUs,
                sourceIndex: meta.sourceIndex,
                keyFrame: isH264KeyFrame(unit)
            });
            pumpEncoded();
            maybeFinishVideo();
        }

        function startTimeout() {
            if (timeoutTimer || settled) return;
            const limit = Math.max(1000, Number(timeoutMs) || 30 * 60 * 1000);
            timeoutTimer = setTimeout(() => finish('timeout'), limit);
        }

        function startAudio(skipSamples) {
            if (settled || audioStarted) return;
            if (!info.hasAudio) {
                audioDone = true;
                maybeFinish();
                return;
            }
            audioStarted = true;
            audioSkipRemaining = Math.max(0, Math.round(skipSamples));
            audioTimer = setInterval(tickAudio, AUDIO_TICK_MS);
            tickAudio();
        }

        function tickAudio() {
            if (settled || !audioStarted || !audioQueue) return;
            if (audioSkipRemaining > 0) {
                const available = audioQueue.available;
                if (available > 0) {
                    const skipped = audioQueue.skipSamples(Math.min(available, audioSkipRemaining));
                    audioSkipRemaining -= skipped;
                    audioSkippedSamples += skipped;
                }
                if (audioSkipRemaining > 0) {
                    if (audioSourceEnded && audioQueue.available <= 0) {
                        audioSkipRemaining = 0;
                    } else {
                        if (audioProc?.stdout?.isPaused?.()) {
                            try { audioProc.stdout.resume(); } catch {}
                        }
                        return;
                    }
                }
            }
            let fed = 0;
            while (!settled && fed < AUDIO_FEED_TOPUP_LIMIT) {
                const bufferedMs = voip.getLiveBufferMs(callId);
                if (bufferedMs >= AUDIO_FEED_TARGET_MS) break;
                const take = Math.min(AUDIO_CHUNK_SAMPLES, audioQueue.available);
                if (take <= 0) break;
                const samples = audioQueue.takeSamples(take);
                if (!samples?.length) break;
                let after;
                try {
                    after = voip.feedLiveAudio(callId, samples);
                } catch (error) {
                    fail(new Error(`Gagal mengirim audio video: ${error?.message || error}`));
                    return;
                }
                audioFedSamples += samples.length;
                fed++;
                if (after > 0) {
                    audioFeedRejected = 0;
                } else {
                    audioFeedRejected++;
                    if (audioFeedRejected >= AUDIO_FEED_REJECT_LIMIT) {
                        fail(new Error('Audio live panggilan tidak aktif; audio video tidak dapat dikirim.'));
                        return;
                    }
                }
                if (take < AUDIO_CHUNK_SAMPLES) break;
            }
            if (audioSourceEnded && audioQueue.available <= 0) {
                const bufferedMs = voip.getLiveBufferMs(callId);
                if (bufferedMs <= 10) {
                    audioDone = true;
                    maybeFinish();
                }
            }
        }

        function prepareAudio() {
            if (!info.hasAudio) return;
            audioQueue = new PcmQueue({
                onHigh: () => {
                    if (audioSkipRemaining > 0) return false;
                    try { audioProc?.stdout?.pause(); } catch {}
                    return true;
                },
                onLow: () => { try { audioProc?.stdout?.resume(); } catch {} }
            });
            audioProc = spawn('ffmpeg', [
                '-hide_banner', '-loglevel', 'error', '-nostdin',
                '-i', file,
                '-map', `0:${info.audioIndex}`,
                '-vn', '-sn', '-dn',
                '-ac', '1',
                '-ar', String(AUDIO_RATE),
                '-f', 'f32le',
                'pipe:1'
            ], { stdio: ['ignore', 'pipe', 'pipe'] });
            audioProc.stdout.on('data', (chunk) => {
                if (settled) return;
                audioQueue?.push(chunk);
            });
            audioProc.stderr.on('data', (chunk) => {
                audioStderr += chunk.toString();
                if (audioStderr.length > MAX_STDERR_CHARS) audioStderr = audioStderr.slice(-MAX_STDERR_CHARS);
            });
            audioProc.on('error', (error) => {
                fail(new Error(`ffmpeg audio gagal dijalankan: ${error.message}`));
            });
            audioProc.on('close', (code) => {
                if (settled) return;
                audioQueue?.finish();
                if (code !== 0) {
                    fail(new Error(`Gagal memproses audio video: ${audioStderr.trim() || `ffmpeg keluar dengan kode ${code}`}`));
                    return;
                }
                audioSourceEnded = true;
            });
        }

        function startPacing() {
            if (settled || pacing) return;
            if (!sourceFrames.length) {
                if (decoderClosed) fail(new Error('Video tidak memiliki frame yang bisa diputar.'));
                return;
            }
            pacing = true;
            clearTimer(gateTimer);
            gateTimer = null;
            startedAt = performance.now();
            videoStartTimer = setTimeout(() => {
                if (settled || videoStarted) return;
                fail(new Error('Video belum bisa dikirim ke panggilan. Pastikan panggilan mendukung video.'));
            }, VIDEO_START_TIMEOUT_MS);
            videoTimer = setInterval(tickVideo, 5);
            tickVideo();
        }

        function maybeStartPacing() {
            if (settled || pacing) return;
            if (sourceFrames.length >= VIDEO_PREFILL || (decoderClosed && sourceFrames.length > 0)) {
                startPacing();
            } else if (decoderClosed && sourceFrames.length === 0) {
                fail(new Error('Video tidak memiliki frame yang bisa diputar.'));
            }
        }

        function resumeDecoderIfNeeded() {
            if (decoderPaused && sourceFrames.length <= SOURCE_QUEUE_LOW) {
                decoderPaused = false;
                try { videoProc?.stdout?.resume(); } catch {}
            }
        }

        function finalizeSource() {
            if (sourceDone || !decoderClosed || sourceFrames.length > 0) return;
            sourceDone = true;
            if (encoderProc?.stdin && !encoderProc.stdin.writableEnded) {
                try { encoderProc.stdin.end(); } catch {}
            }
        }

        function submitFrame(raw, index) {
            if (!encoderProc?.stdin?.writable || encoderDrainBlocked) {
                sourceSkippedEncoder++;
                return;
            }
            const timestampUs = Math.round((index * 1000000) / VIDEO_FPS);
            let ok = false;
            try {
                ok = encoderProc.stdin.write(raw);
            } catch (error) {
                fail(new Error(`Encoder video gagal menerima frame: ${error?.message || error}`));
                return;
            }
            sourceSubmitted++;
            inFlightEncode++;
            encodeQueue.push({ timestampUs, sourceIndex: index });
            if (!ok) encoderDrainBlocked = true;
        }

        function tickVideo() {
            if (settled || !pacing) return;
            pumpEncoded();
            const now = performance.now();
            let guard = 0;
            while (guard++ < MAX_CATCHUP_STEPS) {
                const dueAt = startedAt + (sourceIndex * 1000) / VIDEO_FPS;
                if (dueAt > now + 1) break;
                if (!sourceFrames.length) break;
                const raw = sourceFrames.shift();
                const index = sourceIndex++;
                const lateMs = now - dueAt;
                const backlog = currentBacklog();
                if (lateMs > frameMs * 1.5) {
                    sourceSkippedLate++;
                } else if (backlog > MAX_SEND_BACKLOG_BYTES) {
                    sourceSkippedBacklog++;
                } else if (
                    !encoderProc?.stdin?.writable ||
                    encoderDrainBlocked ||
                    inFlightEncode >= MAX_ENCODE_QUEUE ||
                    (!videoStarted && encodedFrames.length >= 1)
                ) {
                    sourceSkippedEncoder++;
                } else {
                    submitFrame(raw, index);
                }
                resumeDecoderIfNeeded();
            }
            if (decoderClosed && sourceFrames.length === 0) finalizeSource();
            pumpEncoded();
            maybeFinishVideo();
        }

        function onDecoderData(chunk) {
            if (settled) return;
            const list = rawSplitter.push(chunk);
            if (!list.length) return;
            sourceFramesRead += list.length;
            for (const frame of list) sourceFrames.push(frame);
            if (sourceFrames.length >= SOURCE_QUEUE_HIGH && !decoderPaused) {
                decoderPaused = true;
                try { videoProc?.stdout?.pause(); } catch {}
            }
            maybeStartPacing();
        }

        function onDecoderClose(code) {
            if (settled) return;
            decoderClosed = true;
            if (code !== 0) {
                fail(new Error(`Gagal mengonversi video: ${videoStderr.trim() || `ffmpeg keluar dengan kode ${code}`}`));
                return;
            }
            if (sourceFrames.length === 0) finalizeSource();
            maybeStartPacing();
        }

        function onEncoderData(chunk) {
            if (settled) return;
            const units = reader.push(chunk);
            for (const unit of units) onEncodedUnit(unit);
        }

        function onEncoderClose(code) {
            if (settled) return;
            encoderClosed = true;
            if (code !== 0) {
                const err = encoderProc?.__stderr || '';
                fail(new Error(`Gagal mengonversi video: ${err.trim() || `ffmpeg keluar dengan kode ${code}`}`));
                return;
            }
            const tail = reader.end();
            for (const unit of tail) onEncodedUnit(unit);
            if (inFlightEncode > 0 || encodeQueue.length > 0) {
                inFlightEncode = 0;
                encodeQueue = [];
            }
            pumpEncoded();
            maybeFinishVideo();
        }

        prepareAudio();

        videoProc = spawn('ffmpeg', [
            '-hide_banner', '-loglevel', 'error', '-nostdin',
            '-i', file,
            '-map', `0:${info.videoIndex}`,
            '-an', '-sn', '-dn',
            '-vf', `fps=${VIDEO_FPS},scale=${outputWidth}:${outputHeight}:flags=bicubic`,
            '-pix_fmt', 'yuv420p',
            '-f', 'rawvideo',
            'pipe:1'
        ], { stdio: ['ignore', 'pipe', 'pipe'] });
        rawSplitter = new RawFrameSplitter(frameBytes);
        videoProc.stdout.on('data', onDecoderData);
        videoProc.stderr.on('data', (chunk) => {
            videoStderr += chunk.toString();
            if (videoStderr.length > MAX_STDERR_CHARS) videoStderr = videoStderr.slice(-MAX_STDERR_CHARS);
        });
        videoProc.on('error', (error) => {
            fail(new Error(`ffmpeg video gagal dijalankan: ${error.message}`));
        });
        videoProc.on('close', onDecoderClose);

        encoderProc = spawn('ffmpeg', [
            '-hide_banner', '-loglevel', 'error', '-nostdin',
            '-f', 'rawvideo',
            '-pix_fmt', 'yuv420p',
            '-s', `${outputWidth}x${outputHeight}`,
            '-r', String(VIDEO_FPS),
            '-i', 'pipe:0',
            '-an', '-sn', '-dn',
            '-c:v', 'libx264',
            '-preset', 'veryfast',
            '-tune', 'zerolatency',
            '-profile:v', 'baseline',
            '-level', '3.1',
            '-pix_fmt', 'yuv420p',
            '-b:v', VIDEO_BITRATE,
            '-maxrate', VIDEO_MAXRATE,
            '-bufsize', VIDEO_BUFSIZE,
            '-g', String(VIDEO_FPS * VIDEO_KEYFRAME_SECS),
            '-keyint_min', String(VIDEO_FPS * VIDEO_KEYFRAME_SECS),
            '-sc_threshold', '0',
            '-threads', '2',
            '-x264-params', 'aud=1:repeat-headers=1',
            '-f', 'h264',
            'pipe:1'
        ], { stdio: ['pipe', 'pipe', 'pipe'] });
        let encoderStderr = '';
        encoderProc.stderr.on('data', (chunk) => {
            encoderStderr += chunk.toString();
            if (encoderStderr.length > MAX_STDERR_CHARS) encoderStderr = encoderStderr.slice(-MAX_STDERR_CHARS);
            encoderProc.__stderr = encoderStderr;
        });
        encoderProc.stdout.on('data', onEncoderData);
        encoderProc.stdin.on('drain', () => { encoderDrainBlocked = false; });
        encoderProc.stdin.on('error', (error) => {
            if (settled) return;
            if (error?.code === 'EPIPE' && sourceDone) return;
            fail(new Error(`Encoder video gagal: ${error.message}`));
        });
        encoderProc.on('error', (error) => {
            fail(new Error(`encoder video gagal dijalankan: ${error.message}`));
        });
        encoderProc.on('close', onEncoderClose);

        gateTimer = setTimeout(() => {
            if (settled || pacing) return;
            if (sourceFrames.length) startPacing();
            else fail(new Error('Video tidak menghasilkan frame.'));
        }, 5000);

        pollTimer = setInterval(() => {
            if (settled) return;
            const call = voip.getCall?.(callId);
            if (!call || call.isEnded) {
                fail(new Error('Panggilan berakhir saat video diputar'));
            }
        }, 500);
    });
}

module.exports = {
    VIDEO_FPS,
    AUDIO_RATE,
    AccessUnitSplitter,
    RawFrameSplitter,
    PcmQueue,
    probeMedia,
    targetSizeFor,
    isH264KeyFrame,
    playVideoFile,
    targetHeightFor
};
