/**
 * Penerbit lisensi IsseiMD Free (khusus Root Owner, bot utama).
 *
 *   .createkey <nama> <durasi> [tier] [kind]   terbitkan key
 *   .sendfree <nomor|me> <nama> <durasi> [tier] [kind]
 *                                            terbitkan key + kirim script free & key
 *   .listkey [halaman]                        lihat daftar key
 *   .delkey <id | nama>                       cabut key
 *   .licenseinfo <key>                        cek detail/validitas key
 *
 * kind: shared (rame-rame, default) atau individual (1 bot)
 *
 * Durasi: angka hari (30), 0/lifetime, atau angka + satuan:
 *   12h (jam), 90m (menit), 1w (minggu), 1mo (bulan), 1y (tahun).
 *
 * Contoh:
 *   .createkey "Toko A" 30                    → shared
 *   .createkey "Toko B" 12h free individual   → 1 bot
 *   .createkey "Toko C" 0 free rame-rame      → banyak bot
 *   .sendfree 628123456789 "Toko A" 30        → kirim script + key ke user
 *   .sendfree me "Tes" 0                     → kirim ke chat sendiri
 *   .listkey
 *   .delkey 4f3a2b1c9d8e
 *
 * Key TIDAK diikat fingerprint oleh penerbit — cukup dikirim ke user,
 * ditempel di console. Individual di-lock otomatis di mesin pertama.
 */
const lic = require('../../lib/core/license');
const db = require('../../lib/data/database');

const fmt = (e) => (e ? new Date(e).toLocaleString('id-ID') : 'selamanya');

function store() {
    if (!Array.isArray(db.data.licenseKeys)) db.data.licenseKeys = [];
    return db.data.licenseKeys;
}

/** Tulis daftar ID yang dicabut ke file lokal server penerbit (bukan ke mesin client). */
function syncRevoked() {
    try {
        const revoked = store().filter((k) => k.revoked).map((k) => k.id);
        const fs = require('fs');
        const path = require('path');
        const target = path.join(__dirname, '..', '..', '..', '.license-revoked.json');
        fs.writeFileSync(target, JSON.stringify(revoked, null, 2) + '\n');
        return true;
    } catch { return false; }
}

