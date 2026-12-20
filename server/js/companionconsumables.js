const Types = require('../../shared/js/gametypes');
const AltNames = require('../../shared/js/altnames');
const Properties = require('./properties');
const Collectables = require('./collectables');

function healingAmount(id) {
    const item = Properties[Types.getKindAsString(id)];
    if (!item?.consumable || !item.collectable) return 0;

    // Mapmaker can replace a built-in heal. Leave any additional effects to the player.
    const effects = item.consumeEffects ?? item.scriptedEffects;
    return effects?.length === 1 && effects[0].type === 'heal' ? effects[0].amount : 0;
}

function chooseHealingItem(player, items) {
    const missing = player.maxHitPoints - player.hitPoints;
    let best;
    for (const id of Object.keys(items ?? {})) {
        if (!(items[id] > 0) || !/^\d+$/.test(id)) continue;
        const amount = healingAmount(id);
        if (!(amount > 0)) continue;
        const group = Collectables.getCooldownData(id).group;
        if (group && player.checkCooldown(group)) continue;

        const restored = Math.min(amount, missing);
        if (!best || restored > best.restored || (restored === best.restored && amount < best.amount)) {
            best = {id, restored, amount};
        }
    }
    return best?.id;
}

function healingItemName(id) {
    const kind = Types.getKindAsString(id);
    const authored = Types.mapmakerEntities.find(entry => entry.id === kind);
    const description = Properties.getInventoryDescription(id);
    return authored?.name || (description && description.split(' - ')[0]) || AltNames.getName(kind);
}

function healAfterDamage(player) {
    if (!(player.hitPoints > 0 && player.hitPoints < player.maxHitPoints / 4) ||
        player.isDead || player.disconnected || player.clientReloadPending || player.beachRun || !player.hasEnteredGame) return;
    const session = player.server.server.cache.get(player.sessionId);
    if (!session?.botSessionId) return;
    const companion = player.getBot(session);
    if (!companion?.hasEnteredGame || companion.isDead || companion.disconnected || !(companion.hitPoints > 0) ||
        companion.companionOwnerId !== player.id || companion.sessionId !== session.botSessionId || !companion.isBot()) return;

    const before = player.hitPoints;
    const item = chooseHealingItem(player, session.gameData?.items);
    if (!item || !player.consumeItem(item)) return;

    return {item, name: healingItemName(item), healed: Math.round(player.hitPoints - before)};
}

module.exports = {healAfterDamage};
