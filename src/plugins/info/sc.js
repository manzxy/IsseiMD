const path = require('path');
const config = require('../../config');
const gs = require('../../lib/services/githubScript');

function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
}

function clipText(text, max = 100) {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    return value.length > max ? `${value.slice(0, max - 1).trim()}…` : value;
}

function fmtTime(value) {
    if (!value) return '-';
    try {
        return new Date(value).toLocaleString('id-ID', {
            timeZone: config.timezone || 'Asia/Jakarta',
            dateStyle: 'medium',
            timeStyle: 'short'
        });
    } catch {
        return String(value);
    }
}

function mimeOf(name) {
    const ext = path.extname(String(name || '')).toLowerCase();
    if (ext === '.js' || ext === '.cjs' || ext === '.mjs') return 'application/javascript';
    if (ext === '.json') return 'application/json';
    if (ext === '.md') return 'text/markdown';
    if (ext === '.txt' || ext === '.log') return 'text/plain';
    if (ext === '.html') return 'text/html';
    if (ext === '.css') return 'text/css';
    if (ext === '.xml') return 'application/xml';
    if (ext === '.yml' || ext === '.yaml') return 'text/yaml';
    return 'application/octet-stream';
}

function usage(prefix = '.') {
    return (
        `📜 *SCRIPT GITHUB*\n` +
        `━━━━━━━━━━━━━━\n` +
        `• \`${prefix}sc\` / \`${prefix}sc info\` — info repo & commit terakhir\n` +
        `• \`${prefix}sc list [folder]\` — daftar file di repo\n` +
        `• \`${prefix}sc find <kata>\` — cari nama file\n` +
        `• \`${prefix}sc <path>\` — ambil file dan kirim sebagai dokumen\n` +
        `• \`${prefix}sc <path> --text\` — kirim isi file sebagai teks (kecil)\n\n` +
        `_Contoh: \`${prefix}sc src/plugins/owner/github.js\`_\n` +
        `_Contoh: \`${prefix}sc find soundcloud\`_`
    );
}

function listText(title, dir, entries, max = 90) {
    const shown = entries.slice(0, max);
    const lines = shown.map((e) => `${e.type === 'dir' ? '📁' : '📄'} \`${e.path}\`${e.type === 'file' ? ` (${formatBytes(e.size)})` : ''}`);
    if (entries.length > shown.length) lines.push(`_…dan ${entries.length - shown.length} lainnya_`);
    return `${title}\n📁 \`${dir || '/'}\`\n\n${lines.join('\n')}`;
}

function overviewText(info, tree, prefix = '.') {
    const top = tree.entries
        .filter((e) => !e.path.includes('/'))
        .sort((a, b) => (a.type === b.type ? a.path.localeCompare(b.path) : a.type === 'dir' ? -1 : 1))
        .slice(0, 24);
    const topLines = top.map((e) => `${e.type === 'dir' ? '📁' : '📄'} \`${e.path}\`${e.type === 'file' ? ` (${formatBytes(e.size)})` : ''}`);
    return (
        `📜 *SOURCE CODE BOT*\n` +
        `━━━━━━━━━━━━━━\n` +
        `📦 *Repo:* ${info.fullName}\n` +
        `🌿 *Branch:* ${info.branch}\n` +
        `👁️ *Akses:* ${info.visibility}\n` +
        `🔢 *Commit:* \`${String(info.head.sha || '').slice(0, 7)}\` ${clipText(info.head.message, 72)}\n` +
        `📄 *Isi:* ${info.fileCount} file • ${info.folderCount} folder\n\n` +
        `📂 *Struktur utama*\n${topLines.join('\n')}\n\n` +
        `*Ambil source code:*\n` +
        `• \`${prefix}sc list [folder]\`\n` +
        `• \`${prefix}sc find <kata>\`\n` +
        `• \`${prefix}sc <path>\`\n` +
        `• \`${prefix}sc <path> --text\``
    );
}

