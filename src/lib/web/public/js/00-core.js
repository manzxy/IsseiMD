/* ═══════════════════════════════════════════════════════════════════════
   FONDASI
   Konstanta, state global, helper (toast, escape, modal konfirmasi, i18n).
   ───────────────────────────────────────────────────────────────────────
   Bagian dari bundle panel. Server menggabungkan js/*.js berurutan menjadi
   /panel/app.js, jadi browser tetap memuat SATU file (1 request).
   Urutan ditentukan awalan angka pada nama file. Semua modul berbagi satu
   skop global — jangan menambah "use strict" di sini (sudah di 00-core.js).
   ═══════════════════════════════════════════════════════════════════════ */

/* IsseiMD Web Panel — client logic (v2: email/password + OAuth + profil) */
'use strict';

const $ = (id) => document.getElementById(id);

let _mzToken = null;

const Store = {
    get token() {
        try { return localStorage.getItem('mz_token') ?? _mzToken; } catch { return _mzToken; }
    },
    set token(v) {
        _mzToken = v || null;
        try { v ? localStorage.setItem('mz_token', v) : localStorage.removeItem('mz_token'); } catch {}
    }
};

let ME = null;          // data /api/me
let MON = null;         // snapshot monitor terakhir
let qrTimer = null;
let qrTrxId = null;
let tourTimer = null;

/* ───────────── helpers ───────────── */

const fmtRp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICON = {
    dot: '<circle cx="12" cy="12" r="3"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18"/><path d="M16 15h2"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4"/><circle cx="12" cy="3" r="1"/><path d="M9 13h.01M15 13h.01"/><path d="M9 17h6"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z"/>',
    gift: '<rect x="3" y="9" width="18" height="12" rx="2"/><path d="M12 9v12M3 13h18"/><path d="M12 9S9 3 6.5 5 9 9 12 9Zm0 0s3-6 5.5-4S15 9 12 9Z"/>',
    tool: '<path d="M14.7 6.3a4 4 0 0 0-5.2 5.2L4 17l3 3 5.5-5.5a4 4 0 0 0 5.2-5.2l-3 3-3-3Z"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2Z"/><path d="M9 8h6M9 12h6"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 20h16"/>',
    bell: '<path d="M18 9a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7Z"/><path d="M10 20h4"/>',
    shield: '<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6Z"/><path d="m9 12 2 2 4-4"/>',
    monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9 2 2-2 2 2 2-3 3-2-2-2 2"/>',
    puzzle: '<path d="M4 4h6v2a2 2 0 1 0 4 0V4h6v6h-2a2 2 0 1 0 0 4h2v6h-6v-2a2 2 0 1 0-4 0v2H4v-6h2a2 2 0 1 0 0-4H4Z"/>',
    link: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
    megaphone: '<path d="M4 10v4a2 2 0 0 0 2 2h2l8 5V3L8 8H6a2 2 0 0 0-2 2Z"/><path d="M19 9a4 4 0 0 1 0 6"/>',
    users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2"/><path d="M16 5a3 3 0 0 1 0 6M18 14a6 6 0 0 1 3 5v1"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
    smartphone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    alert: '<path d="M12 3 2 21h20Z"/><path d="M12 9v5M12 17h.01"/>'
};

function ico(name, inline = false) {
    return `<svg class="ic-svg${inline ? ' inline' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ICON.dot}</svg>`;
}

function toast(msg, ms = 2600) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.add('hidden'), ms);
}

/* ───────────── modal konfirmasi (pengganti confirm() native) ───────────── */

let cfResolve = null;

function askConfirm(msg, { title = 'KONFIRMASI', ok = 'YA, LANJUT', danger = false } = {}) {
    return new Promise((resolve) => {
        cfResolve = resolve;
        $('cf-title').textContent = title;
        $('cf-msg').textContent = msg;
        const yes = $('cf-yes');
        yes.textContent = ok;
        yes.className = 'btn btn-block ' + (danger ? 'btn-danger' : 'btn-primary');
        $('modal-confirm').classList.remove('hidden');
        yes.focus();
    });
}

function settleConfirm(val) {
    if (!cfResolve) return;
    const r = cfResolve; cfResolve = null;
    $('modal-confirm').classList.add('hidden');
    r(val);
}

/* ───────────── notifikasi browser (opsional) ───────────── */

const notifPref = () => { try { return localStorage.getItem('mz_notif') === '1'; } catch { return false; } };

