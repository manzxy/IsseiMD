/* ═══════════════════════════════════════════════════════════════════════
   AUTENTIKASI
   Login, daftar, OTP, reset password, SSE realtime.
   ───────────────────────────────────────────────────────────────────────
   Bagian dari bundle panel. Server menggabungkan js/*.js berurutan menjadi
   /panel/app.js, jadi browser tetap memuat SATU file (1 request).
   Urutan ditentukan awalan angka pada nama file. Semua modul berbagi satu
   skop global — jangan menambah "use strict" di sini (sudah di 00-core.js).
   ═══════════════════════════════════════════════════════════════════════ */

/* ───────────── auth (login / register) ───────────── */

function setAuthTab(which) {
    $('tab-login').classList.toggle('active', which === 'login');
    $('tab-register').classList.toggle('active', which === 'register');
    $('form-login').classList.toggle('hidden', which !== 'login');
    const regForm = $('form-register');
    regForm.classList.toggle('hidden', which !== 'register');
    const rf = $('form-reset');
    if (rf) rf.classList.toggle('hidden', which !== 'reset');
    clearFieldErrors();
    hideAuthMsg();
    if (which === 'register') loadTurnstile();
}

function hideAuthMsg() {
    $('auth-error').classList.add('hidden');
    $('auth-ok').classList.add('hidden');
}

function showAuthMsg(kind, text) {
    const el = $('auth-' + kind);
    el.textContent = text;
    el.classList.remove('hidden');
}

/** Tombol auth: teks rapi dengan ikon yang sama saat selesai. */
function setAuthButton(btn, label, busy) {
    if (!btn) return;
    btn.disabled = Boolean(busy);
    btn.innerHTML = label + (busy ? '…' : ' <span class="ic">→</span>');
}

function clearFieldErrors(formId = 'form-register') {
    const form = $(formId);
    if (!form) return;
    form.querySelectorAll('.field-error').forEach((el) => {
        el.textContent = '';
        el.classList.remove('show');
    });
    form.querySelectorAll('.inp').forEach((el) => el.classList.remove('invalid'));
}

/** Tandai satu field yang salah + pesan ringkas di bawahnya. */
function setFieldError(inputId, msg) {
    const input = $(inputId);
    const err = $(inputId + '-error');
    if (input) input.classList.add('invalid');
    if (err) { err.textContent = msg; err.classList.add('show'); }
    showAuthMsg('error', msg);
}

/** Petakan pesan server ke field yang relevan supaya error tidak mengambang. */
function registerServerError(msg) {
    const s = String(msg || '').toLowerCase();
    if (s.includes('email')) setFieldError('reg-email', msg);
    else if (s.includes('whatsapp') || s.includes('nomor') || s.includes('perangkat')) setFieldError('reg-wa', msg);
    else if (s.includes('otp') || s.includes('kode')) setFieldError('reg-otp', msg);
    else if (s.includes('password') || s.includes('kata sandi')) setFieldError('reg-pass', msg);
    else if (s.includes('keamanan') || s.includes('captcha') || s.includes('turnstile')) {
        setFieldError('reg-captcha', msg);
    } else showAuthMsg('error', msg);
}

/* ── Cloudflare Turnstile (opsional — widget hanya ada bila site key diisi) ── */
let turnstileWidgetId = null;

function turnstileSiteKey() {
    return String($('reg-turnstile')?.dataset.sitekey || '').trim();
}

function turnstileToken() {
    if (!turnstileSiteKey()) return undefined;
    if (turnstileWidgetId === null || typeof window.turnstile?.getResponse !== 'function') return '';
    return window.turnstile.getResponse(turnstileWidgetId) || '';
}

