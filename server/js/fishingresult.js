const gameLog = require('./gameloglore');

// A successful result consumes the server-selected catch exactly once.
async function completeFishingCatch(player, success, bullseye, {lakes, messages, discord, names}) {
    const fish = player.pendingFish;
    player.pendingFish = null;
    const rod = player.getNFTWeapon?.();
    if (success !== true || !fish || !lakes[fish.lakeName]?.fish?.[fish.name]) return null;

    if (fish.expiresAt != null && (fish.expiresAt < Date.now() || fish.mapId !== player.server.id || player.isDead || player.hitPoints <= 0)) return null;

    const quantity = fish.double ? 2 : 1;
    const experience = (bullseye === true ? Math.round(fish.exp * 1.5) : fish.exp) * quantity;
    const mapId = player.mapId;
    const release = await player.playerEventBroker.catchEvent(fish.name, quantity, fish.spot);
    const name = names.getName(fish.name);
    const activity = {target: String(fish.name), quantity, lake: fish.lakeName, rarity: lakes[fish.lakeName].fish[fish.name]};
    player.server.server.activity?.record(player, 'fishing', activity);
    player.incrementNFTSpecialItemExperience(experience, rod);
    // The weapon may already be restored while the inventory award is in flight.
    await rod?.syncExperience?.();
    player.handleExperience(experience);
    // Present only an awarded catch, using the rarity of these waters.
    player.server.pushToPlayer(player, new messages.FishingCatch({
        fish: fish.name, name, rarity: activity.rarity, ...(release && {release}),
        quantity, experience, perfect: bullseye === true, mapId, requiredLevel: fish.lakeLvl
    }));
    discord.sendMessage(...gameLog.fish(player, {id: fish.name, name, quantity, lakeLevel: fish.lakeLvl, rarity: activity.rarity}));
    return activity;
}
module.exports = {completeFishingCatch};
