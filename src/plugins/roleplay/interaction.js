const state = require('../../lib/roleplay/state');
const anniversary = require('../../lib/roleplay/anniversary');
const { addExp, fmt } = require('../../lib/data/economy');
const { button } = require('../../lib/wa/rich');
const { freeReply, generateReply, phaseOf } = require('../../lib/roleplay/chat');
const { dateKey } = require('../../lib/core/utils');
const quest = require('../../lib/roleplay/quest');

const DAILY_LINES = {
    pagi: [
        (name) => `*${name}* mengusap matanya lalu tersenyum. "Selamat pagi... aku sudah menunggu sapaanmu."`,
        (name) => `*${name}* membuka jendela dan menghirup udara pagi. "Hari ini terasa lebih ringan karena kamu ada."`,
        (name) => `*${name}* menatapmu dengan mata masih setengah terbuka. "Pagi. Jangan lupa sarapan, ya."`
    ],
    siang: [
        (name) => `*${name}* menoleh sambil tersenyum. "Siang-siang begini enaknya ngobrol sama kamu."`,
        (name) => `*${name}* mengipasi wajahnya dengan tangan. "Panas, ya... tapi senyummu bikin adem."`,
        (name) => `*${name}* mengangguk pelan. "Sudah makan? Aku ingin tahu kabarmu hari ini."`
    ],
    sore: [
        (name) => `*${name}* menatap langit yang mulai jingga. "Sore ini cocok banget buat cerita-cerita kecil."`,
        (name) => `*${name}* meregangkan tubuh. "Kerjaan hari ini lumayan berat? Cerita ke aku, ya."`,
        (name) => `*${name}* tersenyum tipis. "Akhirnya sore. Aku bisa tenang mendengarkanmu."`
    ],
    malam: [
        (name) => `*${name}* duduk di dekatmu dengan selimut tipis. "Malam sudah, tapi aku masih ingin ngobrol."`,
        (name) => `*${name}* menunduk malu. "Selamat malam... mimpi burukmu saya usir, ya."`,
        (name) => `*${name}* menatapmu lekat. "Terima kasih sudah menyapa sebelum tidur."`
    ]
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const chatSessions = new Map();
const CHAT_TTL = 15 * 60 * 1000;
const CHAT_REWARD_EVERY = 5;
const CHAT_MAX_REWARD = 3;
const chatKey = (ctx) => `${ctx.botNumber || ctx.sock?.user?.id || ''}:${ctx.from || ''}:${ctx.senderNumber || ''}`;
const isCommand = (body) => /^[.!\/#~]/.test(String(body || '').trim());

function partnerList(partners, config, user, slot) {
    const mainId = String(user?.roleplay?.main?.[slot] || '');
    return partners.map((partner, i) =>
        `${i + 1}. *${partner.name}* (♥${state.trustOf(partner, config)})${String(partner.id) === mainId ? ' ⭐ utama' : ''}`
    ).join('\n');
}

async function choosePartner(user, slot, partners, args, config, prefix, command, reply) {
    if (partners.length === 1) return partners[0];
    const selector = String(args[0] || '').trim();
    if (!selector) {
        await reply(
            `💞 *PILIH ${slot === 'husbu' ? 'HUSBU' : 'WAIFU'}* (${partners.length}/${state.maxPartners(user, config)})\n` +
            `━━━━━━━━━━━━━━\n\n` +
            `${partnerList(partners, config, user, slot)}\n\n` +
            `Ketik: *${prefix}${command} <nomor|nama>*`
        );
        return null;
    }
    const partner = state.findPartner(user, slot, selector);
    if (!partner) {
        await reply(
            `❌ Pasangan _"${selector}"_ tidak ditemukan.\n\n` +
            `${partnerList(partners, config, user, slot)}`
        );
        return null;
    }
    return partner;
}

async function sendWithButtons(sock, m, reply, from, config, { title, body, buttons }) {
    try {
        return void await sock.sendUniversalButton(from, {
            title,
            body,
            footer: config.footerText
        }, buttons, m);
    } catch {
        return await reply(body);
    }
}

async function sendChatTurn(sock, ctx, session, partner, text, extra = '') {
    const result = await generateReply({ partner, user: ctx.user, text, session, config: ctx.config });
    session.turns = (session.turns || 0) + 1;
    session.lastAt = Date.now();
    state.touchMood(partner);
    let rewardNote = '';
    const cfg = state.settings(ctx.config);
    if (session.turns % CHAT_REWARD_EVERY === 0) {
        const today = dateKey();
        if (partner.chatRewardDate !== today) {
            partner.chatRewardDate = today;
            partner.chatRewardsToday = 0;
        }
        if ((Number(partner.chatRewardsToday) || 0) < CHAT_MAX_REWARD) {
            const before = state.trustOf(partner, ctx.config);
            const after = Math.min(cfg.maxTrust, before + 1);
            partner.trust = after;
            partner.chatRewardsToday = (Number(partner.chatRewardsToday) || 0) + 1;
            partner.chatCount = (Number(partner.chatCount) || 0) + 1;
            ctx.user.money = (Number(ctx.user.money) || 0) + 25;
            addExp(ctx.user, 5);
            require('../../lib/data/database').markDirty();
            rewardNote = `\n\n_💞 Trust ${before} → ${after} • +5 EXP • +Rp25 (${partner.chatRewardsToday}/${CHAT_MAX_REWARD})_`;
        }
    }
    const questResult = quest.record(ctx.user, partner, 'chat', ctx.config);
    if (questResult.reward) rewardNote += `\n\n${quest.rewardText(questResult.reward)}`;
    const body = `${result.text}${rewardNote}${extra}`;
    try {
        if (ctx.client?.reply) await ctx.client.reply(body);
        else await sock.sendMessage(ctx.from, { text: body });
    } catch {
    }
    return result;
}

module.exports = {
    name: 'Interaksi Harian',
    command: ['sayang', 'interaksi', 'qualitytime', 'anniversary', 'jadian', 'obrol', 'ngobrol', 'chat'],
    category: 'roleplay',
    description: 'Chat harian, obrol bebas, dan anniversary dengan waifu/husbu',
    usage: '.sayang [nomor|nama] • .anniversary [nomor|nama] • .obrol [pesan] • .obrol stop',
    limit: 0,
    async before(m, ctx) {
        if (!ctx?.user || !ctx?.from) return;
        const body = String(ctx.body || '').trim();
        if (!body || isCommand(body)) return;
        const key = chatKey(ctx);
        const session = chatSessions.get(key);
        if (!session) return;
        if (Date.now() - (session.lastAt || session.startedAt) > CHAT_TTL || !state.settings(ctx.config).enabled) {
            chatSessions.delete(key);
            return;
        }
        if (state.slotForUser(ctx.user) !== session.slot) {
            chatSessions.delete(key);
            return;
        }
        const partner = state.partnersOf(ctx.user, session.slot)
            .find((item) => String(item.id) === String(session.partnerId));
        if (!partner) {
            chatSessions.delete(key);
            return;
        }
        await sendChatTurn(ctx.sock, ctx, session, partner, body);
        return true;
    },
    async execute(sock, m, ctx) {
        const { from, command, args, prefix, user, config, db, reply } = ctx;
        const cfg = state.settings(config);
        if (!cfg.enabled) return await reply('🚫 Fitur roleplay sedang dinonaktifkan.');
        if (!user) return await reply('❌ Data user tidak tersedia.');

        const genderAccess = state.genderAccessError(user, prefix);
        if (genderAccess) return await reply(genderAccess);

        const slot = state.slotForUser(user);
        const label = slot === 'husbu' ? 'HUSBU' : 'WAIFU';
        const emoji = slot === 'husbu' ? '💙' : '💘';
        const partners = state.partnersOf(user, slot);

        if (!partners.length) {
            return await reply(
                `${emoji} Kamu belum memiliki ${label.toLowerCase()} untuk diajak berinteraksi.\n\n` +
                `Lamar dulu: *${prefix}${slot === 'husbu' ? 'lamarhusbu' : 'lamarwaifu'} <nama|#id>*\n` +
                `Lihat katalog: *${prefix}${slot === 'husbu' ? 'husbulist' : 'waifulist'}*`
            );
        }

        const chatMode = ['obrol', 'ngobrol', 'chat'].includes(command);
        if (chatMode) {
            const sub = String(args[0] || '').toLowerCase();
            if (['stop', 'selesai', 'keluar', 'tutup', 'batal'].includes(sub)) {
                const had = chatSessions.delete(chatKey(ctx));
                return await reply(had ? '💬 Mode ngobrol dihentikan.' : '💬 Tidak ada sesi ngobrol aktif.');
            }
            let partner = null;
            let firstMessage = '';
            if (partners.length === 1) {
                partner = partners[0];
                firstMessage = args.join(' ').trim();
            } else {
                const selector = String(args[0] || '').trim();
                if (!selector) {
                    return await reply(
                        `💬 *MULAI NGOBROL*\n` +
                        `━━━━━━━━━━━━━━\n\n` +
                        `${partnerList(partners, config, user, slot)}\n\n` +
                        `Ketik: *${prefix}${command} <nomor|nama>*`
                    );
                }
                partner = state.findPartner(user, slot, selector);
                if (!partner) {
                    return await reply(`❌ Pasangan _"${selector}"_ tidak ditemukan.\n\n${partnerList(partners, config, user, slot)}`);
                }
                firstMessage = args.slice(1).join(' ').trim();
            }
            const key = chatKey(ctx);
            const session = {
                slot,
                partnerId: String(partner.id),
                used: new Set(),
                turns: 0,
                startedAt: Date.now(),
                lastAt: Date.now()
            };
            chatSessions.set(key, session);
            if (firstMessage) {
                return await sendChatTurn(sock, ctx, session, partner, firstMessage, `\n\n_Mode ngobrol aktif. Ketik ${prefix}${command} stop untuk mengakhiri._`);
            }
            const opening = freeReply({ partner, user, text: 'halo', session });
            session.history = [{ role: 'assistant', content: opening.text }];
            return await reply(
                `💬 *MODE NGOBROL AKTIF*\n` +
                `━━━━━━━━━━━━━━\n\n` +
                `${opening.text}\n\n` +
                `_Ketik pesan biasa untuk dibalas ${partner.name}._\n` +
                `_Ketik *${prefix}${command} stop* untuk mengakhiri._`
            );
        }

        const partner = await choosePartner(user, slot, partners, args, config, prefix, command, reply);
        if (!partner) return;

        const now = Date.now();
        const info = anniversary.anniversaryInfo(partner, now);
        const days = anniversary.daysTogether(partner, now);
        const playerName = user.regName || user.name || (ctx.pushname || 'Kamu');

        if (command === 'anniversary' || command === 'jadian') {
            if (!info) return await reply(`💔 *${partner.name}* belum punya tanggal hubungan yang valid.`);
            const before = state.trustOf(partner, config);
            const claim = anniversary.claimAnniversary(partner, now);
            let rewardText = '';
            if (claim.claimed) {
                const after = Math.min(cfg.maxTrust, before + 3);
                partner.trust = after;
                user.money = (Number(user.money) || 0) + 500;
                addExp(user, 50);
                db.markDirty();
                rewardText =
                    `\n\n🎁 *Hadiah Anniversary:*\n` +
                    `💞 Trust : ${before} → ${after}/${cfg.maxTrust}\n` +
                    `✨ Exp   : +50\n` +
                    `💵 Rupiah: +Rp500`;
            } else if (info.isToday) {
                rewardText = `\n\n_Hadiah anniversary tahun ini sudah diklaim._`;
            }
            const body =
                `💞 *ANNIVERSARY ${label}*\n` +
                `━━━━━━━━━━━━━━\n` +
                `👤 Pasangan : *${partner.name}*\n` +
                `📅 Bersama  : *${days} hari*\n` +
                `🎉 Tanggal  : *${info.dateLabel}*\n` +
                (info.isToday
                    ? `🎊 *Hari ini anniversary ke-${info.years}!*`
                    : `⏳ Berikutnya: ke-${Math.max(1, info.nextYear - info.sinceYear)} dalam *${info.daysLeft} hari*`) +
                rewardText;
            return await sendWithButtons(sock, m, reply, from, config, {
                title: `💞 ANNIVERSARY ${label}`,
                body,
                buttons: [
                    button.quick('💞 Sayang', `${prefix}sayang ${partner.id}`),
                    button.quick('💞 Harem', `${prefix}harem`)
                ]
            });
        }

        const before = state.trustOf(partner, config);
        const moodBefore = state.moodOf(partner, now);
        const moodBonus = ['kangen', 'bosan', 'ngambek'].includes(moodBefore.key) ? 1 : 0;
        state.touchMood(partner, now);
        const daily = anniversary.touchDaily(partner, now);
        const claim = anniversary.claimAnniversary(partner, now);
        const phase = phaseOf();

        if (daily.already && !claim.claimed) {
            state.touchMood(partner, now);
            const questEarly = quest.record(user, partner, 'chat', config);
            return await reply(
                `💞 *${partner.name}* sudah menyapa kamu hari ini, ${playerName}.\n` +
                `━━━━━━━━━━━━━━\n` +
                `🔥 Streak   : *${daily.streak} hari*\n` +
                `📅 Bersama  : *${days} hari*\n` +
                (info ? `🎉 Anniversary: *${info.dateLabel}*${info.isToday ? ' — hari ini!' : ` • ${info.daysLeft} hari lagi`}\n` : '') +
                (questEarly.reward ? `\n${quest.rewardText(questEarly.reward)}\n` : '') +
                `\n_Besok ngobrol lagi, ya. Cek juga: ${prefix}anniversary • ${prefix}harem_`
            );
        }
        const trustGain = (daily.already ? 0 : (daily.streak % 7 === 0 ? 2 : 1)) + (claim.claimed ? 3 : 0) + moodBonus;
        const expGain = (daily.already ? 0 : 10) + (claim.claimed ? 50 : 0);
        const moneyGain = (daily.already ? 0 : 50) + (claim.claimed ? 500 : 0);
        const after = Math.min(cfg.maxTrust, before + trustGain);
        partner.trust = after;
        if (moneyGain) user.money = (Number(user.money) || 0) + moneyGain;
        if (expGain) addExp(user, expGain);
        db.markDirty();
        const questResult = quest.record(user, partner, 'chat', config);

        const line = pick(DAILY_LINES[phase.key])(partner.name);
        const body =
            `💞 *${phase.greeting}, ${playerName}*\n` +
            `━━━━━━━━━━━━━━\n\n` +
            `${line}\n\n` +
            `👤 Pasangan : *${partner.name}*\n` +
            `💭 Mood     : ${moodBefore.emoji} ${moodBefore.label} → 😊 Senang${moodBonus ? ' (+1 trust)' : ''}\n` +
            `🔥 Streak   : *${daily.streak} hari*\n` +
            `📅 Bersama  : *${days} hari*\n` +
            `💞 Trust    : ${before} → ${after}/${cfg.maxTrust}${after >= cfg.maxTrust ? ' (maksimal)' : ` (+${trustGain})`}\n` +
            `✨ Exp      : +${expGain}\n` +
            `💵 Rupiah   : +Rp${fmt(moneyGain)}` +
            (claim.claimed ? `\n\n🎊 *Anniversary ke-${claim.info.years}!* Bonus anniversary sudah diklaim.` : '') +
            (daily.streak > 1 && daily.streak % 7 === 0 ? `\n\n🔥 *Bonus streak ${daily.streak} hari!*` : '') +
            (questResult.reward ? `\n\n${quest.rewardText(questResult.reward)}` : '') +
            `\n\n_Besok ngobrol lagi untuk menjaga streak. ${prefix}harem • ${prefix}anniversary_`;

        return await sendWithButtons(sock, m, reply, from, config, {
            title: `💞 INTERAKSI HARIAN`,
            body,
            buttons: [
                button.quick('📅 Anniversary', `${prefix}anniversary ${partner.id}`),
                button.quick('💞 Harem', `${prefix}harem`)
            ]
        });
    }
};
