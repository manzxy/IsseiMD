const config = require('../config');
const db = require('../lib/data/database');
const rental = require('../lib/billing/rental');
const { participantMatches } = require('./access');
const { logDebug, logWarn } = require('../lib/core/logger');

const DEFAULTS = {
    enabled: true,
    requireChannel: true,
    requireGroup: true,
    channelInvite: '0029VbBS8ys0G0XnmJFRiV2v',
    channelUrl: 'https://whatsapp.com/channel/0029VbBS8ys0G0XnmJFRiV2v',
    groupInvite: 'KWdFVJRekex5eXorrEGGxp',
    groupUrl: 'https://chat.whatsapp.com/KWdFVJRekex5eXorrEGGxp?s=cl&p=a&iam=2',
    exemptRent: true,
    exemptJadibot: true,
    notifyCooldownSec: 30,
    refCacheSec: 3600,
    membersCacheSec: 45,
    followersCacheSec: 120,
    channelFollowerCount: 1000,
    verifyCommands: ['verify', 'cekjoin', 'cekgate', 'cekakses']
};

const settings = (cfg) => ({ ...DEFAULTS, ...(cfg?.accessGate && typeof cfg.accessGate === 'object' ? cfg.accessGate : {}) });
const notifyAt = new Map();
const groupRef = { jid: '', name: '', at: 0 };
const channelRef = { jid: '', name: '', at: 0 };
const groupMembers = new Map();
const channelFollowers = new Map();

function commandOf(body) {
    const raw = String(body || '').trim();
    if (!raw) return '';
    const prefixes = config.multiPrefix ? (config.prefixes || [config.prefix]) : [config.prefix];
    for (const prefix of prefixes) {
        if (!prefix || !raw.startsWith(prefix)) continue;
        return raw.slice(prefix.length).trim().split(/\s+/)[0].toLowerCase();
    }
    return '';
}

function inviteCodeOf(value) {
    const raw = String(value || '').trim();
    const channel = raw.match(/channel\/([A-Za-z0-9_-]+)/i);
    if (channel) return channel[1];
    const group = raw.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/i);
    if (group) return group[1];
    return raw;
}

function forwardedChannelJid(m, unwrapped) {
    for (const source of [unwrapped, m?.message]) {
        if (!source || typeof source !== 'object') continue;
        for (const value of Object.values(source)) {
            const info = value?.contextInfo?.forwardedNewsletterMessageInfo;
            if (info?.newsletterJid) return String(info.newsletterJid);
        }
    }
    return '';
}

function isRenter(number) {
    const target = String(number || '');
    if (!target) return null;
    for (const group of Object.values(db.data?.groups || {})) {
        if (String(group?.rent?.by || '') !== target) continue;
        if (rental.isActive(group)) return group;
    }
    return null;
}

async function resolveGroup(sock, cfg, force = false) {
    if (!force && groupRef.jid && Date.now() - groupRef.at < Number(cfg.refCacheSec) * 1000) return groupRef;
    const info = await sock.groupGetInviteInfo(inviteCodeOf(cfg.groupInvite));
    if (!info?.jid) throw new Error('Grup wajib tidak ditemukan.');
    groupRef.jid = String(info.jid);
    groupRef.name = String(info.subject || 'Grup Resmi');
    groupRef.at = Date.now();
    return groupRef;
}

async function resolveChannel(sock, cfg, force = false) {
    if (!force && channelRef.jid && Date.now() - channelRef.at < Number(cfg.refCacheSec) * 1000) return channelRef;
    const meta = await sock.newsletterMetadata('invite', inviteCodeOf(cfg.channelInvite));
    const jid = String(meta?.id || meta?.jid || '');
    if (!jid) throw new Error('Channel wajib tidak ditemukan.');
    channelRef.jid = jid;
    channelRef.name = String(meta?.name || 'Channel Resmi');
    channelRef.at = Date.now();
    return channelRef;
}

async function groupParticipants(sock, jid, cfg, force = false) {
    const cached = groupMembers.get(jid);
    if (!force && cached && Date.now() - cached.at < Number(cfg.membersCacheSec) * 1000) return cached.participants;
    const meta = await sock.groupMetadata(jid);
    const participants = Array.isArray(meta?.participants) ? meta.participants : [];
    groupMembers.set(jid, { participants, at: Date.now() });
    return participants;
}