/** Paket ZIP edisi free: source bot lengkap (tanpa rahasia/runtime), launcher, public key, dan instruksi + key. */
function buildFreePackage(key, payload, durationLabel) {
    const fs = require('fs');
    const path = require('path');
    const AdmZip = require('adm-zip');
    const root = path.join(__dirname, '..', '..', '..');
    const zip = new AdmZip();

    // Jangan pernah ikutkan: kredensial, sesi, database, dependensi, log, private key penerbit.
    const SKIP_DIRS = new Set(['node_modules', '.git', '.pm2', 'session_zapo', 'sessions_jadibot', 'database', 'logs', 'backups', 'backup', 'tmp', '.cache']);
    const SKIP_FILES = new Set(['.env', '.license-private.pem', '.license-public.pem', '.license-key', '.license-lock', 'verification-log.txt', '.DS_Store']);
    // Fitur khusus bot utama / owner tidak ikut edisi free.
    const SKIP_PATHS = ['src/plugins/owner', 'src/plugins/plugin', 'src/plugins/tools/spamedit.js', 'scripts/license.js'];
    const SKIP_EXT = /\.(log|sqlite|sqlite-wal|sqlite-shm|bak|bak\.\d+|gz|pid)$/i;

    const addTree = (dir) => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
                if (!SKIP_DIRS.has(ent.name)) addTree(full);
                continue;
            }
            if (!ent.isFile()) continue;
            if (SKIP_FILES.has(ent.name) || SKIP_EXT.test(ent.name)) continue;
            const rel = path.relative(root, full).split(path.sep).join('/');
            if (SKIP_PATHS.some((p) => rel === p || rel.startsWith(p + '/'))) continue;
            zip.addFile(rel, fs.readFileSync(full));
        }
    };
    addTree(root);

    zip.addFile('.env.example', Buffer.from([
        '# IsseiMD free edition — salin ke .env lalu isi',
        'OWNER_NUMBER=628xxxxxxxxxx',
        'PAIRING_NUMBER=628xxxxxxxxxx',
        'PORT=3000',
        'WEB_PANEL_URL=http://localhost:3000',
        '# KIPAY_API_KEY=',
        '# GOOGLE_CLIENT_ID=',
        '# GOOGLE_CLIENT_SECRET=',
        '# GITHUB_CLIENT_ID=',
        '# GITHUB_CLIENT_SECRET='
    ].join('\n') + '\n'));

    const guide = [
        'IsseiMD FREE EDITION',
        '=====================',
        '',
        'Isi paket: source bot edisi free (tanpa .env, sesi WhatsApp, database,',
        'node_modules, log, private key penerbit, serta fitur khusus owner/pengelola',
        'plugin di bot utama). Public key lisensi sudah tertanam di freeGate.js.',
        '',
        '1. Ekstrak ZIP ini ke folder baru.',
        '2. npm install',
        '3. Salin .env.example ke .env, lalu isi OWNER_NUMBER / PAIRING_NUMBER.',
        `4. Simpan license key:  node free.js --save ${key}`,
        '5. Jalankan bot:        node free.js     (atau: npm run free)',
        '6. Cek lisensi:         node free.js --check',
        '',
        'Butuh Node.js >= 18. Login WhatsApp: ikuti prompt pairing/QR.',
        '',
        'DETAIL LISENSI',
        `ID        : ${payload.j}`,
        `Customer  : ${payload.c}`,
        `Tier      : ${payload.t}`,
        `Jenis     : ${payload.k === 'individual' ? 'Individual (1 bot)' : 'Shared (banyak bot)'}`,
        `Durasi    : ${durationLabel}`,
        `Berlaku   : ${payload.e ? new Date(payload.e).toLocaleString('id-ID') : 'selamanya (lifetime)'}`,
        '',
        'Jangan bagikan key ini. File .license-key dan .env jangan di-commit.'
    ].join('\n');
    zip.addFile('CARA-PAKAI.txt', Buffer.from(guide));

    return { buffer: zip.toBuffer(), fileName: `IsseiMD-Free-${payload.j}.zip` };
}

