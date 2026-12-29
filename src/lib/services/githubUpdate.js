const db = require('../data/database');
const config = require('../../config');
const { logInfo, logWarn } = require('../core/logger');

const TICK_MS = 5 * 1000;
let sock = null;
let timer = null;
let running = false;
const local = {};

function setSock(next) {
    sock = next;
}

function root() {
    return db.data || local;
}

function conf() {
    const r = root();
    if (!r.githubUpdate || typeof r.githubUpdate !== 'object') {
        const defaults = config.githubNotify || {};
        r.githubUpdate = {
            enabled: Boolean(defaults.enabled || process.env.GITHUB_NOTIFY === '1'),
            repo: String(process.env.GITHUB_REPO || defaults.repo || ''),
            branch: String(process.env.GITHUB_BRANCH || defaults.branch || 'main'),
            intervalSec: Math.max(5, Number(process.env.GITHUB_INTERVAL_SEC || defaults.intervalSec) || 15),
            lastCheck: 0,
            lastUpdate: 0,
            backoffUntil: 0,
            seeded: false,
            empty: false,
            lastSha: '',
            lastUrl: ''
        };
    }
    const c = r.githubUpdate;
    if (typeof c.enabled !== 'boolean') c.enabled = false;
    if (typeof c.repo !== 'string') c.repo = '';
    if (typeof c.branch !== 'string' || !c.branch) c.branch = 'main';
    const defaultSec = Math.max(5, Number(process.env.GITHUB_INTERVAL_SEC || config.githubNotify?.intervalSec) || 15);
    if (!Number.isFinite(c.intervalSec) || c.intervalSec < 5) c.intervalSec = defaultSec;
    if (!Number.isFinite(c.lastCheck)) c.lastCheck = 0;
    if (!Number.isFinite(c.lastUpdate)) c.lastUpdate = 0;
    if (!Number.isFinite(c.backoffUntil)) c.backoffUntil = 0;
    if (typeof c.seeded !== 'boolean') c.seeded = false;
    if (typeof c.empty !== 'boolean') c.empty = false;
    if (typeof c.lastSha !== 'string') c.lastSha = '';
    if (typeof c.lastUrl !== 'string') c.lastUrl = '';
    return c;
}

const markDirty = () => { if (db.data) db.markDirty?.(); };

function channelJid() {
    const saved = db.data?.settings?.channel;
    const ch = saved?.jid ? saved : (config.channel || {});
    const jid = String(ch.jid || '');
    return jid.endsWith('@newsletter') ? jid : '';
}

