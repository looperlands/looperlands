const Types = require('../../shared/js/gametypes');
const AltNames = require('../../shared/js/altnames');
const Properties = require('./properties');
const Lakes = require('./lakes');
const Collectables = require('./collectables');

const potions = [Types.Entities.CPOTION_S, Types.Entities.CPOTION_M, Types.Entities.CPOTION_L].map(String);

// Inspect the same effects that manual consumption will run. Mapmaker can replace
// the built-in script, including on an otherwise ordinary healing potion.
function supplyFor(id) {
    if (!/^\d+$/.test(id)) {
        if (Lakes.getBuffByFish(id)) return {type: 'buff', fish: true};
        return;
    }
    const item = Properties[Types.getKindAsString(id)];
    if (!item?.consumable || !item.collectable) return;
    const effects = item.consumeEffects ?? item.scriptedEffects;
    if (!effects?.length) return;
    let amount = 0;
    const stats = [];
    for (const effect of effects) {
        if (effect.type === 'heal') amount += effect.amount;
        else if (effect.type === 'modifier' && effect.multiplier !== 1) stats.push(effect.stat);
        else if (effect.type === 'invincibility' && effects.length === 1) return {type: 'buff', immunity: true};
        else return;
    }
    if (potions.includes(id)) {
        if (effects.length === 1 && amount > 0) return {type: 'potion', amount, stats};
        return;
    }
    return {type: amount ? 'heal' : 'buff', amount, stats};
}

function supplyName(id) {
    if (!/^\d+$/.test(id)) return AltNames.getName(id);
    const kind = Types.getKindAsString(id);
    const authored = Types.mapmakerEntities.find(entry => entry.id === kind);
    const description = Properties.getInventoryDescription(id);
    return authored?.name || (description && description.split(' - ')[0]) || AltNames.getName(kind);
}

function companionOption(id) {
    const supply = supplyFor(id);
    if (!supply || supply.type === 'potion') return;
    return {type: supply.type, name: supplyName(id)};
}

function activeEffect(player, supply) {
    if (supply.fish) return !!player.getActiveBuff();
    if (supply.immunity) return player.invincible;
    return supply.stats.some(stat => player.playerClassModifiers.isModiferActive(stat));
}

function chooseSupply(player, items, needsHealing) {
    let heal, buff;
    const missing = player.maxHitPoints - player.hitPoints;
    const consider = id => {
        if (!(items?.[id] > 0)) return;
        const supply = supplyFor(id);
        if (!supply) return;
        if (supply.amount ? !needsHealing : !player.companionBuffs || buff) return;
        const group = Collectables.getCooldownData(id).group;
        // Extending a running effect must always be a manual decision.
        if ((group && player.checkCooldown(group)) || activeEffect(player, supply)) return;
        if (!supply.amount) {
            buff = id;
            return;
        }
        const restored = Math.min(supply.amount, missing);
        if (!heal || restored > heal.restored || (restored === heal.restored && supply.amount < heal.amount)) {
            heal = {id, restored, amount: supply.amount};
        }
    };
    if (needsHealing) potions.forEach(consider);
    player.companionItems?.forEach(consider);
    return heal?.id ?? buff;
}

function useSupplyAfterDamage(player) {
    const needsHealing = player.companionHealing && player.hitPoints < player.maxHitPoints / 4;
    if ((!needsHealing && !player.companionBuffs) || !(player.hitPoints > 0) ||
        player.isDead || player.disconnected || player.clientReloadPending || player.beachRun || !player.hasEnteredGame) return;
    const session = player.server.server.cache.get(player.sessionId);
    if (!session?.botSessionId) return;
    const companion = player.getBot(session);
    if (!companion?.hasEnteredGame || companion.isDead || companion.disconnected || !(companion.hitPoints > 0) ||
        companion.companionOwnerId !== player.id || companion.sessionId !== session.botSessionId || !companion.isBot()) return;

    const before = player.hitPoints;
    const item = chooseSupply(player, session.gameData?.items, needsHealing);
    if (!item || !player.consumeItem(item)) return;

    return {item, name: supplyName(item), healed: Math.round(player.hitPoints - before)};
}

module.exports = {companionOption, useSupplyAfterDamage};
