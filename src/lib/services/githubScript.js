/**
 * Script GitHub — mengambil informasi dan file source code dari repository GitHub.
 * Default repo diambil dari env GITHUB_REPO atau remote git origin; branch dari env GITHUB_BRANCH.
 */
const fs = require('fs');
const path = require('path');
const config = require('../../config');

const ROOT = path.join(__dirname, '..', '..', '..');
const API_BASE = 'https://api.github.com';
const CACHE_TTL_MS = 2 * 60 * 1000;
let treeCache = { key: '', at: 0, data: null };

function parseRepoFromGitConfig() {
    try {
        const raw = fs.readFileSync(path.join(ROOT, '.git', 'config'), 'utf8');
        const block = raw.split(/\r?\n/);
        for (const line of block) {
            const m = line.match(/^\s*url\s*=\s*(.+)\s*$/i);
            if (!m) continue;
            const url = m[1].trim();
            const hm = url.match(/github\.com[/:]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i);
            if (hm) return hm[1].replace(/\.git$/i, '');
        }
    } catch { /* abaikan */ }
    return 'manzxy/IsseiMD';
}

function repoName() {
    const fromEnv = String(process.env.GITHUB_REPO || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
    return fromEnv || parseRepoFromGitConfig();
}

function branchName() {
    return String(process.env.GITHUB_BRANCH || '').trim() || 'main';
}

function token() {
    return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
}

function apiHeaders(extra = {}) {
    const headers = {
        'User-Agent': `${config.botName || 'IsseiMD'}-Script-GitHub`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...extra
    };
    const t = token();
    if (t) headers.Authorization = `Bearer ${t}`;
    return headers;
}

async function githubFetch(url, opts = {}) {
    const res = await fetch(url, {
        ...opts,
        headers: apiHeaders(opts.headers || {}),
        signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) {
        const text = await res.text().catch(() => '');
        let msg = text;
        try { msg = JSON.parse(text)?.message || text; } catch {}
        let extra = '';
        if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') {
            const reset = Number(res.headers.get('x-ratelimit-reset') || 0) * 1000;
            if (reset) {
                try {
                    extra = ` (reset ${new Date(reset).toLocaleTimeString('id-ID', { timeZone: config.timezone || 'Asia/Jakarta' })})`;
                } catch {}
            }
        }
        const err = new Error(`GitHub HTTP ${res.status}: ${String(msg || res.statusText).slice(0, 180)}${extra}`);
        err.status = res.status;
        throw err;
    }
    return res;
}

async function api(pathname) {
    const res = await githubFetch(`${API_BASE}${pathname}`);
    return await res.json();
}

function cleanPath(input) {
    return String(input || '')
        .replace(/\\/g, '/')
        .replace(/^\.?\//, '')
        .replace(/^\/+|\/+$/g, '')
        .split('/')
        .filter((part) => part && part !== '.' && part !== '..')
        .join('/');
}

async function getRepoInfo() {
    const repo = repoName();
    const data = await api(`/repos/${repo}`);
    return {
        repo,
        fullName: data.full_name || repo,
        description: data.description || '',
        visibility: data.private ? 'private' : 'public',
        defaultBranch: data.default_branch || branchName(),
        language: data.language || '',
        sizeKb: Number(data.size) || 0,
        stars: Number(data.stargazers_count) || 0,
        forks: Number(data.forks_count) || 0,
        issues: Number(data.open_issues_count) || 0,
        pushedAt: data.pushed_at || '',
        branch: branchName()
    };
}

async function getBranchHead() {
    const repo = repoName();
    const branch = branchName();
    const data = await api(`/repos/${repo}/branches/${encodeURIComponent(branch)}`);
    const commit = data?.commit || {};
    const detail = commit.commit || {};
    return {
        repo,
        branch,
        sha: commit.sha || '',
        message: String(detail.message || '').split('\n')[0].trim(),
        author: detail.author?.name || commit.author?.login || '-',
        date: detail.author?.date || ''
    };
}

async function getTree(force = false) {
    const repo = repoName();
    const branch = branchName();
    const key = `${repo}|${branch}`;
    if (!force && treeCache.data && treeCache.key === key && Date.now() - treeCache.at < CACHE_TTL_MS) {
        return treeCache.data;
    }
    const head = await getBranchHead();
    if (!head.sha) throw new Error('Commit head tidak ditemukan.');
    const data = await api(`/repos/${repo}/git/trees/${head.sha}?recursive=1`);
    const entries = (Array.isArray(data?.tree) ? data.tree : [])
        .filter((e) => e && (e.type === 'blob' || e.type === 'tree'))
        .map((e) => ({ path: e.path, type: e.type === 'tree' ? 'dir' : 'file', size: Number(e.size) || 0 }));
    const result = {
        repo,
        branch,
        head,
        entries,
        truncated: Boolean(data?.truncated),
        fileCount: entries.filter((e) => e.type === 'file').length,
        folderCount: entries.filter((e) => e.type === 'dir').length
    };
    treeCache = { key, at: Date.now(), data: result };
    return result;
}

async function getInfo() {
    const info = await getRepoInfo();
    const tree = await getTree();
    return { ...info, head: tree.head, fileCount: tree.fileCount, folderCount: tree.folderCount, truncated: tree.truncated };
}

function searchPaths(entries, query, limit = 15) {
    const q = String(query || '').toLowerCase().trim();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const scored = [];
    for (const entry of entries || []) {
        if (entry.type !== 'file') continue;
        const full = entry.path.toLowerCase();
        const base = path.basename(full);
        const baseNoExt = base.replace(/\.[^.]+$/, '');
        let score = 0;
        if (full === q) score = 120;
        else if (base === q || baseNoExt === q) score = 100;
        else if (full.endsWith(`/${q}`) || full.endsWith(q)) score = 80;
        else if (full.includes(q)) score = 55;
        else if (tokens.every((tok) => full.includes(tok))) score = 42;
        if (!score) continue;
        if (entry.path.startsWith('src/')) score += 6;
        scored.push({ ...entry, score });
    }
    return scored
        .sort((a, b) => b.score - a.score || a.path.length - b.path.length || a.path.localeCompare(b.path))
        .slice(0, Math.max(1, Math.min(50, Number(limit) || 15)));
}

async function listDir(dir = '') {
    const tree = await getTree();
    const prefix = cleanPath(dir);
    let entries;
    if (!prefix) {
        entries = tree.entries.filter((e) => !e.path.includes('/'));
    } else {
        const exact = tree.entries.find((e) => e.path === prefix && e.type === 'dir');
        const fileExact = tree.entries.find((e) => e.path === prefix && e.type === 'file');
        if (fileExact) return { ...tree, dir: prefix, entries: [fileExact], isFile: true };
        if (exact || tree.entries.some((e) => e.path.startsWith(`${prefix}/`))) {
            entries = tree.entries.filter((e) => e.path.startsWith(`${prefix}/`) && !e.path.slice(prefix.length + 1).includes('/'));
        } else {
            entries = [];
        }
    }
    entries = entries.sort((a, b) => (a.type === b.type ? a.path.localeCompare(b.path) : a.type === 'dir' ? -1 : 1));
    return { ...tree, dir: prefix, entries, isFile: false };
}

async function getContents(inputPath) {
    const repo = repoName();
    const branch = branchName();
    const filePath = cleanPath(inputPath);
    if (!filePath) throw new Error('Path file belum diisi.');
    const encoded = filePath.split('/').map((part) => encodeURIComponent(part)).join('/');
    const data = await api(`/repos/${repo}/contents/${encoded}?ref=${encodeURIComponent(branch)}`);
    if (Array.isArray(data)) {
        return {
            type: 'dir',
            repo,
            branch,
            path: filePath,
            entries: data.map((item) => ({
                path: item.path,
                type: item.type === 'dir' ? 'dir' : 'file',
                size: Number(item.size) || 0
            }))
        };
    }
    const name = data?.name || path.basename(filePath);
    const size = Number(data?.size) || 0;
    if (size > 12 * 1024 * 1024) throw new Error(`File terlalu besar (${(size / 1048576).toFixed(1)} MB, maks 12 MB).`);
    let buffer;
    if (data?.encoding === 'base64' && typeof data.content === 'string' && data.content.length) {
        buffer = Buffer.from(data.content.replace(/\n/g, ''), 'base64');
    } else if (data?.download_url) {
        const res = await githubFetch(data.download_url, { headers: { Accept: 'application/vnd.github.raw' } });
        buffer = Buffer.from(await res.arrayBuffer());
    } else {
        throw new Error('Isi file tidak tersedia dari GitHub.');
    }
    if (!buffer.length) throw new Error('File kosong.');
    return {
        type: 'file',
        repo,
        branch,
        path: data.path || filePath,
        name,
        size: buffer.length,
        sha: data.sha || '',
        buffer,
        text: buffer.toString('utf8')
    };
}

module.exports = {
    ROOT,
    repoName,
    branchName,
    getRepoInfo,
    getBranchHead,
    getTree,
    getInfo,
    listDir,
    searchPaths,
    getContents,
    cleanPath
};
