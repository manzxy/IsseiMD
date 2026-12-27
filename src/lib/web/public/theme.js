/* Tema awal — dipasang SEBELUM render supaya tidak kedip terang→gelap.
 * Mode: 'xos' (default) | 'light' | 'dark' | 'system' | 'neon'
 *   (tersimpan di 'mz_theme_mode').
 * 'system' mengikuti prefers-color-scheme secara langsung (tanpa ditulis ke atribut),
 * supaya satu set CSS [data-theme] dipakai untuk light & dark.
 * 'neon' = preset Cyber Neon, 'xos' = preset XOS (dark obsidian + ungu/toska).
 * Keduanya memakai basis dark + [data-palette="..."] supaya seluruh aturan
 * dark tetap berlaku, lalu tokennya ditimpa palet masing-masing. */
(function () {
    var KEY = 'mz_theme_mode';
    var MIGRATED = 'mz_theme_xos_v1';
    var MODES = ['xos', 'light', 'dark', 'system', 'neon'];
    var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function readMode() {
        var t = null;
        try { t = localStorage.getItem(KEY); } catch (e) {}
        // sekali migrasi ke tema default baru; sesudah itu pilihan pengguna dihormati
        try {
            if (localStorage.getItem(MIGRATED) !== '1') {
                t = 'xos';
                localStorage.setItem(KEY, 'xos');
                localStorage.setItem(MIGRATED, '1');
            }
        } catch (e) {}
        // migrasi dari kunci lama (light/dark) dan kunci yang sudah tidak dikenal
        if (MODES.indexOf(t) === -1) {
            try {
                var old = localStorage.getItem('mz_theme');
                if (old === 'light' || old === 'dark') t = old;
            } catch (e) {}
        }
        return MODES.indexOf(t) !== -1 ? t : 'xos';
    }

    function resolved(mode) {
        if (mode === 'dark' || mode === 'xos' || mode === 'neon') return 'dark';
        if (mode === 'light') return 'light';
        return (mq && mq.matches) ? 'dark' : 'light';
    }

    function apply() {
        var mode = readMode();
        var theme = resolved(mode);
        var palette = (mode === 'xos' || mode === 'neon') ? mode : null;
        document.documentElement.setAttribute('data-theme', theme);
        document.documentElement.setAttribute('data-theme-mode', mode);
        if (palette) document.documentElement.setAttribute('data-palette', palette);
        else document.documentElement.removeAttribute('data-palette');
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            meta.setAttribute('content',
                palette === 'xos' ? '#080b18' :
                palette === 'neon' ? '#070b16' :
                theme === 'dark' ? '#0b1220' : '#FFE500');
        }
    }

    // API kecil untuk tombol switch di app.js
    window.ManzxyTheme = {
        mode: readMode,
        set: function (mode) {
            if (MODES.indexOf(mode) === -1) mode = 'xos';
            try { localStorage.setItem(KEY, mode); } catch (e) {}
            apply();
        },
        apply: apply
    };

    if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (readMode() === 'system') apply(); });
    apply();
})();