module.exports = {
    name: 'Source Code Bot',
    command: ['sc'],
    category: 'info',
    limit: 0,
    description: 'Tampilkan source code yang dipakai bot ini: info repo, struktur, daftar file, pencarian, dan ambil isi file dari GitHub',
    usage: '.sc [info|list [folder]|find <kata>|<path> [--text]]',

    async execute(sock, m, { args, reply, prefix }) {
        const from = m.key.remoteJid;
        const input = Array.isArray(args) ? args.map((x) => String(x)) : [];
        const first = String(input[0] || '').toLowerCase();
        if (['help', 'bantuan', 'fitur', 'panduan', '-h', '--help'].includes(first)) {
            return await reply(usage(prefix));
        }

        try {
            if (!first || ['source', 'overview', 'tree', 'root'].includes(first)) {
                const info = await gs.getInfo();
                const tree = await gs.getTree();
                return await reply(overviewText(info, tree, prefix));
            }

            if (['info', 'status', 'repo', 'latest', 'commit'].includes(first)) {
                const info = await gs.getInfo();
                return await reply(
                    `📜 *SCRIPT GITHUB*\n` +
                    `━━━━━━━━━━━━━━\n` +
                    `📦 *Repo:* ${info.fullName}\n` +
                    `🌿 *Branch:* ${info.branch}\n` +
                    `👁️ *Akses:* ${info.visibility}\n` +
                    `💻 *Bahasa:* ${info.language || '-'}\n` +
                    `📄 *Isi:* ${info.fileCount} file • ${info.folderCount} folder\n` +
                    `💾 *Ukuran repo:* ${info.sizeKb >= 1024 ? `${(info.sizeKb / 1024).toFixed(1)} MB` : `${info.sizeKb} KB`}\n` +
                    `⭐ *Stars:* ${info.stars} • 🍴 *Forks:* ${info.forks}\n` +
                    `🔢 *Commit:* \`${String(info.head.sha || '').slice(0, 7)}\`\n` +
                    `📝 *Pesan:* ${clipText(info.head.message, 90)}\n` +
                    `👤 *Author:* ${clipText(info.head.author, 40)}\n` +
                    `🕒 *Waktu:* ${fmtTime(info.head.date)}`
                );
            }

            if (['list', 'ls', 'daftar'].includes(first)) {
                const dir = gs.cleanPath(input.slice(1).join(' '));
                const res = await gs.listDir(dir);
                if (res.isFile) {
                    return await reply(`📄 \`${res.dir}\` adalah file, bukan folder.\nAmbil isinya: \`${prefix}sc ${res.dir}\``);
                }
                if (!res.entries.length) {
                    return await reply(`❌ Folder tidak ditemukan atau kosong: \`${dir || '/'}\`\nCoba: \`${prefix}sc list\``);
                }
                return await reply(listText(`📂 *DAFTAR FILE*`, dir, res.entries));
            }

            if (['find', 'search', 'cari'].includes(first)) {
                const query = input.slice(1).join(' ').trim();
                if (!query) return await reply(`❌ Kata kunci belum ada.\nContoh: \`${prefix}sc find soundcloud\``);
                const tree = await gs.getTree();
                const matches = gs.searchPaths(tree.entries, query, 15);
                if (!matches.length) {
                    return await reply(`❌ Tidak ada file yang cocok dengan *${clipText(query, 60)}*.\nCoba: \`${prefix}sc list\``);
                }
                const lines = matches.map((e, i) => `${i + 1}. \`${e.path}\` (${formatBytes(e.size)})`);
                return await reply(
                    `🔎 *HASIL PENCARIAN: ${clipText(query, 60)}*\n` +
                    `━━━━━━━━━━━━━━\n` +
                    `${lines.join('\n')}\n\n` +
                    `_Ambil file: \`${prefix}sc <path>\`_`
                );
            }

            let asText = false;
            const rest = [];
            for (const arg of input) {
                const low = arg.toLowerCase();
                if (low === '--text' || low === '-text' || low === '--raw' || low === '-raw') {
                    asText = true;
                    continue;
                }
                rest.push(arg);
            }
            const targetPath = gs.cleanPath(rest.join(' '));
            if (!targetPath) return await reply(usage(prefix));

            let file;
            try {
                file = await gs.getContents(targetPath);
            } catch (err) {
                if (Number(err?.status) !== 404) throw err;
                const tree = await gs.getTree();
                const suggest = gs.searchPaths(tree.entries, targetPath, 8);
                return await reply(
                    `❌ File tidak ditemukan: \`${targetPath}\`\n` +
                    (suggest.length
                        ? `\n🔎 Mungkin maksud kamu:\n${suggest.map((e, i) => `${i + 1}. \`${e.path}\``).join('\n')}\n\n_Ambil: \`${prefix}sc <path>\`_`
                        : `_Cek daftar file dengan \`${prefix}sc list\`._`)
                );
            }

            if (file.type === 'dir') {
                const entries = file.entries.sort((a, b) => (a.type === b.type ? a.path.localeCompare(b.path) : a.type === 'dir' ? -1 : 1));
                return await reply(listText(`📂 *DAFTAR FILE*`, file.path, entries));
            }

            const headLine = [
                '📜 *SCRIPT GITHUB*',
                '━━━━━━━━━━━━━━',
                `📦 *Repo:* ${file.repo}`,
                `🌿 *Branch:* ${file.branch}`,
                `📄 *File:* \`${file.path}\``,
                `📦 *Ukuran:* ${formatBytes(file.size)}`
            ].join('\n');

            if (asText) {
                if (file.buffer.length > 6000) {
                    return await reply(`❌ File terlalu besar untuk mode teks (${formatBytes(file.size)}).\nGunakan tanpa \`--text\` untuk kirim sebagai dokumen:\n\`${prefix}sc ${file.path}\``);
                }
                return await reply(`${headLine}\n━━━━━━━━━━━━━━\n\n\`\`\`\n${file.text.replace(/\r/g, '')}\n\`\`\``);
            }

            return await sock.sendMessage(from, {
                document: file.buffer,
                mimetype: mimeOf(file.name),
                fileName: file.name || path.basename(file.path) || 'script.txt',
                caption: headLine
            }, { quoted: m });
        } catch (err) {
            return await reply(`❌ Gagal mengambil data GitHub: ${String(err?.message || err).slice(0, 400)}`);
        }
    }
};