module.exports = {
    name: 'Penerbit Lisensi Free',
    command: ['createkey', 'sendfree', 'listkey', 'delkey', 'licenseinfo'],
    category: 'owner',
    rootOwner: true,
    limit: 0,
    description: 'Terbitkan & kelola license key bot free',
    usage: '.createkey <nama> <durasi> [tier] [shared|individual] • .sendfree <nomor|me> <nama> <durasi> [kind] • .listkey • .delkey <id>',

    async execute(sock, m, { command, args, text, prefix, reply, from }) {
        if (sock.isJadibot) return reply('❌ Hanya tersedia di bot utama.');

        if (command === 'licenseinfo') {
            const key = String(text || '').trim();
            if (!key) return reply(`Format: *${prefix}licenseinfo <key>*`);
            const r = lic.verifySignature(key);
            const lines = ['*INFO LISENSI*', '', r.ok ? '✅ Valid' : `❌ Tidak valid [${r.reason}]`, r.message];
            if (r.payload) {
                lines.push('', 'ID       : ' + r.payload.j, 'Customer : ' + r.payload.c,
                    'Tier     : ' + r.payload.t, 'Jenis    : ' + lic.kindLabel(r.payload.k),
                    'Berlaku  : ' + fmt(r.payload.e));
                const rec = store().find((k) => k.id === r.payload.j);
                if (rec) lines.push('Status DB : ' + (rec.revoked ? 'DICABUT' : 'aktif'));
            }
            return reply(lines.join('\n'));
        }

        if (command === 'listkey') {
            const keys = store();
            if (!keys.length) return reply('Belum ada license key yang diterbitkan.');
            const per = 10;
            const page = Math.max(1, Number(args[0]) || 1);
            const start = (page - 1) * per;
            const slice = keys.slice(start, start + per);
            const lines = [`*DAFTAR LICENSE KEY* (hal ${page}/${Math.ceil(keys.length / per)})`, ''];
            slice.forEach((k, i) => {
                lines.push(`${start + i + 1}. \`${k.id}\` — ${k.customer}`);
                lines.push(`   ${k.tier} · ${lic.kindLabel(k.kind)} · ${k.durationLabel || (k.days === 0 ? 'lifetime' : k.days + 'h')} · ${k.revoked ? '🚫 DICABUT' : '✅ aktif'}`);
            });
            lines.push('', `Total: ${keys.length} key. Lihat halaman berikut: *${prefix}listkey ${page + 1}*`);
            return reply(lines.join('\n'));
        }

        if (command === 'delkey') {
            const q = String(args[0] || '').trim();
            if (!q) return reply(`Format: *${prefix}delkey <id | nama>*\nContoh: *${prefix}delkey 4f3a2b1c9d8e*`);
            const rec = store().find((k) => k.id === q || k.customer.toLowerCase() === q.toLowerCase());
            if (!rec) return reply('❌ Key tidak ditemukan.');
            rec.revoked = true;
            rec.revokedAt = Date.now();
            db.markDirty();
            const synced = syncRevoked();
            return reply(`🚫 Key *${rec.id}* (${rec.customer}) dicabut di database penerbit.\n` +
                (synced ? 'ID masuk daftar pencabutan server.' : '⚠️ Gagal menulis daftar pencabutan server.') +
                '\n\nCatatan: client yang sudah terpasang tidak otomatis berhenti. Perbarui .license-revoked.json di mesin client atau minta key baru.');
        }

        if (command === 'sendfree') {
            const targetRaw = String(args[0] || '').trim();
            const customer = String(args[1] || '').trim();
            const durationRaw = String(args[2] || '').trim();
            const tierOrKind = String(args[3] || 'free').trim();
            const arg5 = String(args[4] || '').trim();

            if (!targetRaw || !customer || !durationRaw) {
                return reply(
                    `Format: *${prefix}sendfree <nomor|me> <nama> <durasi> [tier] [kind]*\n` +
                    `Contoh: *${prefix}sendfree 628123456789 "Toko A" 30*\n` +
                    `Durasi: 30 · 0/lifetime · 12h · 7d · 1w · 1mo · 1y.`
                );
            }

            const toSelf = /^(me|aku|self|saya)$/i.test(targetRaw);
            const target = toSelf ? from : targetRaw.replace(/[^0-9]/g, '');
            if (!target || (!toSelf && target.length < 8)) return reply('❌ Nomor tujuan tidak valid.');
            const jid = toSelf ? from : `${target}@s.whatsapp.net`;

            const kindFrom3 = lic.normalizeKind(tierOrKind);
            const tier = kindFrom3 ? 'free' : tierOrKind;
            const kind = lic.normalizeKind(kindFrom3 ? tierOrKind : (arg5 || 'shared'));
            const dur = lic.parseDuration(durationRaw);
            if (!dur) return reply('❌ Durasi tidak valid. Contoh: 30 · 0 · 12h · 7d · 1w · 1mo · 1y.');
            if (!kind) return reply('❌ Kind tidak valid. Pilih: *shared* atau *individual*.');

            try {
                const { key, payload } = lic.issueKey({ customer, duration: durationRaw, tier, kind });
                store().unshift({
                    id: payload.j,
                    customer: payload.c,
                    tier: payload.t,
                    kind: payload.k,
                    days: dur.days,
                    durationLabel: dur.label,
                    expire: payload.e,
                    key,
                    revoked: false,
                    createdAt: Date.now(),
                    createdBy: 'owner'
                });
                if (store().length > 500) store().length = 500;
                db.markDirty();

                const pkg = buildFreePackage(key, payload, dur.label);
                const quoted = toSelf ? m : undefined;

                await sock.sendMessage(jid, {
                    text: [
                        '🎁 *ISSEIMD FREE EDITION*',
                        '',
                        'License key kamu:',
                        '`' + key + '`',
                        '',
                        `ID: \`${payload.j}\` • ${dur.label}`,
                        'Script menyusul di pesan berikutnya. Simpan key:',
                        `\`node free.js --save ${key}\``
                    ].join('\n')
                }, { quoted });
                await sock.sendMessage(jid, {
                    document: pkg.buffer,
                    fileName: pkg.fileName,
                    mimetype: 'application/zip',
                    caption: `📦 *SCRIPT FREE EDITION*\nID: \`${payload.j}\` • ${dur.label}\nBaca *CARA-PAKAI.txt* di dalam ZIP.`
                }, { quoted });

                return reply(`✅ Script + key terkirim ke ${toSelf ? 'chat ini' : '+' + target}.\nID: \`${payload.j}\` • ${dur.label}`);
            } catch (e) {
                return reply('❌ Gagal mengirim paket free: ' + e.message);
            }
        }

        // createkey
        const customer = String(args[0] || '').trim();
        const durationRaw = String(args[1] || '').trim();
        const tierOrKind = String(args[2] || 'free').trim();
        const arg4 = String(args[3] || '').trim();

        // Deteksi argumen: tier bisa diganti kind langsung, atau kind di argumen ke-4.
        const kindFrom3 = lic.normalizeKind(tierOrKind);
        const tier = kindFrom3 ? 'free' : tierOrKind;
        const kindRaw = kindFrom3 ? tierOrKind : (arg4 || 'shared');
        const kind = lic.normalizeKind(kindRaw);
        if (!customer || !durationRaw) {
            return reply(
                `Format: *${prefix}createkey <nama> <durasi> [tier] [kind]*\n` +
                `Contoh: *${prefix}createkey "Toko A" 30*\n` +
                `Durasi: angka hari (30), 0/lifetime, atau 12h · 90m · 1w · 1mo · 1y.\n` +
                `Kind: *shared* (rame-rame, default) atau *individual* (1 bot).`
            );
        }
        const dur = lic.parseDuration(durationRaw);
        if (!dur) return reply('❌ Durasi tidak valid. Contoh: 30 · 0 · 12h · 7d · 1w · 1mo · 1y.');
        if (!kind) return reply('❌ Kind tidak valid. Pilih: *shared* (rame-rame) atau *individual* (1 bot).');

        try {
            const { key, payload } = lic.issueKey({ customer, duration: durationRaw, tier, kind });
            store().unshift({
                id: payload.j,
                customer: payload.c,
                tier: payload.t,
                kind: payload.k,
                days: dur.days,
                durationLabel: dur.label,
                expire: payload.e,
                key,
                revoked: false,
                createdAt: Date.now(),
                createdBy: 'owner'
            });
            if (store().length > 500) store().length = 500;
            db.markDirty();
            return reply(
                '✅ *LICENSE KEY DITERBITKAN*\n\n' +
                'ID       : `' + payload.j + '`\n' +
                'Customer : ' + payload.c + '\n' +
                'Tier     : ' + payload.t + '\n' +
                'Jenis    : ' + lic.kindLabel(payload.k) + '\n' +
                'Durasi   : ' + dur.label + '\n' +
                'Berlaku  : ' + fmt(payload.e) + '\n\n' +
                '*KEY (kirim ke user):*\n`' + key + '`\n\n' +
                (payload.k === 'individual'
                    ? 'Key individual: terkunci otomatis di mesin pertama yang memakainya.'
                    : 'Key shared: bisa dipakai banyak bot/user.') +
                ' User menempel key ini di console saat menjalankan bot free.'
            );
        } catch (e) {
            return reply('❌ Gagal menerbitkan key: ' + e.message);
        }
    },
    _buildFreePackage: buildFreePackage
};
