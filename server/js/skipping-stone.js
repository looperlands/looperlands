const {Messages} = require('../../shared/js/gametypes');
const {skip} = require('../../client/js/skipping-stone');
const {tile} = require('../../client/js/watersurfaces');

const nextThrowAt = new WeakMap();

function present(player) {
    return player.hasEnteredGame && !player.isDead && !player.disconnected && !player.isBot();
}

module.exports = function relaySkippingStone(player, targetX, targetY, now = Date.now()) {
    const world = player.server;
    const field = world?.map?.waterSurfaces;
    if (!field || !present(player) || player.beachRun || player.turtleRide ||
        !Number.isFinite(targetX) || !Number.isFinite(targetY)) return;
    if (now < (nextThrowAt.get(player) ?? 0)) return;
    nextThrowAt.set(player, now + 750);

    const room = world.map.getSceneAt(player.x, player.y);
    if (!room) return;
    const x = player.x * tile + 8, y = player.y * tile + 15;
    if (!skip(field, x, y, targetX, targetY, now)?.length) return;

    const packet = [Messages.SKIPPING_STONE, player.id, room.id, x, y, targetX, targetY];
    for (const listener of Object.values(world.players)) {
        if (listener !== player && present(listener) && world.map.getSceneAt(listener.x, listener.y) === room) {
            listener.send(packet);
        }
    }
};
