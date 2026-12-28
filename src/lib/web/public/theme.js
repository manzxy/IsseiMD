(function () {
    var KEY = 'mz_theme_mode';
    var MIGRATED = 'mz_theme_bright_v1';
    var MODES = ['light', 'dark', 'system'];
    var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function readMode() {
        var t = null;
        try { t = localStorage.getItem(KEY); } catch (e) {}
        try {
            if (localStorage.getItem(MIGRATED) !== '1') {
                t = 'light';
                localStorage.setItem(KEY, 'light');
                localStorage.setItem(MIGRATED, '1');
            }
        } catch (e) {}
        if (MODES.indexOf(t) === -1) {
            t = (t === 'dark' || t === 'neon' || t === 'xos') ? 'dark' : 'light';
            try { localStorage.setItem(KEY, t); } catch (e) {}
        }
        return t;
    }

    function resolved(mode) {
        if (mode === 'dark') return 'dark';
        if (mode === 'light') return 'light';
        return (mq && mq.matches) ? 'dark' : 'light';
    }

    function apply() {
        var mode = readMode();
        var theme = resolved(mode);
        document.documentElement.setAttribute('data-theme', theme);
        document.documentElement.setAttribute('data-theme-mode', mode);
        document.documentElement.removeAttribute('data-palette');
        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', theme === 'dark' ? '#1a0a0e' : '#fff5f3');
    }

    window.ManzxyTheme = {
        mode: readMode,
        set: function (mode) {
            if (MODES.indexOf(mode) === -1) mode = 'light';
            try { localStorage.setItem(KEY, mode); } catch (e) {}
            apply();
        },
        apply: apply
    };

    if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (readMode() === 'system') apply(); });
    apply();
})();