/** Beri notifikasi hanya bila diaktifkan user & tab sedang tidak terlihat. */
function notify(title, body) {
    if (!notifPref() || !('Notification' in window) || Notification.permission !== 'granted') return;
    if (!document.hidden) return;
    try { new Notification(title, { body, icon: '/panel/icon.svg' }); } catch {}
}

async function toggleNotifications() {
    const box = $('pf-notif');
    if (!box) return;
    if (box.checked) {
        if (!('Notification' in window)) { box.checked = false; return toast('Browser ini tidak mendukung notifikasi.'); }
        let perm = Notification.permission;
        if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch { perm = 'denied'; } }
        if (perm !== 'granted') {
            box.checked = false;
            try { localStorage.removeItem('mz_notif'); } catch {}
            return toast('Izin notifikasi ditolak browser.');
        }
        try { localStorage.setItem('mz_notif', '1'); } catch {}
        toast('Notifikasi diaktifkan 🔔');
    } else {
        try { localStorage.removeItem('mz_notif'); } catch {}
        toast('Notifikasi dimatikan.');
    }
}

function renderNotifPref() {
    const box = $('pf-notif');
    if (box) box.checked = notifPref();
}

/* ───────────── preferensi: bahasa ───────────── */

/* ───────────── dua bahasa (ID/EN) ───────────── */

const I18N = {
    en: {
        DASHBOARD: 'DASHBOARD', MONITOR: 'MONITOR', JADIBOT: 'SUB-BOTS', '⭐ PREMIUM': '⭐ PREMIUM',
        '🎁 REFERRAL': '🎁 REFERRAL', 'TOPUP SALDO': 'ADD CREDIT', TRANSAKSI: 'TRANSACTIONS',
        '👑 OWNER': '👑 OWNER', '💻 SISTEM': '💻 SYSTEM', '🗄️ DATABASE': '🗄️ DATABASE', '📜 LOG': '📜 LOG', PROFIL: 'PROFILE',
        'AKTIVITAS 24 JAM TERAKHIR': 'LAST 24H ACTIVITY', 'HEATMAP 7 HARI': '7-DAY HEATMAP',
        'COMMAND TERPOPULER': 'TOP COMMANDS', 'JADIBOT TERBARU': 'LATEST SUB-BOTS',
        'Monitor Jadibot': 'Sub-bot Monitor', 'Buat Jadibot': 'Create Sub-bot', 'Riwayat Transaksi': 'Transaction History',
        'Profil': 'Profile', '🏆 LEADERBOARD REFERRAL': '🏆 REFERRAL LEADERBOARD',
        'BELI DENGAN SALDO': 'BUY WITH CREDIT', '⟳ REFRESH': '⟳ REFRESH',
        'Cari nomor…': 'Search number…'
    }
};

let LANG = 'id';

function applyLang(lang) {
    LANG = I18N[lang] ? lang : 'id';
    try { localStorage.setItem('mz_lang', LANG); } catch {}
    const dict = I18N[LANG];
    if (!dict || LANG === 'id') {
        // kembalikan teks asli dari atribut data-i18n-id (disimpan saat pertama kali ganti)
        document.querySelectorAll('[data-i18n]').forEach((el) => { if (el.dataset.i18nId) el.textContent = el.dataset.i18nId; });
    } else {
        document.querySelectorAll('[data-i18n]').forEach((el) => {
            if (!el.dataset.i18nId) el.dataset.i18nId = el.textContent;
            const key = el.dataset.i18nId.trim();
            if (dict[key]) el.textContent = dict[key];
        });
    }
    document.documentElement.setAttribute('lang', LANG);
}

async function setLang(lang) {
    applyLang(lang);
    try { await api('/api/profile/prefs', { method: 'POST', body: { lang } }); } catch { /* offline — tetap simpan lokal */ }
}

/* ───────────── analitik command ───────────── */

async function renderCommandStats() {
    const el = $('cmd-stats');
    if (!el) return;
    try {
        const d = await api('/api/commandstats');
        const max = Math.max(1, ...(d.top || []).map((c) => c.count));
        $('cmd-total').textContent = `${d.total.toLocaleString('id-ID')} command · ${d.unique} jenis`;
        el.innerHTML = (d.top || []).length
            ? d.top.map((c) => `
                <div class="cmd-row"><span class="cmd-name mono">${esc(c.command)}</span>
                <span class="cmd-bar"><i style="width:${Math.round((c.count / max) * 100)}%"></i></span>
                <b class="cmd-count">${c.count}</b></div>`).join('')
            : '<p class="empty">Belum ada command dijalankan.</p>';
    } catch { el.innerHTML = '<p class="empty">Gagal memuat.</p>'; }
}

