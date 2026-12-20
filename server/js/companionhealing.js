const Types = require('../../shared/js/gametypes');
const Properties = require('./properties');
const Messages = require('./message');
const {getConsumableCooldown} = require('./consumableeffects');

// Other consumables share the cooldown. Only spend ordinary health potions.
const potions = [Types.Entities.CPOTION_S, Types.Entities.CPOTION_M, Types.Entities.CPOTION_L];

function choosePotion(items, missingHp) {
    let best, restored = 0;
    for (const kind of potions) {
        if (!(items?.[kind] > 0)) continue;
        const potion = Properties[Types.getKindAsString(kind)];
        const effects = potion.consumeEffects;
        // A Mapmaker override can replace the original heal with unrelated effects.
        if (Array.isArray(effects) && (effects.length !== 1 || effects[0].type !== 'heal')) continue;
        const amount = effects?.[0]?.amount ?? potion.healingAmount;
        const benefit = Math.min(amount, missingHp);
        if (benefit > restored) {
            best = String(kind);
            restored = benefit;
        }
    }
    return best;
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
    const item = choosePotion(session.gameData?.items, player.maxHitPoints - before);
    if (!item || !player.consumeItem(item)) return;

    const name = Properties.getInventoryDescription(item);
    const healed = Math.round(player.hitPoints - before);
    player.server.pushToPlayer(player, player.health());
    player.server.pushToPlayer(player, new Messages.Notify('Companion used ' + name + ' (+' + healed + ' HP)', {
        companionHeal: {item, ...getConsumableCooldown(player.server, player.nftId, item)}
    }));
}

module.exports = {healAfterDamage};
