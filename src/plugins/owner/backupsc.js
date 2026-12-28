/**
 * BACKUP SOURCE CODE (khusus Owner) — arsipkan source bot jadi ZIP lalu kirim ke chat pribadi owner.
 *   .backupsc            buat ZIP source (tanpa rahasia/runtime) dan kirim ke DM owner
 *   .backupsc list       lihat arsip backup yang sudah ada
 *   .backupsc del <n>    hapus satu arsip (n = nomor dari list)
 */
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const config = require('../../config');
const { formatBytes, normalizePhone } = require('../../lib/core/utils');

const ROOT = path.join(__dirname, '..', '..', '..');
const BACKUP_DIR = path.join(ROOT, 'backups');

const SKIP_DIRS = new Set(['node_modules', '.git', '.pm2', 'session_zapo', 'sessions_jadibot', 'database', 'logs', 'backups', 'backup', 'tmp', '.cache', '__pycache__']);
const SKIP_FILES = new Set(['.env', '.license-private.pem', '.license-public.pem', '.license-key', '.license-lock', 'verification-log.txt', '.DS_Store']);
const SKIP_EXT = /\.(log|sqlite|sqlite-wal|sqlite-shm|bak|bak\.\d+|gz|pid|tmp)$/i;

function stamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function listArchives() {
    if (!fs.existsSync(BACKUP_DIR)) return [];
    return fs.readdirSync(BACKUP_DIR)
        .filter((n) => /^Backup_Source_.*\.zip$/i.test(n))
        .map((n) => {
            const full = path.join(BACKUP_DIR, n);
            let size = 0;
            try { size = fs.statSync(full).size; } catch {}
            return { name: n, full, size };
        })
        .sort((a, b) => b.name.localeCompare(a.name));
}

function buildArchive() {
    const zip = new AdmZip();
    let files = 0;
    const addTree = (dir) => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
                if (!SKIP_DIRS.has(ent.name)) addTree(full);
                continue;
            }
            if (!ent.isFile()) continue;
            if (SKIP_FILES.has(ent.name) || SKIP_EXT.test(ent.name)) continue;
            const rel = path.relative(ROOT, full).split(path.sep).join('/');
            zip.addFile(rel, fs.readFileSync(full));
            files++;
        }
    };
    addTree(ROOT);
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const name = `Backup_Source_${stamp()}.zip`;
    const out = path.join(BACKUP_DIR, name);
    zip.writeZip(out);
    return { name, out, files, size: fs.statSync(out).size };
}

module.exports = {
    name: 'Backup Source Code',
    command: ['backupsc', 'backupsource'],
    category: 'owner',
    description: 'Backup source code bot jadi ZIP lalu kirim ke chat pribadi owner',
    usage: '.backupsc  |  .backupsc list  |  .backupsc del <n>',
    rootOwner: true,
    async execute(sock, m, { from, args, prefix, reply }) {
        const sub = (args[0] || '').toLowerCase();

        if (/^(list|ls|daftar)$/.test(sub)) {
            const list = listArchives();
            if (!list.length) return await reply(`Belum ada arsip backup source.\nBuat dengan *${prefix}backupsc*`);
            const text = list.map((a, i) => `${i + 1}. \`${a.name}\` (${formatBytes(a.size)})`).join('\n');
            return await reply(`*🗂️ ARSIP BACKUP SOURCE*\n\n${text}\n\n_Hapus: ${prefix}backupsc del <nomor>_`);
        }

        if (/^(del|hapus|rm)$/.test(sub)) {
            const list = listArchives();
            const idx = parseInt(args[1], 10) - 1;
            const target = list[idx];
            if (!target) return await reply(`❌ Nomor tidak valid. Lihat daftar: *${prefix}backupsc list*`);
            try { fs.unlinkSync(target.full); } catch (e) { return await reply(`❌ Gagal menghapus: ${e.message}`); }
            return await reply(`✅ Dihapus: \`${target.name}\``);
        }

        // Default: buat arsip lalu kirim ke chat pribadi owner (bukan ke grup/chat ini).
        const ownerNumber = (config.ownerNumber || []).map(normalizePhone).find((n) => n.length >= 8);
        const ownerJid = ownerNumber ? `${ownerNumber}@s.whatsapp.net` : '';
        if (!ownerJid) return await reply('❌ Nomor owner belum diatur di config.ownerNumber.');

        let info;
        try {
            info = buildArchive();
        } catch (e) {
            return await reply(`❌ Gagal membuat backup: ${e.message}`);
        }
        try {
            await sock.sendMessage(ownerJid, {
                document: fs.readFileSync(info.out),
                mimetype: 'application/zip',
                fileName: info.name,
                caption: `📦 *BACKUP SOURCE CODE*\n\n• File: \`${info.name}\`\n• Isi: ${info.files.toLocaleString('id-ID')} file\n• Ukuran: ${formatBytes(info.size)}\n\n_Tanpa rahasia/runtime (env, sesi, database, node_modules)._`
            });
        } catch (e) {
            return await reply(`⚠️ Arsip dibuat di server tapi gagal dikirim ke chat pribadi owner: ${e.message}\n\`backups/${info.name}\``);
        }
        if (normalizePhone(from) !== ownerNumber || String(from).endsWith('@g.us')) {
            return await reply(`✅ Backup source berhasil dikirim ke chat pribadi owner.\n\n• File: \`${info.name}\`\n• Isi: ${info.files.toLocaleString('id-ID')} file\n• Ukuran: ${formatBytes(info.size)}`);
        }
    }
};
