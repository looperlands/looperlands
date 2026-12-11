const {Messages} = require('../../shared/js/gametypes');
const {contains} = require('../../shared/js/gameplayzones');

const next = new WeakMap();

// This function is called only after an existing spin has successfully settled.
// The notice is a private-data-free lamp blink, never a wager or outcome feed.
module.exports = function lightLuckyCabinet(player, now = Date.now()) {
    const world = player?.server;
    if (world?.id !== 'world_duckville' || !player.hasEnteredGame || player.isDead || player.disconnected) return;
    const table = Object.values(world.map.triggers || {}).find(trigger =>
        trigger.minigame === 'luckyfunkz' && Number.isSafeInteger(trigger.id) && contains(trigger, player.x, player.y));
    if (!table || now < (next.get(table) ?? 0)) return;
    const scene = world.map.getSceneAt(table.x, table.y);
    if (!scene) return;
    next.set(table, now + 1200);
    for (const listener of Object.values(world.players)) {
        if (listener !== player && listener.hasEnteredGame && !listener.isDead &&
            !listener.disconnected && !listener.isBot() && world.map.getSceneAt(listener.x, listener.y) === scene) {
            listener.send([Messages.CABINET_CUE, table.id, 'settled-light', 0]);
        }
    }
};
