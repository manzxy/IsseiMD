#!/usr/bin/env node
/**
 * CLI penerbit lisensi IsseiMD (produksi / owner only).
 *
 *   node scripts/license.js keypair                       buat keypair Ed25519 (sekali)
 *   node scripts/license.js issue <nama> <durasi> [tier] [kind] [id]
 *   node scripts/license.js verify <key>
 *   node scripts/license.js public                        tampilkan public key (PEM)
 *
 * Durasi: angka hari (30), 0/lifetime, atau angka + satuan:
 *   12h (jam), 90m (menit), 1w (minggu), 1mo (bulan), 1y (tahun).
 *
 * Contoh:
 *   node scripts/license.js keypair
 *   node scripts/license.js issue "Toko A" 30
 *   node scripts/license.js issue "Toko B" 12h free individual
 *   node scripts/license.js issue "Toko C" 0 free shared
 *
 * Catatan: pencabutan key (revoke) dikelola lewat database (command .delkey),
 * bukan lewat CLI, agar statusnya tersinkron dengan daftar key.
 */
const lic = require('../src/lib/core/license');

const [cmd, ...args] = process.argv.slice(2);
const fmt = (e) => (e ? new Date(e).toISOString() : 'SELAYAMNYA (lifetime)');

switch (cmd) {
    case 'keypair': {
        const r = lic.ensureKeyPair();
        console.log(r.created ? '✅ Keypair Ed25519 dibuat.' : '⚠️  Private key sudah ada, tidak ditimpa.');
        console.log('   Private:', lic.PRIV_FILE, '(RAHASIA — jangan dibagikan/di-commit)');
        console.log('   Public :', lic.PUB_FILE, '(salin ke script free)');
        break;
    }
    case 'issue': {
        const [customer, durationRaw, tier, kind, id] = args;
        if (!customer || !durationRaw) {
            console.error('Usage: node scripts/license.js issue <nama> <durasi> [tier] [kind] [id]');
            console.error('   Durasi: angka hari, 0/lifetime, atau 12h / 7d / 1w / 1mo / 1y.');
            console.error('   Kind   : shared (rame-rame, default) atau individual (1 bot).');
            process.exit(1);
        }
        const { key, payload, duration } = lic.issueKey({ customer, duration: durationRaw, tier: tier || 'free', kind: kind || 'shared', id });
        console.log('\n=== LICENSE KEY ===\n' + key);
        console.log('\n=== DETAIL ===');
        console.log('ID          :', payload.j);
        console.log('Customer    :', payload.c);
        console.log('Tier        :', payload.t);
        console.log('Jenis       :', lic.kindLabel(payload.k));
        console.log('Durasi      :', duration.label);
        console.log('Berlaku s/d :', fmt(payload.e));
        break;
    }
    case 'verify': {
        const key = args[0];
        if (!key) { console.error('Usage: node scripts/license.js verify <key>'); process.exit(1); }
        const r = lic.verifySignature(key);
        console.log(r.ok ? '✅ LISENSI VALID' : `❌ TIDAK VALID [${r.reason}]`);
        console.log('   ' + r.message);
        if (r.payload) {
            console.log('   ID       :', r.payload.j);
            console.log('   Customer :', r.payload.c);
            console.log('   Tier     :', r.payload.t);
            console.log('   Expiry   :', fmt(r.payload.e));
        }
        process.exit(r.ok ? 0 : 1);
        break;
    }
    case 'public': {
        const pub = lic.loadPublicKey();
        if (!pub) { console.error('Public key belum ada. Jalankan: node scripts/license.js keypair'); process.exit(1); }
        process.stdout.write(pub);
        break;
    }
    default:
        console.log('IsseiMD — License Issuer\n');
        console.log('Perintah:');
        console.log('  keypair                                  buat keypair Ed25519 (sekali)');
        console.log('  issue <nama> <durasi> [tier] [kind] [id] terbitkan key (0 = lifetime)');
        console.log('  verify <key>                             cek kevalidan key');
        console.log('  public                                   tampilkan public key (PEM)');
        console.log('\nDurasi: 30 · 0/lifetime · 12h · 90m · 1w · 1mo · 1y');
        console.log('Kind   : shared (rame-rame, default) · individual (1 bot)');
        console.log('\nAtau pakai command WA: .createkey / .listkey / .delkey');
        break;
}
