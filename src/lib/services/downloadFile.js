const { createWriteStream } = require('node:fs');
const { rm } = require('node:fs/promises');
const { Transform, Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

module.exports = async function downloadFile(url, destination, maxBytes, headers) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error('Unduhan terlalu lambat')), 60000);
    let filesize = 0;
    const tooLarge = () => new Error(`Video melebihi batas ${Math.floor(maxBytes / 1048576)} MiB`);
    try {
        const res = await fetch(url, { headers, signal: controller.signal });
        if (!res.ok) throw Object.assign(new Error(`Gagal mengunduh video (HTTP ${res.status})`), { status: res.status });
        if (Number(res.headers.get('content-length')) > maxBytes) throw tooLarge();
        const meter = new Transform({ transform(chunk, enc, done) {
            timer.refresh();
            filesize += chunk.length;
            if (filesize > maxBytes) return done(tooLarge());
            done(null, chunk);
        } });
        await pipeline(Readable.fromWeb(res.body), meter, createWriteStream(destination), { signal: controller.signal });
        if (!filesize) throw new Error('Berkas kosong');
        return { filesize, contentType: res.headers.get('content-type') || '' };
    } catch (err) {
        const reason = controller.signal.reason || err;
        controller.abort();
        await rm(destination, { force: true });
        throw reason;
    } finally {
        clearTimeout(timer);
    }
};
