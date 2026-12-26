const {Messages} = require('../../shared/js/gametypes');
const {interval, validCue, cueGroup} = require('../../shared/js/pinball-cues');
const {PINBALL_TABLES} = require('../../client/js/pinball-tables');

const {sameAudioScene} = require('../../shared/js/cabinet-cues');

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
    if (!room) return;
    let cooldowns = nextCueAt.get(cabinet);
    if (!cooldowns) nextCueAt.set(cabinet, cooldowns = new Map());
    const group = cueGroup(type);
    if (now < (cooldowns.get(group) ?? 0)) return;
    cooldowns.set(group, now + interval);

    const message = [Messages.PINBALL_CUE, cabinetId, type, note];
    for (const listener of Object.values(world.players)) {
        if (listener !== player && present(listener) &&
            sameAudioScene(cabinet.minigame, room, world.map.getSceneAt(listener.x, listener.y))) {
            listener.send(message);
        }
    }
};
