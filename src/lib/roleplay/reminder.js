const config = require('../../config');
const db = require('../data/database');
const { logInfo, logWarn } = require('../core/logger');
const state = require('./state');
const anniversary = require('./anniversary');

let timer = null;
let initial = null;
let sock = null;
let busy = false;

function setSock(next) {
    sock = next;
}

async function tick() {
    if (busy) return;
    if (config.roleplay?.anniversaryReminder === false) return;
    if (!sock?.user?.id) return;
    busy = true;
    try {
        const now = Date.now();
        for (const user of Object.values(db.data?.users || {})) {
            if (!user?.registered) continue;
            const slot = state.slotForUser(user);
            if (!slot) continue;
            const hits = [];
            for (const partner of state.partnersOf(user, slot)) {
                if (!anniversary.reminderDue(partner, now)) continue;
                const info = anniversary.anniversaryInfo(partner, now);
                if (info?.isToday) hits.push({ partner, info });
            }
            if (!hits.length) continue;
            const jid = /@s\.whatsapp\.net$/.test(String(user.jid || ''))
                ? user.jid
                : `${user.number}@s.whatsapp.net`;
            const lines = hits.map(({ partner, info }) =>
                `💞 *${partner.name}* — anniversary ke-${info.years} (${info.daysTogether} hari bersama)`
            ).join('\n');
            const text =
                `🎉 *PENGINGAT HARI JADI*\n` +
                `━━━━━━━━━━━━━━\n\n` +
                `Hari ini spesial, ${user.regName || 'kamu'}!\n\n` +
                `${lines}\n\n` +
                `Ketik *${config.prefix}anniversary* untuk merayakan dan klaim hadiahnya.`;
            try {
                await sock.sendMessage(jid, { text });
                for (const { partner, info } of hits) partner.lastAnniversaryReminderYear = info.currentYear;
                db.markDirty();
                logInfo('ROLEPLAY', `Pengingat anniversary dikirim ke +${user.number}`);
            } catch (err) {
                logWarn('ROLEPLAY', `Gagal kirim pengingat anniversary +${user.number}: ${err?.message || err}`);
            }
        }
    } finally {
        busy = false;
    }
}

function start() {
    if (timer) return;
    initial = setTimeout(() => tick().catch(() => {}), 60 * 1000);
    if (initial.unref) initial.unref();
    timer = setInterval(() => tick().catch(() => {}), 30 * 60 * 1000);
    if (timer.unref) timer.unref();
}

function stop() {
    if (initial) { clearTimeout(initial); initial = null; }
    if (timer) { clearInterval(timer); timer = null; }
}

module.exports = { setSock, start, stop, tick };
