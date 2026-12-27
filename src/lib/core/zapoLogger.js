const config = require('../../config');
const { logWarn, logError, logDebug, logInfo } = require('./logger');

const SILENT_INFO = /^(socket |noise |keepalive |received success node|ab props synced|auth client credentials ready|wa client connected|wa client state|incoming |hist_sync|app state|blocked |presence|story|receipt|ack |group |newsletter|sync |handshake|closed session|closing session)/i;
const SILENT_WARN = /auto-decrypt|hist_sync|client_too_old|prekey|session.*recover/i;

/* Error internal zapo yang bukan masalah bagi pengguna: koneksi putus normal,
   socket ditutup saat shutdown, dan rate-limit sementara dari server. */
const SILENT_ERROR = /wa auth client error|wa client error|client_disconnected|connection closed|socket closed|stream errored|rate-overlimit|429/i;

const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50 };

function contextText(context) {
    if (!context || typeof context !== 'object') return '';
    const keys = Object.keys(context);
    if (!keys.length) return '';
    try {
        return ' ' + JSON.stringify(context, (_key, value) => (typeof value === 'bigint' ? value.toString() : value));
    } catch {
        return ' [context tidak bisa diserialisasi]';
    }
}

function emit(level, message, context, bindings, minLevel) {
    const text = String(message ?? '');
    if (!text) return;
    const merged = Object.assign({}, bindings, context);
    const scope = String(merged.scope || '');
    const voipScope = scope.startsWith('@zapo-js/voip');
    const voipDebug = process.env.VOIP_DEBUG === '1' || config.console?.voipDebug === true;
    const full = text + contextText(merged);

    if (level === 'error') {
        // Selalu simpan ke file log, tapi jangan kotori console untuk noise internal.
        if (SILENT_ERROR.test(text)) return logDebug('ZAPO', full);
        return logError('ZAPO', full);
    }
    if (level === 'warn') {
        if (SILENT_WARN.test(text)) return;
        return logWarn('ZAPO', full);
    }
    if (voipDebug && voipScope && (level === 'debug' || level === 'info' || level === 'trace')) {
        return logInfo('VOIP', full);
    }
    if ((config.console?.zapoDebug || config.console?.debug) && LEVELS[level] >= LEVELS[minLevel]) {
        if (level === 'info' && SILENT_INFO.test(text)) return;
        return logDebug('ZAPO', full);
    }
}

/** Logger adapter untuk zapo-js: menyaring log internal yang berisik. */
function createZapoLogger(bindings = {}, minLevel) {
    const level = minLevel || (config.console?.zapoDebug ? 'debug' : 'warn');
    const write = (lvl) => (message, context) => {
        if (LEVELS[lvl] < LEVELS[level] && !(lvl === 'debug' && process.env.VOIP_DEBUG === '1' && String(bindings.scope || '').startsWith('@zapo-js/voip'))) return;
        emit(lvl, message, context, bindings, level);
    };
    return {
        level,
        trace: write('trace'),
        debug: write('debug'),
        info: write('info'),
        warn: write('warn'),
        error: write('error'),
        child: (childBindings, options) => createZapoLogger(Object.assign({}, bindings, childBindings), options?.level || level),
    };
}

module.exports = { createZapoLogger };