async function followerList(sock, jid, cfg, force = false) {
    const cached = channelFollowers.get(jid);
    if (!force && cached && Date.now() - cached.at < Number(cfg.followersCacheSec) * 1000) {
        if (cached.error) throw cached.error;
        return cached.followers;
    }
    const api = sock?.zapo?.newsletter;
    if (typeof api?.fetchFollowers !== 'function') {
        const err = new Error('API daftar follower channel tidak tersedia.');
        channelFollowers.set(jid, { followers: [], at: Date.now(), error: err });
        throw err;
    }
    try {
        const page = await api.fetchFollowers(jid, { count: Number(cfg.channelFollowerCount) || 1000 });
        const followers = Array.isArray(page?.followers) ? page.followers : [];
        channelFollowers.set(jid, { followers, at: Date.now(), error: null });
        return followers;
    } catch (err) {
        channelFollowers.set(jid, { followers: [], at: Date.now(), error: err });
        throw err;
    }
}

async function checkGroup(sock, cfg, ctx, groupInfo, force = false) {
    if (!cfg.requireGroup) return { ok: true, skipped: true, group: groupInfo };
    if (!groupInfo?.jid) return { ok: false, group: null, error: 'Grup wajib belum bisa diperiksa.' };
    if (ctx.isGroup && String(ctx.from) === String(groupInfo.jid)) {
        return { ok: true, group: groupInfo, reason: 'current-group' };
    }
    try {
        const participants = await groupParticipants(sock, groupInfo.jid, cfg, force);
        const ok = participants.some((p) => participantMatches(p, ctx.identity));
        return { ok, group: groupInfo };
    } catch (err) {
        return { ok: false, group: groupInfo, error: err?.message || String(err) };
    }
}

async function checkChannel(sock, cfg, ctx, channelInfo, force = false) {
    if (!cfg.requireChannel) return { ok: true, skipped: true, channel: channelInfo };
    if (!channelInfo?.jid) return { ok: false, channel: null, error: 'Channel wajib belum bisa diperiksa.' };

    const user = ctx.user;
    if (String(user?.gateChannelJid || '') === String(channelInfo.jid)) {
        return { ok: true, channel: channelInfo, reason: 'saved' };
    }

    const forwarded = forwardedChannelJid(ctx.m, ctx.unwrapped);
    if (forwarded && forwarded === String(channelInfo.jid)) {
        if (user) {
            user.gateChannelJid = String(channelInfo.jid);
            user.gateChannelAt = Date.now();
            try { db.markDirty(); } catch {}
        }
        return { ok: true, channel: channelInfo, verifiedNow: true };
    }

    try {
        const followers = await followerList(sock, channelInfo.jid, cfg, force);
        const ok = followers.some((f) => participantMatches(f, ctx.identity));
        return { ok, channel: channelInfo };
    } catch (err) {
        return { ok: false, channel: channelInfo, unverified: true, error: err?.message || String(err) };
    }
}

function gateText(cfg, { groupOk, channelOk, groupInfo, channelInfo }) {
    const channel = cfg.channelUrl || `https://whatsapp.com/channel/${inviteCodeOf(cfg.channelInvite)}`;
    const group = cfg.groupUrl || `https://chat.whatsapp.com/${inviteCodeOf(cfg.groupInvite)}`;
    return (
        `🔐 *AKSES BOT DIKUNCI*\n` +
        `━━━━━━━━━━━━━━\n\n` +
        `Untuk memakai *${config.botName || 'IsseiMD'}*, kamu harus bergabung dulu ke channel dan grup resmi.\n\n` +
        (cfg.requireChannel
            ? `${channelOk ? '✅' : '❌'} *Channel WhatsApp*${channelInfo?.name ? ` — ${channelInfo.name}` : ''}\n${channel}\n\n`
            : '') +
        (cfg.requireGroup
            ? `${groupOk ? '✅' : '❌'} *Grup WhatsApp*${groupInfo?.name ? ` — ${groupInfo.name}` : ''}\n${group}\n\n`
            : '') +
        `*Cara verifikasi:*\n` +
        `1. Tap kedua link di atas dan bergabung.\n` +
        `2. Ketik *${config.prefix}verify* untuk cek ulang.\n` +
        `3. Jika channel belum terdeteksi otomatis, forward 1 pesan dari channel ke bot ini.\n\n` +
        `_Setelah terverifikasi, semua fitur bot bisa digunakan._`
    );
}

