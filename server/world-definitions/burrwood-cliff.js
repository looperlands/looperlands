const {tile} = require('../../client/js/watersurfaces');

const id = 'burrwood-cliff';
const flyingYard = 204;
const cliffDive = {x: 20, y: 504, width: 3, landingY: 512};
const terrain = new Map([
    [2, {site: 'steps', x: 97, y: 43}],
    [flyingYard, {site: 'yard', x: 16, y: 502}],
    [207, {site: 'roots', x: 74, y: 607}]
]);

function createScene(world) {
    const inYard = (x, y) => world.map.getSceneAt(x, y)?.id === flyingYard;
    return {
        packet(player) {
            if (!player) return;
            const scene = world.map.getSceneAt(player.x, player.y)?.id;
            const data = terrain.get(scene);
            if (!data) return;
            const packet = {rendererExtensions: [{id, script: 'burrwood-cliff-worker.js', data}]};
            if (scene === flyingYard) packet.cliffDive = cliffDive;
            return packet;
        },
        landing(player) {
            if (world.players[player.id] !== player || !player.hasEnteredGame || player.disconnected ||
                player.isDead || player.hitPoints <= 0 || player.isBot() ||
                player.fishingSpot || player.fishingRequest || player.pendingFish) return;
            const {x, y} = player;
            const {landingY} = cliffDive;
            if (y !== cliffDive.y || !Number.isInteger(x) || x < cliffDive.x || x >= cliffDive.x + cliffDive.width ||
                !inYard(x, y) || !inYard(x, landingY) || !world.isValidPosition(x, y)) return;

            // Sample at the standing foot anchor, including the shallow edge of a swimming area.
            const water = world.map.waterSurfaces;
            const footX = x * tile + tile / 2;
            if (!water || water.sample(footX, (y + 1) * tile - 1)) return;
            const landing = water.sample(footX, (landingY + 1) * tile - 1);
            if (landing?.depth >= .9) return {x, y: landingY};
        }
    };
}

module.exports = {id, createScene};
