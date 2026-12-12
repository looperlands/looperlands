// Two of seven variants on each of the grass, meadow and fern floors.
// The terrain renderer uses zero-based tile IDs, one below Tiled's GIDs.
const grassTileIds = [0, 3, 7, 10, 112, 115];

function register(target) {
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
}

module.exports = {register};
