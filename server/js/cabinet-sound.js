const {Messages} = require('../../shared/js/gametypes');
const {interval} = require('../../shared/js/cabinet-cues');
const {contains} = require('../../shared/js/gameplayzones');
const poolSpectator = require('../../client/apps/pocketpool/spectator');

const cooldowns = new WeakMap();
const present = player => player.hasEnteredGame && !player.isDead && !player.disconnected && !player.isBot();

module.exports = function relayCabinetCue(player, id, type, level, now = Date.now()) {
    const world = player.server;
    if (world?.id !== 'world_duckville' || !present(player) || !Number.isSafeInteger(id)) return;
    const table = world.map?.triggers?.[id];
    if (!table || !contains(table, player.x, player.y)) return;
    const pool = table.minigame === 'pocketpool';
    const replay = pool && level === 0 && typeof type === 'string' && type.startsWith(poolSpectator.prefix);
    const minimum = replay ? 1100 : interval(table.minigame, type, level);
    const room = world.map.getSceneAt(table.x, table.y);
    if (!room || !minimum) return;
    let state = cooldowns.get(table);
    if (!state) cooldowns.set(table, state = {next: new Map()});

    // These are cosmetic cues, never scoring or game events. Pool impacts need a
    // preceding shot and are bounded even if a cabinet or client emits too much.
    const key = replay ? poolSpectator.prefix : type;
    if (now < (state.next.get(key) ?? 0)) return;
    if (replay) {
        if (!poolSpectator.decode(type)) return;
    } else {
        if (pool && type !== 'cue' && (state.source !== player || now > state.until || !state.left)) return;
        if (pool && type === 'cue') Object.assign(state, {source: player, until: now + 8000, left: 16});
        else if (pool) state.left--;
    }
    state.next.set(key, now + minimum);
    for (const listener of Object.values(world.players)) {
        if (listener !== player && present(listener) && world.map.getSceneAt(listener.x, listener.y) === room) {
            listener.send([Messages.CABINET_CUE, id, type, level]);
        }
    }
};
