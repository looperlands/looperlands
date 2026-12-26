const {completed} = require('../js/quests/queststate');

const quest = 'BURR_LOCKS';
// The low pressure manifold between the stairs and Loam’s writing desk.
const fixture = {sceneId: 9, x: 23, y: 280};

function createScene(world) {
    // The washers are a personal turn-in. Never broadcast one player's
    // repair or reconstruct a transient from their saved quest history.
    const repairs = new WeakMap();
    return {
        event(player, type, data) {
            if (type === 'QUEST_COMPLETED' && data.quest?.id === quest && !repairs.has(player)) {
                repairs.set(player, Date.now());
            }
        },
        forget(player) {repairs.delete(player);},
        packet(player) {
            if (!player || world.map.getSceneAt(player.x, player.y)?.id !== fixture.sceneId) {
                repairs.delete(player);
                return;
            }
            const gameData = world.server.cache.get(player.sessionId)?.gameData;
            const start = repairs.get(player);
            const age = start == null ? Infinity : Date.now() - start;
            const running = age >= 0 && age < 2900;
            const data = {...fixture, steady: completed(gameData, quest), ...(running ? {start} : {})};
            const rendererExtensions = [{id: 'burrwood-sluice', script: 'burrwood-sluice-worker.js', data}];
            if (!running || age < 950) return {rendererExtensions};
            return {rendererExtensions, ambientSounds: [
                {id: 'washers', preset: 'water', x: fixture.x + 1, y: fixture.y, radius: 8, volume: .23}
            ]};
        }
    };
}

module.exports = {id: 'burrwood-sluice', createScene};
