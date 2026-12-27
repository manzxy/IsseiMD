const state = require('../../lib/roleplay/state');
const { pickChallenge, getChallenge } = require('../../lib/roleplay/challenges');
const { addExp, fmt } = require('../../lib/data/economy');
const { dateKey } = require('../../lib/core/utils');
const { button } = require('../../lib/wa/rich');
const quest = require('../../lib/roleplay/quest');

const sessions = new Map();
const TTL = 10 * 60 * 1000;
const keyOf = (ctx) => `${ctx.botNumber || ctx.sock?.user?.id || ''}:${ctx.from || ''}:${ctx.senderNumber || ''}`;
const YESTERDAY = () => dateKey(new Date(Date.now() - 24 * 60 * 60 * 1000));

function listLines(partners, config, user, slot) {
    const mainId = String(user?.roleplay?.main?.[slot] || '');
    return partners.map((partner, i) =>
        `${i + 1}. *${partner.name}* (♥${state.trustOf(partner, config)})${String(partner.id) === mainId ? ' ⭐ utama' : ''}`
    ).join('\n');
}

function promptText(scenario, partner, prefix) {
    const options = scenario.options.map((opt, i) => `${i + 1}. ${opt.label}`).join('\n');
    return (
        `*${partner.name}:*\n${scenario.prompt(partner.name)}\n\n` +
        `${options}\n\n` +
        `_Pilih lewat tombol atau ketik *${prefix}tantangan <1-3>*._`
    );
}

async function sendPrompt(sock, m, ctx, scenario, partner) {
    const body = promptText(scenario, partner, ctx.prefix);
    const buttons = scenario.options.map((opt, i) => button.quick(`${i + 1}. ${opt.label}`, `${ctx.prefix}tantangan ${i + 1}`));
    try {
        return void await sock.sendUniversalButton(ctx.from, {
            title: '🎭 TANTANGAN PASANGAN',
            body,
            footer: ctx.config.footerText
        }, buttons, m);
    } catch {
        return await ctx.reply(body);
    }
}

module.exports = {
    name: 'Tantangan Pasangan',
    command: ['tantangan', 'challenge', 'dare'],
    category: 'roleplay',
    description: 'Skenario interaktif dengan waifu/husbu — pilih reaksi, dapat reward harian',
    usage: '.tantangan [nomor|nama] • .tantangan <1-3>',
    limit: 0,
    async execute(sock, m, ctx) {
        const { from, args, prefix, user, config, db, reply } = ctx;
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
                `${emoji} Kamu belum memiliki ${label.toLowerCase()} untuk diajak bermain tantangan.\n\n` +
                `Lamar dulu: *${prefix}${slot === 'husbu' ? 'lamarhusbu' : 'lamarwaifu'} <nama|#id>*\n` +
                `Lihat katalog: *${prefix}${slot === 'husbu' ? 'husbulist' : 'waifulist'}*`
            );
        }

        const key = keyOf(ctx);
        const current = sessions.get(key);

        if (current && Date.now() - current.startedAt <= TTL) {
            const partner = partners.find((item) => String(item.id) === String(current.partnerId));
            const scenario = getChallenge(current.scenarioId);
            if (!partner || !scenario) {
                sessions.delete(key);
                return await reply(`🌙 Sesi tantanganmu sudah tidak valid. Mulai lagi: *${prefix}tantangan*`);
            }
            const choice = Number(args[0]);
            if (!Number.isInteger(choice) || choice < 1 || choice > scenario.options.length) {
                return await sendPrompt(sock, m, ctx, scenario, partner);
            }
            sessions.delete(key);
            const option = scenario.options[choice - 1];
            const now = Date.now();
            const today = dateKey(new Date(now));
            const dailyReward = partner.lastChallengeDate !== today;
            const before = state.trustOf(partner, config);
            const moodBefore = state.moodOf(partner, now);
            const moodBonus = ['kangen', 'bosan', 'ngambek'].includes(moodBefore.key) ? 1 : 0;
            state.touchMood(partner, now);
            let trustGain = 0, expGain = 0, moneyGain = 0;
            if (dailyReward) {
                const streak = partner.lastChallengeDate === YESTERDAY() ? (Number(partner.challengeStreak) || 0) + 1 : 1;
                partner.lastChallengeDate = today;
                partner.challengeStreak = streak;
                trustGain = (option.score >= 2 ? 2 : 1) + moodBonus;
                expGain = 8 + option.score * 3;
                moneyGain = 80 + option.score * 40;
                partner.trust = Math.min(cfg.maxTrust, before + trustGain);
            }
            partner.lastChallengeId = scenario.id;
            partner.challengeCount = (Number(partner.challengeCount) || 0) + 1;
            if (moneyGain) user.money = (Number(user.money) || 0) + moneyGain;
            if (expGain) addExp(user, expGain);
            db.markDirty();
            const questResult = quest.record(user, partner, 'date', config);

            const after = state.trustOf(partner, config);
            const body =
                `🎭 *TANTANGAN SELESAI*\n` +
                `━━━━━━━━━━━━━━\n\n` +
                `Pilihanmu: *${option.label}*\n\n` +
                `${option.line(partner.name)}\n\n` +
                `👤 Pasangan : *${partner.name}*\n` +
                (dailyReward
                    ? `💞 Trust    : ${before} → ${after}/${cfg.maxTrust} (+${after - before})\n` +
                      `✨ Exp      : +${expGain}\n` +
                      `💵 Rupiah   : +Rp${fmt(moneyGain)}\n` +
                      `🔥 Streak tantangan: *${partner.challengeStreak} hari*`
                    : `_Hadiah tantangan hari ini sudah diklaim. Ini tetap bisa dimainkan untuk seru-seruan._`) +
                (questResult.reward ? `\n\n${quest.rewardText(questResult.reward)}` : '') +
                `\n\n_Main lagi: *${prefix}tantangan ${partner.id}*_\n_Ngobrol: *${prefix}obrol ${partner.id}*_`;

            try {
                return void await sock.sendUniversalButton(from, {
                    title: '🎭 TANTANGAN SELESAI',
                    body,
                    footer: config.footerText
                }, [
                    button.quick('🔄 Tantangan Baru', `${prefix}tantangan ${partner.id}`),
                    button.quick('💬 Ngobrol', `${prefix}obrol ${partner.id}`)
                ], m);
            } catch {
                return await reply(body);
            }
        }

        if (current) sessions.delete(key);

        let partner = null;
        if (partners.length === 1) {
            partner = partners[0];
        } else {
            const selector = String(args[0] || '').trim();
            if (!selector) {
                return await reply(
                    `🎭 *PILIH ${label}* (${partners.length}/${state.maxPartners(user, config, ctx.isOwner)})\n` +
                    `━━━━━━━━━━━━━━\n\n` +
                    `${listLines(partners, config, user, slot)}\n\n` +
                    `Ketik: *${prefix}tantangan <nomor|nama>*`
                );
            }
            partner = state.findPartner(user, slot, selector);
            if (!partner) {
                return await reply(`❌ Pasangan _"${selector}"_ tidak ditemukan.\n\n${listLines(partners, config, user, slot)}`);
            }
        }

        const scenario = pickChallenge(partner.lastChallengeId);
        sessions.set(key, { slot, partnerId: String(partner.id), scenarioId: scenario.id, startedAt: Date.now() });
        return await sendPrompt(sock, m, ctx, scenario, partner);
    }
};
