const {Messages} = require('../../shared/js/gametypes');
const {radius, interval, validCue} = require('../../shared/js/pinball-cues');
const {PINBALL_TABLES} = require('../../client/js/pinball-tables');

const nextCueAt = new WeakMap();

function present(player) {
    return player.hasEnteredGame && !player.disconnected && !player.isDead && !player.isBot();
}

module.exports = function relayPinballCue(player, cabinetId, type, note, now = Date.now()) {
    const world = player.server;
    if (world?.id !== 'world_duckville' || !present(player) || !Number.isInteger(cabinetId) ||
        !validCue(type, note)) return;

    const cabinet = world.map.triggers[cabinetId];
    if (!cabinet || !Object.hasOwn(PINBALL_TABLES, cabinet.minigame) ||
        player.x < cabinet.x || player.x >= cabinet.x + cabinet.w ||
        player.y < cabinet.y || player.y >= cabinet.y + cabinet.h) return;

    const room = world.map.getSceneAt(cabinet.x, cabinet.y);
    if (!room || now < (nextCueAt.get(cabinet) ?? 0)) return;
    nextCueAt.set(cabinet, now + interval);

    const message = [Messages.PINBALL_CUE, cabinetId, type, note];
    for (const listener of Object.values(world.players)) {
        if (listener !== player && present(listener) &&
            Math.hypot(listener.x - cabinet.x, listener.y - cabinet.y) < radius &&
            world.map.getSceneAt(listener.x, listener.y) === room) {
            listener.send(message);
        }
    }
};
