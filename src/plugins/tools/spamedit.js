/**
 * SPAM EDIT (tes) — kirim satu pesan lalu edit berkali-kali dengan cepat.
 * Dipakai untuk menguji penanganan edit pesan (protocolMessage MESSAGE_EDIT)
 * dan ketahanan koneksi saat banyak edit beruntun.
 *
 * Pemakaian: .spamedit [jumlah=5] [jeda_ms=800] [mode]
 *   .spamedit            → 5 edit, jeda 800 ms
 *   .spamedit 500 1      → 500 edit, jeda 1 ms (tiap edit tetap tunggu server)
 *   .spamedit 500 1 burst → kirim tiap ~1 ms TANPA menunggu balasan (stress test)
 *   .spamedit 20 500     → 20 edit, jeda 500 ms
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = {
    name: 'Spam Edit Test',
    command: ['spamedit', 'testedit'],
    category: 'tools',
    owner: true,
    limit: 0,
    description: 'Kirim satu pesan lalu edit berkali-kali untuk menguji penanganan edit pesan',
    usage: '.spamedit [jumlah=5] [jeda_ms=800] [burst]',

    async execute(sock, m, { args, client: c, reply }) {
        const total = Math.min(1000, Math.max(1, parseInt(args[0], 10) || 5));
        const gapRaw = args[1] !== undefined ? parseInt(args[1], 10) : 800;
        const gap = Math.min(5000, Math.max(1, Number.isFinite(gapRaw) ? gapRaw : 800));
        const burst = /^(burst|nowait|async|tanpa-?tunggu)$/i.test(args[2] || '');

        const sent = await c.text(`🧪 *Tes spam edit* 0/${total}${burst ? ' (burst)' : ''}\n_menyiapkan..._`);
        const key = sent?.key;
        if (!key) return await reply('❌ Gagal mengirim pesan awal.');

        let ok = 0;
        let fail = 0;
        let lastErr = '';
        const started = Date.now();

        const editAt = (i) => {
            const filled = Math.round((i / total) * 10);
            const bar = '▰'.repeat(filled) + '▱'.repeat(10 - filled);
            return c.edit([
                `🧪 *Tes spam edit* ${i}/${total}${burst ? ' (burst)' : ''}`,
                bar,
                `⏱️ ${((Date.now() - started) / 1000).toFixed(1)}s`,
                `✔️ ${ok} • ❌ ${fail}`,
            ].join('\n'), key);
        };

        if (burst) {
            // Kirim tiap `gap` ms tanpa menunggu edit sebelumnya selesai.
            const pending = [];
            for (let i = 1; i <= total; i++) {
                await sleep(gap);
                pending.push(editAt(i).then(
                    () => { ok++; },
                    (err) => { fail++; lastErr = err?.message || String(err); },
                ));
            }
            await Promise.all(pending);
        } else {
            for (let i = 1; i <= total; i++) {
                await sleep(gap);
                try { await editAt(i); ok++; }
                catch (err) { fail++; lastErr = err?.message || String(err); }
            }
        }

        const summary = [
            `✅ *Selesai* ${ok}/${total} edit berhasil`,
            fail ? `❌ ${fail} gagal: ${lastErr}` : '',
            `⏱️ Total ${((Date.now() - started) / 1000).toFixed(1)}s`,
        ].filter(Boolean).join('\n');
        try { await c.edit(summary, key); } catch { await reply(summary); }
    },
};
