const {actions, placements} = require('../../tools/tiles/burrwood.json');
const entities = require('../../shared/js/mapmakerentities.json');

const id = 'burrwood-forage';
// Columns in the harvest sheet. Each route starts in a public area. Prefer a
// patch in the player's own scene, including the more distant trails.
const plants = [
    ['pickBriarberry', 5, 'Berry bushes along the woods in Kingfisher Reach and Briarberry Covert.'],
    ['pickHoneycap', 5, 'Golden mushrooms under trees in Kingfisher Reach and Stump Square.'],
    ['pickGlowmorel', 405, 'Teal mushrooms in Glowcap Basin and Spore Warrens.'],
    ['pickMistbell', 2, 'Violet flowers near water in the Heron Steps, Sundew Mere and Seven Falls.'],
    ['pickEmberbloom', 404, 'Fiery flowers on warm stone in Copperroot and the Last Kiln.'],
    ['pickSunplum', 1, 'Golden plums on bushes in Briarberry Covert and along sunny woodland paths.'],
    ['pickWoodmint', 4, 'Look for cream flowers among the blue-green leaves around Stump Square.'],
    ['pickReedheart', 3, 'Amber-tipped reeds on the banks of Toothmark Dam and the Heron Steps.'],
    ['pickDewmelon', 205, 'Striped melons on low vines in Sundew Mere and Seven Falls.'],
    ['pickVelvetcap', 405, 'Clusters of red mushrooms in Glowcap Basin and Spore Warrens.'],
    ['pickMoonlace', 406, 'Silver flowers among the crystals of Quartz Choir and Glowcap Basin.'],
    ['pickCopperbulb', 404, 'Orange bulbs with curled green shoots in Copperroot and Moleworks.'],
    ['pickCinderfig', 407, 'Purple figs growing on hot stone in the Last Kiln and Copperroot.']
].map(([action, home, directions], column) => {
    const {item: reward} = actions[action].stages[0].rewards[0];
    const {name, kind, id: key} = entities.find(entry => entry.kind === Number(reward));
    return {action, home, column, item: key.slice('burrwood_'.length), name, kind, directions, source: 'forage'};
});

function createScene(world) {
    const room = point => world.map?.getSceneAt?.(point.x, point.y)?.id;
    const patches = plants.flatMap(plant => placements.filter(row => row.action === plant.action)
        .map(row => ({x: row.x, y: row.y, scene: room(row), plant})));
    const byPosition = new Map(patches.map(p => [p.x + '.' + p.y, p]));
    const byScene = new Map();
    for (const patch of patches) {
        if (!byScene.has(patch.scene)) byScene.set(patch.scene, []);
        byScene.get(patch.scene).push(patch);
    }
    const picked = new WeakMap();
    const resting = (player, patch) => (picked.get(player)?.get(patch) || 0) > Date.now();
    return {
        // The resource interaction owns the reward, cooldown and persistence.
        // Its published state drives both the sprite and the next gathering hint.
        event(player, type, data) {
            if (type !== 'TILE_STATE') return;
            const patch = byPosition.get(data.x + '.' + data.y);
            if (!patch || patch.plant.action !== data.action) return;
            if (!picked.has(player)) picked.set(player, new Map());
            const ready = picked.get(player);
            if (data.readyAt) ready.set(patch, data.readyAt);
            else ready.delete(patch);
        },
        forget(player) {picked.delete(player);},
        revision(player) {
            const ready = picked.get(player);
            if (!ready) return 0;
            const now = Date.now();
            for (const [site, time] of ready) if (time <= now) ready.delete(site);
            return ready.size;
        },
        nearest(player, ingredient) {
            const here = room(player);
            const priority = patch => patch.scene === here ? 0 : patch.scene === patch.plant.home ? 1 : 2;
            const distance = patch => Math.abs(patch.x - player.x) + Math.abs(patch.y - player.y);
            const site = patches.filter(p => p.plant.kind === ingredient.kind && !resting(player, p))
                .sort((a, b) => priority(a) - priority(b) || distance(a) - distance(b))[0];
            if (site) return {x: site.x, y: site.y, radius: 1};
        },
        ripe(player) {
            return (byScene.get(room(player)) || []).filter(p => !resting(player, p)).map(p => [p.x, p.y]);
        },
        packet(player) {
            if (!player) return;
            const scene = room(player);
            const sites = byScene.get(scene);
            if (!sites || scene == null) return;
            const data = {scene, plants: sites.map(p => [p.x, p.y, p.plant.column, resting(player, p) ? 1 : 0])};
            return {rendererExtensions: [{id, script: 'burrwood-forage-worker.js', data}]};
        }
    };
}

module.exports = {id, createScene, plants};