function renderTurnstile() {
    if (turnstileWidgetId !== null || typeof window.turnstile?.render !== 'function') return;
    const el = $('reg-turnstile');
    if (!el || !el.dataset.sitekey) return;
    $('reg-turnstile-wrap').classList.remove('hidden');
    try {
        turnstileWidgetId = window.turnstile.render(el, {
            sitekey: el.dataset.sitekey,
            theme: 'auto',
            size: 'normal',
            'error-callback': () => setFieldError('reg-captcha', 'Verifikasi keamanan gagal dimuat. Muat ulang halaman.')
        });
    } catch {
        setFieldError('reg-captcha', 'Verifikasi keamanan gagal dimuat. Muat ulang halaman.');
    }
}

function loadTurnstile() {
    if (!turnstileSiteKey() || turnstileWidgetId !== null) return;
    if (typeof window.turnstile?.render === 'function') return renderTurnstile();
    if (window.__mzTurnstileLoading) return;
    window.__mzTurnstileLoading = true;
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.defer = true;
    s.onload = () => { window.__mzTurnstileLoading = false; renderTurnstile(); };
    s.onerror = () => {
        window.__mzTurnstileLoading = false;
        setFieldError('reg-captcha', 'Gagal memuat verifikasi keamanan. Periksa koneksi lalu muat ulang halaman.');
    };
    document.head.appendChild(s);
}

async function doLogin(ev) {
    ev.preventDefault();
    const btn = $('btn-login');
    setAuthButton(btn, 'MASUK', true);
    hideAuthMsg();
    try {
        const r = await api('/api/auth/login', {
            method: 'POST',
            body: {
                email: $('login-email').value.trim(),
                password: $('login-pass').value,
                totp: $('login-2fa').value.trim()
            }
        });
        Store.token = r.token;
        $('login-2fa-wrap').classList.add('hidden');
        $('login-2fa').value = '';
        enterApp(r.token);
    } catch (err) {
        if (String(err.message).includes('2FA') || err.needs2fa) $('login-2fa-wrap').classList.remove('hidden');
        showAuthMsg('error', err.message);
    } finally { setAuthButton(btn, 'MASUK', false); }
}

async function doRegister(ev) {
    ev.preventDefault();
    clearFieldErrors();
    const email = $('reg-email').value.trim();
    const name = $('reg-name').value.trim();
    const waNumber = ($('reg-wa').value || '').replace(/[^0-9]/g, '');
    const otpCode = ($('reg-otp').value || '').replace(/\D/g, '');
    const pass = $('reg-pass').value;
    const pass2 = $('reg-pass2').value;
    const refCode = ($('reg-ref').value || '').trim().toUpperCase();

    hideAuthMsg();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setFieldError('reg-email', 'Isi email dengan format yang benar.');
    if (name.length > 60) return setFieldError('reg-name', 'Nama tampilan maksimal 60 karakter.');
    if (!/^(0|62)[0-9]{8,13}$/.test(waNumber)) return setFieldError('reg-wa', 'Nomor WhatsApp tidak valid. Contoh: 08123456789.');
    if (otpCode.length !== 6) return setFieldError('reg-otp', 'Klik KIRIM OTP lalu masukkan 6 angka dari WhatsApp.');
    if (pass.length < 8 || !/[a-z]/i.test(pass) || !/[0-9]/.test(pass)) {
        return setFieldError('reg-pass', 'Password minimal 8 karakter, mengandung huruf dan angka.');
    }
    if (pass !== pass2) return setFieldError('reg-pass2', 'Konfirmasi password tidak cocok.');
    const cfToken = turnstileToken();
    if (turnstileSiteKey() && !cfToken) {
        return setFieldError('reg-captcha', 'Selesaikan verifikasi keamanan sebelum mendaftar.');
    }

    const btn = $('btn-register');
    setAuthButton(btn, 'MEMBUAT AKUN', true);
    try {
        const r = await api('/api/auth/register', {
            method: 'POST',
            body: {
                email, password: pass,
                displayName: name,
                waNumber, otp: otpCode,
                refCode: refCode || undefined,
                cfToken
            }
        });
        Store.token = r.token;
        enterApp(r.token);
        const ref = r.referral;
        if (ref && ref.status === 'rejected') toast('Akun dibuat. Bonus referral tidak berlaku: ' + ref.reason, 5000);
        else toast('Akun dibuat! Nomor WhatsApp sudah terverifikasi ✅');
    } catch (err) {
        registerServerError(err.message);
    } finally {
        setAuthButton(btn, 'BUAT AKUN', false);
        if (turnstileSiteKey() && typeof window.turnstile?.reset === 'function' && turnstileWidgetId !== null) {
            window.turnstile.reset(turnstileWidgetId);   // token sekali pakai — ambil yang baru
        }
    }
}

