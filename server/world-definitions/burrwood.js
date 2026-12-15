// Two of seven variants on each of the grass, meadow and fern floors.
// The terrain renderer uses zero-based tile IDs, one below Tiled's GIDs.
const grassTileIds = [0, 3, 7, 10, 112, 115];

function register(target) {
    target.register('burrwood', {id: 'burrwood-post', createScene: require('./burrwood-post')});
    target.register('burrwood', {id: 'pier-fishing', missingRodHint: 'Ask Bobbin in the straw hat at Stump Square pier for a free Willow Rod.'});
    target.register('burrwood', {id: 'burrwood-residents', npcBehavior: require('../npc-behaviors/burrwood.json'),
        dialogues: require('../js/dialogue/burrwood').dialogues});
    target.register('burrwood', {
        id: 'burrwood-grass',
        createScene(world) {
            return {
                packet() {
                    const sceneIds = world.map.scenes.filter(scene => scene.weatherExposure === 'outdoor')
                        .map(scene => scene.id);
                    return {rendererExtensions: [{id: 'living-grass', script: 'living-world-worker.js',
                        data: {mapId: 'burrwood', sceneIds, grassTileIds}}]};
                }
            };
        }
    });
    target.register('burrwood', require('./burrwood-sluice'));
    const BurrwoodHouse = require('./burrwood-house');
    target.register('burrwood', {id: 'collection-doors', createScene: world => new BurrwoodHouse(world)});
}

module.exports = {register};
