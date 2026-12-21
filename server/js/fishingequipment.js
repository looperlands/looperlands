const Types = require('../../shared/js/gametypes');
const {definitions} = require('./worlddefinitions');
const {completed} = require('./quests/queststate');

function fishingFloat(data) {
    return definitions.quests.find(quest => quest.fishingFloat && completed(data, quest.id))?.fishingFloat;
}

// Retain the loaded weapon model, including any unsaved XP and ranged settings.
function rememberFishingWeapon(player) {
    if (Types.isWeapon(player.weapon)) {
        player.fishingWeapon = {weapon: player.weapon, nftWeapon: player.nftWeapon, weaponLevel: player.weaponLevel};
    }
}

async function loadPlatformRod(player, {getInventory, createRod}) {
    if (Types.isSpecialItem(player.weapon)) {
        await player.fishingRodReady;
        return {kind: player.weapon, model: player.getNFTWeapon()};
    }
    const inventory = await getInventory(player.walletId, player.nftId);
    const rods = (inventory?.tools || []).map(item => Types.getKindFromString(item.nftId.replace(/^0x/, 'NFT_')))
        .filter(kind => Types.isSpecialItem(kind));
    const kind = rods.includes(player.lastFishingRod) ? player.lastFishingRod : rods[0];
    if (kind === undefined) return null;
    const model = createRod(player.walletId, Types.getKindAsString(kind));
    await model.loadItemData();
    return {kind, model};
}

async function loadFishingRod(player, equipment, {mapId, gameData}, lakeLevel) {
    // Recheck the avatar's tool balance and local upgrades even on recasts.
    const tool = Types.mapmakerEntities.find(entry => entry.gameplay?.fishingLevel &&
        gameData?.items?.[entry.kind] > 0 && Types.isFishingRod(entry.kind));
    const basic = tool && {kind: tool.kind,
        level: definitions.fishingToolLevel(mapId, tool.kind, gameData) ?? tool.gameplay.fishingLevel};
    if (basic?.level >= lakeLevel && player.weapon === basic.kind) return basic;

    const rod = await loadPlatformRod(player, equipment);
    if (!rod) return basic;
    const level = rod.model?.getLevel();
    if (level < lakeLevel && basic?.level >= lakeLevel) return basic;
    return {...rod, level};
}

function equipFishingRod(player, rod) {
    if (player.weapon === rod.kind) return;
    rememberFishingWeapon(player);
    player.getNFTWeapon()?.syncExperience();
    player.weapon = rod.kind;
    player.nftWeapon = rod.model;
    if (rod.model) player.lastFishingRod = rod.kind;
    player.broadcast(player.equip(rod.kind), false);
}

function restoreFishingWeapon(player) {
    const weapon = player.fishingWeapon;
    player.fishingWeapon = null;
    player.fishingSpot = null;
    if (!weapon || !Types.isFishingRod(player.weapon)) return;
    player.getNFTWeapon()?.syncExperience();
    Object.assign(player, weapon);
    player.broadcast(player.equip(weapon.weapon), false);
}

function cancelFishing(player) {
    const active = player.fishingRequest || player.pendingFish;
    player.fishingRequest = null;
    player.pendingFish = null;
    restoreFishingWeapon(player);
    if (active) player.server.announceDespawnFloat(player);
}

module.exports = {rememberFishingWeapon, loadFishingRod, equipFishingRod, restoreFishingWeapon, cancelFishing, fishingFloat};