function parseRepo(input) {
    const raw = String(input || '').trim();
    if (!raw) return null;
    let value = raw
        .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
        .replace(/\.git$/i, '')
        .replace(/[?#].*$/, '')
        .replace(/^\/+|\/+$/g, '');
    const parts = value.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const repo = `${parts[0]}/${parts[1]}`;
    return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ? repo : null;
}

function token() {
    return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
}

async function ghFetch(pathname) {
    const headers = {
        'User-Agent': `${config.botName || 'IsseiMD'}-GitHub-Notify`,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
    };
    const key = token();
    if (key) headers.Authorization = `Bearer ${key}`;
    const res = await fetch(`https://api.github.com${pathname}`, {
        headers,
        signal: AbortSignal.timeout(20000)
    });
    const raw = await res.text();
    let json = null;
    try { json = JSON.parse(raw); } catch {}
    if (!res.ok) {
        const err = new Error(`GitHub HTTP ${res.status}: ${json?.message || raw.slice(0, 180)}`);
        err.status = res.status;
        throw err;
    }
    return json;
}

async function fetchHead(repo, branch) {
    const list = await ghFetch(`/repos/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=1`);
    const commit = Array.isArray(list) ? list[0] : null;
    if (!commit?.sha) throw new Error(`Commit tidak ditemukan di ${repo} (${branch}).`);
    return commit;
}

async function fetchCompare(repo, base, head) {
    return await ghFetch(`/repos/${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`);
}

function formatUpdate({ repo, branch, compare, head, test = false }) {
    const commits = Array.isArray(compare?.commits) && compare.commits.length
        ? compare.commits
        : (head ? [head] : []);
    const total = Math.max(
        commits.length,
        Number(compare?.total_commits ?? compare?.ahead_by ?? commits.length) || commits.length
    );
    const trim = (value, max) => {
        const text = String(value || '').replace(/\s+/g, ' ').trim();
        return text.length > max ? `${text.slice(0, max - 1).trim()}…` : text;
    };
    const shown = commits.slice(0, 6).map((commit, i) => {
        const message = trim(String(commit?.commit?.message || '').split('\n')[0] || '(tanpa pesan)', 92);
        const author = trim(commit?.commit?.author?.name || commit?.author?.login || '-', 30);
        return `*${i + 1}. ${message}*\n     👤 ${author}`;
    });
    if (total > shown.length) shown.push(`_…dan ${total - shown.length} commit lainnya_`);

    const files = Array.isArray(compare?.files) ? compare.files.filter((f) => f?.filename) : [];
    const statusLabel = { added: 'baru', modified: 'ubah', removed: 'hapus', renamed: 'rename', copied: 'copy', changed: 'ubah' };
    const statusIcon = { added: '➕', modified: '✏️', removed: '➖', renamed: '🔁', copied: '📄', changed: '✏️' };
    const fileLines = files.slice(0, 10).map((f) => {
        const st = String(f.status || 'modified');
        const adds = Number(f.additions) || 0;
        const dels = Number(f.deletions) || 0;
        const diff = `+${adds} −${dels}`;
        return `• ${statusIcon[st] || '✏️'} \`${f.filename}\`  _${statusLabel[st] || st}_  \`${diff}\``;
    });
    if (files.length > 10) fileLines.push(`• _…dan ${files.length - 10} file lainnya_`);

    const folderCounts = new Map();
    for (const f of files) {
        const parts = String(f.filename).split('/');
        const folder = parts.length > 2
            ? `${parts.slice(0, -1).join('/')}/`
            : parts.length === 2 ? `${parts[0]}/` : '(root)';
        folderCounts.set(folder, (folderCounts.get(folder) || 0) + 1);
    }
    const folderLines = [...folderCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 6)
        .map(([folder, count]) => `• \`${folder}\`  ×${count}`);
    if (folderCounts.size > 6) folderLines.push(`• _…dan ${folderCounts.size - 6} folder lainnya_`);

    const commitTime = commits.at(-1)?.commit?.author?.date || head?.commit?.author?.date || '';
    let timeText = '';
    if (commitTime) {
        try {
            timeText = new Date(commitTime).toLocaleString('id-ID', {
                timeZone: config.timezone || 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short'
            });
        } catch {}
    }

    const url = compare?.html_url || head?.html_url || `https://github.com/${repo}`;
    const rule = '━━━━━━━━━━━━━━━━━━';
    const stats = `📊 *${total} commit*   •   📄 *${files.length} file*` +
        (folderCounts.size ? `   •   📁 *${folderCounts.size} folder*` : '');
    const blocks = [
        test ? '🧪 *TEST GITHUB UPDATE*' : '🚀 *GITHUB UPDATE*',
        rule,
        `📦 *${repo}*`,
        `🌿 Branch  \`${branch}\``,
        timeText ? `🕒 ${timeText}` : null,
        '',
        stats,
        '',
        `✨ *${total > 1 ? 'Daftar Commit' : 'Commit'}*`,
        shown.join('\n\n'),
        folderLines.length ? `\n📁 *Folder Terdampak*\n${folderLines.join('\n')}` : null,
        fileLines.length ? `\n📄 *File Berubah*\n${fileLines.join('\n')}` : null,
        `\n🔗 *Lihat perubahan*\n${url}`
    ];
    return blocks.filter((v) => v !== null).join('\n');
}

async function sendToChannel(text) {
    const jid = channelJid();
    if (!jid) throw new Error('Channel belum diatur. Gunakan .setch <link saluran>.');
    if (!sock?.user?.id) throw new Error('Bot utama belum terhubung ke WhatsApp.');
    await sock.sendMessage(jid, { text });
    return jid;
}

async function check({ force = false, test = false } = {}) {
    if (running) return { skipped: 'Pengecekan GitHub masih berjalan.' };
    const c = conf();
    if (!c.repo) throw new Error('Repo GitHub belum diatur. Gunakan .github <owner/repo> [branch].');
    if (!channelJid()) throw new Error('Channel belum diatur. Gunakan .setch <link saluran>.');

    running = true;
    try {
        const wasEmpty = Boolean(c.empty);
        let head;
        try {
            head = await fetchHead(c.repo, c.branch);
            c.empty = false;
        } catch (err) {
            if (err.status === 409 || /empty/i.test(String(err.message || ''))) {
                c.empty = true;
                markDirty();
                return { empty: true, sent: 0 };
            }
            throw err;
        }

        if (test) {
            let compare = { commits: [head], total_commits: 1, html_url: head.html_url };
            try {
                const detail = await ghFetch(`/repos/${c.repo}/commits/${encodeURIComponent(head.sha)}`);
                if (detail?.sha) {
                    compare = {
                        commits: [detail],
                        total_commits: 1,
                        files: detail.files || [],
                        html_url: detail.html_url || head.html_url
                    };
                }
            } catch {}
            const caption = formatUpdate({ repo: c.repo, branch: c.branch, compare, head, test: true });
            await sendToChannel(caption);
            c.lastCheck = Date.now();
            markDirty();
            return { test: true, sent: 1, sha: head.sha, url: head.html_url };
        }

        if ((!c.seeded || !c.lastSha) && !wasEmpty) {
            c.seeded = true;
            c.lastSha = head.sha;
            c.lastUrl = head.html_url || '';
            c.lastUpdate = Date.now();
            markDirty();
            return { seeded: true, sha: head.sha, sent: 0 };
        }

        if (c.lastSha === head.sha) {
            c.lastCheck = Date.now();
            markDirty();
            return { unchanged: true, sha: head.sha, sent: 0 };
        }

        let compare = null;
        try { compare = await fetchCompare(c.repo, c.lastSha, head.sha); } catch {}
        const caption = formatUpdate({ repo: c.repo, branch: c.branch, compare, head });
        await sendToChannel(caption);

        c.seeded = true;
        c.lastSha = head.sha;
        c.lastUrl = head.html_url || '';
        c.lastUpdate = Date.now();
        markDirty();
        return {
            sent: 1,
            found: Number(compare?.total_commits ?? compare?.ahead_by ?? 1) || 1,
            sha: head.sha,
            url: head.html_url || ''
        };
    } finally {
        c.lastCheck = Date.now();
        markDirty();
        running = false;
    }
}

async function maybeUpdate() {
    const c = conf();
    if (!c.enabled || !sock?.user) return;
    if (Date.now() < (c.backoffUntil || 0)) return;
    if (Date.now() - c.lastCheck < c.intervalSec * 1000) return;
    try {
        await check();
    } catch (err) {
        const status = Number(err?.status) || 0;
        const waitMs = (status === 403 || status === 429) ? 10 * 60 * 1000 : 2 * 60 * 1000;
        c.backoffUntil = Date.now() + waitMs;
        markDirty();
        logWarn('GITHUB', `Cek gagal, coba lagi dalam ${Math.round(waitMs / 60000)} menit: ${err.message}`);
    }
}

function start() {
    if (timer) return;
    timer = setInterval(() => maybeUpdate().catch((err) => logWarn('GITHUB', err.message)), TICK_MS);
    if (timer.unref) timer.unref();
    logInfo('GITHUB', 'Pemantau update GitHub aktif.');
}

function stop() {
    if (timer) { clearInterval(timer); timer = null; }
}

function status() {
    const c = conf();
    return {
        enabled: c.enabled,
        repo: c.repo,
        branch: c.branch,
        intervalSec: c.intervalSec,
        seeded: c.seeded,
        empty: c.empty,
        lastSha: c.lastSha,
        lastUrl: c.lastUrl,
        lastCheck: c.lastCheck,
        lastUpdate: c.lastUpdate,
        channel: channelJid(),
        tokenConfigured: Boolean(token())
    };
}

function setEnabled(on) {
    const c = conf();
    c.enabled = Boolean(on);
    markDirty();
    return status();
}

function setIntervalSec(n) {
    const value = Math.floor(Number(n));
    if (!Number.isFinite(value) || value < 5 || value > 3600) throw new Error('Interval harus 5–3600 detik.');
    const c = conf();
    c.intervalSec = value;
    markDirty();
    return status();
}

function setRepo(input, branch) {
    const repo = parseRepo(input);
    if (!repo) throw new Error('Format repo tidak valid. Gunakan owner/repo atau https://github.com/owner/repo');
    const c = conf();
    c.repo = repo;
    if (branch) c.branch = String(branch).trim();
    if (!c.branch) c.branch = 'main';
    c.seeded = false;
    c.empty = false;
    c.lastSha = '';
    c.lastUrl = '';
    markDirty();
    return status();
}

function reset() {
    const c = conf();
    c.seeded = false;
    c.empty = false;
    c.lastSha = '';
    c.lastUrl = '';
    c.lastCheck = 0;
    c.lastUpdate = 0;
    markDirty();
    return status();
}

async function sendTest() {
    const result = await check({ force: true, test: true });
    if (result.empty) throw new Error('Repo GitHub masih kosong (belum ada commit).');
    return result;
}

module.exports = {
    setSock, start, stop,
    status, setEnabled, setIntervalSec, setRepo, reset,
    check, maybeUpdate, sendTest,
    parseRepo, formatUpdate, channelJid
};
