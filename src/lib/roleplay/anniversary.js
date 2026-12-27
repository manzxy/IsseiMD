const { dateKey } = require('../core/utils');

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

function partsOf(timestamp) {
    const key = dateKey(new Date(Number(timestamp) || Date.now()));
    const [year, month, day] = key.split('-').map(Number);
    return { year, month, day, key };
}

function dayNumber(parts) {
    return Math.floor(Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS);
}

function daysTogether(partner, now = Date.now()) {
    const since = Number(partner?.since);
    if (!Number.isFinite(since) || since <= 0 || since > now) return 0;
    return Math.max(0, dayNumber(partsOf(now)) - dayNumber(partsOf(since)));
}

function anniversaryInfo(partner, now = Date.now()) {
    const since = Number(partner?.since);
    if (!Number.isFinite(since) || since <= 0 || since > now) return null;
    const start = partsOf(since);
    const today = partsOf(now);
    const sameDay = today.month === start.month && today.day === start.day;
    const isToday = sameDay && today.year > start.year;
    let nextYear = today.year;
    if (today.month * 100 + today.day > start.month * 100 + start.day) nextYear++;
    if (isToday) nextYear = today.year + 1;
    const nextTs = Date.UTC(nextYear, start.month - 1, start.day);
    const todayTs = Date.UTC(today.year, today.month - 1, today.day);
    return {
        sinceYear: start.year,
        currentYear: today.year,
        years: Math.max(0, today.year - start.year),
        isToday,
        nextYear,
        nextKey: `${nextYear}-${String(start.month).padStart(2, '0')}-${String(start.day).padStart(2, '0')}`,
        daysLeft: Math.max(0, Math.round((nextTs - todayTs) / DAY_MS)),
        dateLabel: `${start.day} ${MONTHS[start.month - 1] || '-'}`,
        daysTogether: daysTogether(partner, now)
    };
}

function touchDaily(partner, now = Date.now()) {
    const today = dateKey(new Date(now));
    const yesterday = dateKey(new Date(now - DAY_MS));
    if (partner.lastDailyDate === today) {
        return { already: true, streak: Math.max(1, Number(partner.dailyStreak) || 1) };
    }
    const streak = partner.lastDailyDate === yesterday ? (Number(partner.dailyStreak) || 0) + 1 : 1;
    partner.lastDailyDate = today;
    partner.lastDailyAt = now;
    partner.dailyStreak = streak;
    return { already: false, streak };
}

function claimAnniversary(partner, now = Date.now()) {
    const info = anniversaryInfo(partner, now);
    if (!info?.isToday) return { claimed: false, reason: 'not_today', info };
    if (Number(partner.lastAnniversaryYear) === info.currentYear) {
        return { claimed: false, reason: 'already', info };
    }
    partner.lastAnniversaryYear = info.currentYear;
    return { claimed: true, info };
}

function reminderDue(partner, now = Date.now()) {
    const info = anniversaryInfo(partner, now);
    return Boolean(info?.isToday && Number(partner.lastAnniversaryReminderYear) !== info.currentYear);
}

module.exports = {
    DAY_MS,
    partsOf,
    daysTogether,
    anniversaryInfo,
    touchDaily,
    claimAnniversary,
    reminderDue
};
