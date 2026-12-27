/**
 * SOUND STICKER (audio sticker) — stiker WhatsApp yang membawa klip audio.
 *
 * Bentuk wire (proto Message zapo/wa-proto):
 *   Message.audioStickerMessage (FutureProofMessage, field 134)
 *     └─ message: StickerMessage
 *          ├─ ...field stiker biasa (url, mediaKey, mimetype, dst)
 *          └─ audioMessage (AudioMessage, field 26)
 *
 * Modul ini hanya menyiapkan isi pesan (normalisasi input + upload media).
 * Pengiriman stanza tetap dilakukan lapisan transport (zapoCompat) supaya
 * tidak ada ketergantungan melingkar.
 */
'use strict';

const STICKER_MIMETYPE = 'image/webp';
const AUDIO_MIMETYPE = 'audio/ogg; codecs=opus';

/** Konversi nilai media (string path/URL, Buffer, { url }, { buffer }) → sumber upload. */
function mediaSource(value) {
    if (value == null) return null;
    if (typeof value === 'string' || Buffer.isBuffer(value) || value instanceof Uint8Array) return value;
    if (typeof value === 'object') {
        if (value.buffer != null) return value.buffer;
        if (value.data != null) return value.data;
        if (value.url != null) return value.url;
        if (value.path != null) return value.path;
    }
    return null;
}

const isUrl = (value) => typeof value === 'string' && /^https?:\/\//i.test(value);

/** Unduh URL remote menjadi Buffer; selain itu diteruskan apa adanya. */
async function resolveSource(value) {
    const src = mediaSource(value);
    if (!isUrl(src)) return src;
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Gagal mengunduh ${src}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
}

function isAudioSticker(content) {
    return Boolean(content && typeof content === 'object' && (content.audioSticker || content.type === 'audio-sticker'));
}

/**
 * Samakan semua bentuk input menjadi satu objek:
 *   { type:'audio-sticker', sticker, audio, stickerMimetype, audioMimetype,
 *     seconds, ptt, waveform, width, height, isAnimated, pngThumbnail }
 * Menerima { sticker, audio }, { media, audio }, atau { audioSticker: { sticker, audio } }.
 */
function normalizeAudioSticker(content = {}) {
    if (!isAudioSticker(content)) return null;
    const nested = content.audioSticker && typeof content.audioSticker === 'object' ? content.audioSticker : {};
    const stickerSrc = content.sticker ?? content.media ?? nested.sticker
        ?? (typeof content.audioSticker !== 'object' ? content.audioSticker : undefined);
    const audioSrc = content.audio ?? nested.audio;

    return {
        type: 'audio-sticker',
        sticker: stickerSrc,
        audio: audioSrc,
        stickerMimetype: content.mimetype || stickerSrc?.mimetype || STICKER_MIMETYPE,
        audioMimetype: content.audioMimetype || audioSrc?.mimetype || AUDIO_MIMETYPE,
        seconds: Number(content.seconds ?? audioSrc?.seconds) || 0,
        ptt: content.ptt ?? false,
        waveform: content.waveform || audioSrc?.waveform,
        width: Number(content.width || stickerSrc?.width) || 0,
        height: Number(content.height || stickerSrc?.height) || 0,
        isAnimated: content.isAnimated ?? stickerSrc?.isAnimated ?? false,
        pngThumbnail: content.pngThumbnail || stickerSrc?.pngThumbnail,
    };
}

const clean = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ''));

/**
 * Upload stiker + audio lalu susun proto pesan audio sticker siap kirim.
 * @returns {Promise<object>} { audioStickerMessage: { message: { stickerMessage } } }
 */
async function uploadAudioSticker(client, content) {
    const norm = normalizeAudioSticker(content);
    if (!norm) throw new Error('Konten bukan audio sticker');
    if (!client?.message?.upload) throw new Error('Engine tidak mendukung upload audio sticker');

    const [sticker, audio] = await Promise.all([resolveSource(norm.sticker), resolveSource(norm.audio)]);
    if (!sticker || !audio) throw new Error('Audio sticker butuh stiker dan audio');

    const [st, au] = await Promise.all([
        client.message.upload(sticker, { type: 'sticker', mimetype: norm.stickerMimetype, sidecar: false }),
        // sidecar audio hanya untuk streaming; sound sticker memakai file utuh.
        client.message.upload(audio, { type: 'audio', mimetype: norm.audioMimetype, sidecar: false }),
    ]);
    const nowSec = Math.floor(Date.now() / 1000);

    const stickerMessage = clean({
        url: st.url,
        directPath: st.directPath,
        mediaKey: st.mediaKey,
        fileSha256: st.fileSha256,
        fileEncSha256: st.fileEncSha256,
        fileLength: st.fileLength,
        mediaKeyTimestamp: st.mediaKeyTimestamp ?? nowSec,
        mimetype: norm.stickerMimetype,
        width: norm.width || undefined,
        height: norm.height || undefined,
        pngThumbnail: norm.pngThumbnail,
        isAnimated: norm.isAnimated,
        firstFrameLength: st.firstFrameLength,
        firstFrameSidecar: st.firstFrameSidecar,
        stickerSentTs: Date.now(),
        audioMessage: clean({
            url: au.url,
            directPath: au.directPath,
            mediaKey: au.mediaKey,
            fileSha256: au.fileSha256,
            fileEncSha256: au.fileEncSha256,
            fileLength: au.fileLength,
            mediaKeyTimestamp: au.mediaKeyTimestamp ?? nowSec,
            mimetype: norm.audioMimetype,
            seconds: norm.seconds,
            ptt: norm.ptt,
            waveform: norm.waveform,
        }),
    });

    return { audioStickerMessage: { message: { stickerMessage } } };
}

module.exports = {
    STICKER_MIMETYPE,
    AUDIO_MIMETYPE,
    isAudioSticker,
    normalizeAudioSticker,
    uploadAudioSticker,
};
