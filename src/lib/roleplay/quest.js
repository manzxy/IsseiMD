const state = require('./state');
const { dateKey } = require('../core/utils');
const { addExp } = require('../data/economy');

const ACTIONS = ['chat', 'gift', 'date'];
const BONUS = { trust: 3, exp: 50, money: 500 };

function ensure(partner, now = Date.now()) {
    if (!partner) return { chat: false, gift: false, date: false };
    const today = dateKey(new Date(now));
    if (partner.questDate !== today || !partner.questProgress || typeof partner.questProgress !== 'object') {
        partner.questDate = today;
        partner.questProgress = { chat: false, gift: false, date: false };
        partner.questClaimed = false;
    }
    for (const action of ACTIONS) {
        if (typeof partner.questProgress[action] !== 'boolean') partner.questProgress[action] = false;
    }
    return partner.questProgress;
}

function status(partner, now = Date.now()) {
    const progress = ensure(partner, now);
    const done = ACTIONS.filter((action) => progress[action]).length;
    return {
        date: partner?.questDate || dateKey(new Date(now)),
        progress: { ...progress },
        done,
        total: ACTIONS.length,
        completed: done >= ACTIONS.length,
        claimed: Boolean(partner?.questClaimed)
    };
}

function claim(user, partner, config, now = Date.now()) {
    const current = status(partner, now);
    if (!current.completed || current.claimed) return null;
    const before = state.trustOf(partner, config);
    const maxTrust = state.maxTrustOf(config);
    const after = Math.min(maxTrust, before + BONUS.trust);
    partner.trust = after;
    partner.questClaimed = true;
    if (user) {
        user.money = (Number(user.money) || 0) + BONUS.money;
        addExp(user, BONUS.exp);
    }
    return { ...BONUS, beforeTrust: before, afterTrust: after };
}

function record(user, partner, action, config, now = Date.now()) {
    if (!partner || !ACTIONS.includes(action)) return { ...status(partner, now), reward: null };
    ensure(partner, now);
    const before = status(partner, now);
    partner.questProgress[action] = true;
    const after = status(partner, now);
    let reward = null;
    if (after.completed && !after.claimed) reward = claim(user, partner, config, now);
    try { require('../data/database').markDirty(); } catch {}
    return { ...after, previousDone: before.done, reward };
}

function rewardText(reward, prefix = '') {
    if (!reward) return '';
    return `🎯 *Misi harian selesai!* Bonus: +${reward.trust} trust • +${reward.exp} EXP • +Rp${Number(reward.money).toLocaleString('id-ID')}`;
}

module.exports = { ACTIONS, BONUS, ensure, status, claim, record, rewardText };
