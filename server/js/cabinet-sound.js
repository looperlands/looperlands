const {Messages} = require('../../shared/js/gametypes');
const {interval, sameAudioScene} = require('../../shared/js/cabinet-cues');
const {contains} = require('../../shared/js/gameplayzones');

const cooldowns = new WeakMap();
const present = player => player.hasEnteredGame && !player.isDead && !player.disconnected && !player.isBot();

module.exports = function relayCabinetCue(player, id, type, level, now = Date.now()) {
    const world = player.server;
    if (world?.id !== 'world_duckville' || !present(player) || !Number.isSafeInteger(id)) return;
    const table = world.map?.triggers?.[id];
    if (!table || !contains(table, player.x, player.y)) return;
    const minimum = interval(table.minigame, type, level);
    const room = world.map.getSceneAt(table.x, table.y);
    if (!room || !minimum) return;
    let state = cooldowns.get(table);
    if (!state) cooldowns.set(table, state = {next: new Map()});

    // These are cosmetic cues, never scoring or game events. Pool impacts need a
    // preceding shot and are bounded even if a cabinet or client emits too much.
    const pool = table.minigame === 'pocketpool';
    if (pool && type !== 'cue' && (state.source !== player || now > state.until || !state.left)) return;
    if (now < (state.next.get(type) ?? 0)) return;
    state.next.set(type, now + minimum);
    if (pool && type === 'cue') Object.assign(state, {source: player, until: now + 8000, left: 16});
    else if (pool) state.left--;
    for (const listener of Object.values(world.players)) {
        if (listener !== player && present(listener) && sameAudioScene(table.minigame, room, world.map.getSceneAt(listener.x, listener.y), type)) {
            listener.send([Messages.CABINET_CUE, id, type, level]);
        }
    }
};
