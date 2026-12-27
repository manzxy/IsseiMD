/**
 * KUNCI SESI WHATSAPP
 * ------------------------------------------------------------------
 * Mencegah dua proses memakai file sesi yang sama (penyebab umum
 * "bad session": kredensial saling menimpa / satu proses menendang yang lain).
 *
 * Lock berupa file `<sesi>.sqlite.lock` berisi PID. Lock dianggap basi bila
 * proses pemiliknya sudah mati, lalu diambil alih. Selalu dilepas saat
 * shutdown normal.
 */
const fs = require('node:fs');
const path = require('node:path');

function pidAlive(pid) {
    if (!pid || pid === process.pid) return false;
    try { process.kill(pid, 0); return true; }
    catch (err) { return err.code === 'EPERM'; }
}

/**
 * @param {string} sessionPath path file sesi (…/session_zapo/<id>.sqlite)
 * @returns {{path:string, release:function}}
 */
function acquireLock(sessionPath) {
    const lockPath = `${sessionPath}.lock`;
    fs.mkdirSync(path.dirname(lockPath), { recursive: true });

    const write = () => {
        const fd = fs.openSync(lockPath, 'wx', 0o600);
        try { fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() })); }
        finally { fs.closeSync(fd); }
    };

    try {
        write();
    } catch (err) {
        if (err.code !== 'EEXIST') throw err;
        let info = null;
        try { info = JSON.parse(fs.readFileSync(lockPath, 'utf8')); } catch {}
        const pid = Number(info?.pid) || 0;
        if (pidAlive(pid)) {
            throw new Error(`Sesi WhatsApp sedang dipakai proses lain (PID ${pid}). Hentikan dulu proses itu sebelum menjalankan bot.`);
        }
        try { fs.unlinkSync(lockPath); } catch {}
        write();
    }

    let released = false;
    const release = () => {
        if (released) return;
        released = true;
        try {
            const info = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
            if (Number(info?.pid) === process.pid) fs.unlinkSync(lockPath);
        } catch {}
    };

    return { path: lockPath, release };
}

module.exports = { acquireLock };