/* ── cek kode referral sebelum daftar ── */
async function checkRefCode(code) {
    const clean = String(code || '').trim().toUpperCase();
    const hint = $('reg-ref-hint');
    if (!hint) return;
    if (!clean) {
        hint.textContent = 'Punya kode dari teman? Isi di sini untuk dapat bonus saldo.';
        hint.style.color = '';
        return;
    }
    try {
        const r = await api('/api/referral/check?code=' + encodeURIComponent(clean));
        hint.textContent = `Kode valid — diundang oleh ${r.referrer}. Kamu dapat ${fmtRp(r.bonus)} saldo.`;
        hint.style.color = 'var(--ok)';
    } catch (err) {
        hint.textContent = err.message;
        hint.style.color = 'var(--err)';
    }
}

/* ── OTP saat daftar ── */
let otpCooldownTimer = null;

async function sendRegisterOtp() {
    const btn = $('btn-send-otp');
    const waNumber = ($('reg-wa').value || '').replace(/[^0-9]/g, '');
    if (!/^(0|62)[0-9]{8,13}$/.test(waNumber)) return setFieldError('reg-wa', 'Isi nomor WhatsApp dulu (contoh 08123456789).');
    hideAuthMsg();
    const waErr = $('reg-wa-error');
    if (waErr) { waErr.textContent = ''; waErr.classList.remove('show'); }
    $('reg-wa').classList.remove('invalid');
    btn.disabled = true;
    btn.textContent = 'MENGIRIM…';
    try {
        const r = await api('/api/auth/otp/send', { method: 'POST', body: { waNumber } });
        $('reg-otp-wrap').classList.remove('hidden');
        $('reg-otp').focus();
        const menit = Math.max(1, Math.round((r.ttlSec || 300) / 60));
        $('reg-otp-hint').textContent = `Kode dikirim ke WhatsApp +${r.number}. Berlaku ${menit} menit.`;
        showAuthMsg('ok', `Kode OTP terkirim ke WhatsApp +${r.number} 📲`);
        startOtpCooldown(60);
    } catch (err) {
        showAuthMsg('error', err.message);
        btn.disabled = false; btn.textContent = 'KIRIM OTP';
    }
}

/* Hapus tanda error begitu pengguna memperbaiki inputnya. */
document.addEventListener('input', (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || !input.closest('#form-register')) return;
    input.classList.remove('invalid');
    const err = $(input.id + '-error');
    if (err) { err.textContent = ''; err.classList.remove('show'); }
});

function startOtpCooldown(sec, btn = $('btn-send-otp')) {
    let left = sec;
    clearInterval(otpCooldownTimer);
    btn.disabled = true;
    btn.textContent = `KIRIM ULANG (${left})`;
    otpCooldownTimer = setInterval(() => {
        left--;
        if (left <= 0) {
            clearInterval(otpCooldownTimer);
            btn.disabled = false;
            btn.textContent = 'KIRIM ULANG OTP';
            return;
        }
        btn.textContent = `KIRIM ULANG (${left})`;
    }, 1000);
}

/* ───────────── SSE realtime (status monitor didorong server) ───────────── */

let evtSource = null;
const evtPrevStates = {};