function isExempt(sock, cfg, ctx) {
    if (ctx.isRootOwner || ctx.isOwner) return 'owner';
    if (sock?.isJadibot && cfg.exemptJadibot !== false) return 'jadibot';
    if (cfg.exemptRent !== false) {
        if (ctx.isGroup && rental.isActive(ctx.group)) return 'rent-group';
        if (isRenter(ctx.senderNumber)) return 'renter';
    }
    return '';
}

async function check(sock, m, ctx) {
    const cfg = settings(ctx.config);
    if (!cfg.enabled) return null;

    const exempt = isExempt(sock, cfg, ctx);
    if (exempt) return { blocked: false, exempt };

    const command = commandOf(ctx.body);
    const allowed = (cfg.verifyCommands || []).map((c) => String(c).toLowerCase());
    if (command && allowed.includes(command)) return null;

    let groupInfo = null;
    let channelInfo = null;
    try { groupInfo = await resolveGroup(sock, cfg); } catch (err) { logDebug('GATE', `resolveGroup: ${err.message}`); }
    try { channelInfo = await resolveChannel(sock, cfg); } catch (err) { logDebug('GATE', `resolveChannel: ${err.message}`); }

    const full = { ...ctx, m, unwrapped: ctx.unwrapped };
    const [groupResult, channelResult] = await Promise.all([
        checkGroup(sock, cfg, full, groupInfo),
        checkChannel(sock, cfg, full, channelInfo)
    ]);

    const groupLink = cfg.groupUrl || `https://chat.whatsapp.com/${inviteCodeOf(cfg.groupInvite)}`;
    const notice = channelResult.verifiedNow
        ? `✅ Channel *${channelInfo?.name || 'resmi'}* berhasil diverifikasi.${groupResult.ok ? `\nKetik *${config.prefix}menu* untuk mulai.` : `\nMasih perlu bergabung ke grup: ${groupLink}`}`
        : '';
    if (groupResult.ok && channelResult.ok) {
        if (channelResult.verifiedNow && !command) return { blocked: true, text: '', notice };
        return { blocked: false, notice };
    }

    if (!command) return { blocked: true, text: '', notice };

    const stampKey = `${ctx.from}:${ctx.senderNumber}`;
    const cooldown = Number(cfg.notifyCooldownSec) * 1000;
    if (Date.now() - (notifyAt.get(stampKey) || 0) < cooldown) {
        return { blocked: true, text: '', notice };
    }
    notifyAt.set(stampKey, Date.now());
    if (notifyAt.size > 5000) notifyAt.clear();
    return {
        blocked: true,
        text: gateText(cfg, {
            groupOk: groupResult.ok,
            channelOk: channelResult.ok,
            groupInfo,
            channelInfo
        }),
        notice
    };
}

async function status(sock, m, ctx) {
    const cfg = settings(ctx.config);
    const exempt = cfg.enabled ? isExempt(sock, cfg, ctx) : '';
    let groupInfo = null;
    let channelInfo = null;
    try { groupInfo = await resolveGroup(sock, cfg, true); } catch {}
    try { channelInfo = await resolveChannel(sock, cfg, true); } catch {}
    const full = { ...ctx, m, unwrapped: ctx.unwrapped };
    const [groupResult, channelResult] = await Promise.all([
        checkGroup(sock, cfg, full, groupInfo, true),
        checkChannel(sock, cfg, full, channelInfo, true)
    ]);
    return {
        enabled: cfg.enabled,
        exempt,
        groupOk: groupResult.ok,
        channelOk: channelResult.ok,
        group: groupResult.group,
        channel: channelResult.channel,
        blocked: Boolean(cfg.enabled && !exempt && (!groupResult.ok || !channelResult.ok)),
        text: gateText(cfg, { groupOk: groupResult.ok, channelOk: channelResult.ok, groupInfo, channelInfo })
    };
}

function resetCache() {
    notifyAt.clear();
    groupRef.jid = ''; groupRef.name = ''; groupRef.at = 0;
    channelRef.jid = ''; channelRef.name = ''; channelRef.at = 0;
    groupMembers.clear();
    channelFollowers.clear();
}

module.exports = {
    DEFAULTS,
    settings,
    check,
    status,
    gateText,
    commandOf,
    inviteCodeOf,
    forwardedChannelJid,
    isRenter,
    resetCache
};