function startEvents() {
    if (evtSource || typeof EventSource === 'undefined') return;
    try {
        evtSource = new EventSource('/api/events');
        evtSource.addEventListener('monitor', (e) => {
            let d = null;
            try { d = JSON.parse(e.data); } catch { return; }
            MON = d;
            // deteksi transisi offline → online untuk notifikasi
            for (const b of d.bots || []) {
                const prev = evtPrevStates[b.number];
                if (prev && !prev.connected && b.connected) notify('Bot terhubung ✅', `+${b.number} siap dipakai.`);
                evtPrevStates[b.number] = { connected: Boolean(b.connected) };
            }
            const active = document.querySelector('.tab.active')?.dataset.page;
            if (active !== 'monitor') return;
            $('mon-online').textContent = d.summary?.online ?? 0;
            $('mon-pairing').textContent = d.summary?.pairing ?? 0;
            $('mon-offline').textContent = d.summary?.offline ?? 0;
            renderBotList(d.bots || []);
        });
        // Live Activity Feed — isi awal timeline saat koneksi dibuka.
        evtSource.addEventListener('activity:init', (e) => {
            let d = null;
            try { d = JSON.parse(e.data); } catch { return; }
            if (typeof activityInit === 'function') activityInit(d.items || []);
        });
        // Event baru: masuk timeline + toast + badge sidebar.
        evtSource.addEventListener('activity', (e) => {
            let d = null;
            try { d = JSON.parse(e.data); } catch { return; }
            if (typeof pushActivity === 'function') pushActivity(d);
        });
        // kalau koneksi putus, EventSource menyambung ulang sendiri (retry: 5000)
    } catch { /* SSE opsional — polling manual tetap ada */ }
}

function stopEvents() {
    if (evtSource) { try { evtSource.close(); } catch {} evtSource = null; }
}

/* ── lupa password: OTP ke nomor terdaftar → password baru ── */

async function sendResetOtp() {
    const btn = $('btn-send-reset-otp');
    const waNumber = ($('reset-wa').value || '').replace(/[^0-9]/g, '');
    if (waNumber.length < 10) return showAuthMsg('error', 'Isi nomor WhatsApp yang tertaut ke akun (contoh 08123456789).');
    hideAuthMsg();
    btn.disabled = true; btn.textContent = 'MENGIRIM…';
    try {
        const r = await api('/api/auth/forgot', { method: 'POST', body: { waNumber } });
        $('reset-otp-wrap').classList.remove('hidden');
        $('reset-otp').focus();
        $('reset-otp-hint').textContent = `Kode dikirim ke WhatsApp +${r.number}. Berlaku ${Math.max(1, Math.round((r.ttlSec || 300) / 60))} menit.`;
        showAuthMsg('ok', `Kode OTP terkirim ke WhatsApp +${r.number} 📲`);
        startOtpCooldown(60, btn);
    } catch (err) {
        showAuthMsg('error', err.message);
        btn.disabled = false; btn.textContent = 'KIRIM OTP';
    }
}

async function doReset(ev) {
    ev.preventDefault();
    const waNumber = ($('reset-wa').value || '').replace(/[^0-9]/g, '');
    const otpCode = ($('reset-otp').value || '').replace(/\D/g, '');
    const pass = $('reset-pass').value;
    if (waNumber.length < 10) return showAuthMsg('error', 'Isi nomor WhatsApp dulu.');
    if (otpCode.length !== 6) return showAuthMsg('error', 'Klik KIRIM OTP lalu masukkan 6 angka dari WhatsApp.');
    if (pass !== $('reset-pass2').value) return showAuthMsg('error', 'Konfirmasi password tidak cocok.');
    const btn = $('btn-reset');
    setAuthButton(btn, 'SIMPAN PASSWORD BARU', true);
    hideAuthMsg();
    try {
        const r = await api('/api/auth/reset', { method: 'POST', body: { waNumber, otp: otpCode, newPassword: pass } });
        Store.token = r.token;
        $('reset-otp-wrap').classList.add('hidden');
        $('reset-otp').value = ''; $('reset-pass').value = ''; $('reset-pass2').value = '';
        enterApp(r.token);
        toast('Password baru tersimpan & kamu sudah masuk ✅');
    } catch (err) {
        showAuthMsg('error', err.message);
    } finally { setAuthButton(btn, 'SIMPAN PASSWORD BARU', false); }
}

