// Two of seven variants on each of the grass, meadow and fern floors.
// The terrain renderer uses zero-based tile IDs, one below Tiled's GIDs.
const grassTileIds = [0, 3, 7, 10, 112, 115];

function register(target) {
    target.register('burrwood', {id: 'burrwood-post', createScene: require('./burrwood-post')});
    const {questFor, villagePortraits, irisDialogue} = require('../js/quests/burrwood-bestiary');
    const map = require('../maps/world_server_burrwood.json');
    const {quests} = require('../../tools/quests/burrwood.json');
    // Loam promises the missing supplies on the very next matching kill.
    const supplies = new Map(['BURR_LOCKS', 'BURR_SHIFT', 'BURR_HUNT'].map(id => {
        const {objectives} = quests.find(quest => quest.id === id);
        const mob = objectives.find(objective => objective.eventType === 'KILL_MOB');
        const delivery = objectives.find(objective => objective.eventType === 'DELIVER_ITEM');
        return [mob.target, {id, item: delivery.target, amount: delivery.amount ?? 1}];
    }));
    target.register('burrwood', {
        id: 'loam-supplies',
        questDrop(kind, data) {
            const supply = supplies.get(kind);
            if (!supply || (data?.items?.[supply.item] ?? 0) >= supply.amount) return;
            if (data?.quests?.IN_PROGRESS?.some(quest => (quest.questKey || quest.id) === supply.id)) return supply.item;
        }
    });
    const wildlife = quests.find(quest => quest.id === 'BURR_PHOTOS');
    const sky = require('../js/quests/sky-in-pieces');
    const photoScenes = [sky, require('../js/quests/a-quiet-second')];
    const additionalBooks = [questFor(map), villagePortraits(map, wildlife), ...photoScenes.map(scene => scene.quest)];
    for (const {quest, createScene} of photoScenes) target.register('burrwood', {id: quest.photoScene, createScene});
    target.register('burrwood', {id: 'iris-photo-books', quests: additionalBooks, dialogues: [irisDialogue([wildlife, ...additionalBooks])]});
    target.register('burrwood', require('./burrwood-orchard'));
    const morning = require('../js/quests/burrwood-morning');
    target.register('burrwood', {id: 'pier-fishing', quests: [morning.quest], dialogues: [morning.dialogue],
        fishingToolLevel: morning.willowLevel,
        missingRodHint: 'Ask Bobbin in the straw hat at Stump Square pier for a free Willow Rod.'});
    target.register('burrwood', {id: 'burrwood-residents', npcBehavior: require('../npc-behaviors/burrwood-conversations'),
        dialogues: require('../js/dialogue/burrwood').dialogues});
    target.register('burrwood', {
        id: 'burrwood-grass',
        createScene(world) {
            return {
                packet() {
                    const sceneIds = world.map.scenes.filter(scene => scene.weatherExposure === 'outdoor')
                        .map(scene => scene.id);
                    const outdoors = {mapId: 'burrwood', sceneIds};
                    return {rendererExtensions: [
                        {id: 'living-grass', script: 'living-world-worker.js', data: {...outdoors, grassTileIds}},
                        {id: 'burrwood-meadow', script: 'burrwood-meadow-worker.js', data: outdoors},
                        {id: 'burrwood-sunlit', script: 'burrwood-sunlit-worker.js', data: outdoors}
                    ]};
                }
            };
        }
    });
    target.register('burrwood', {
        id: 'burrwood-fleet-launch',
        createScene() {
            const {x, y, height} = require('../../tools/tiles/burrwood.json').placements.find(p => p.action === 'raceWalnutBoats');
            const sign = {id: 'burrwood-fleet-launch', script: 'burrwood-fleet-launch-worker.js', data: {x, y: y + height - 1}};
            return {packet: () => ({rendererExtensions: [sign]})};
        }
    });
    target.register('burrwood', {
        id: 'wren-boot',
        createScene() {
            return {packet: () => ({rendererExtensions: [{id: 'wren-boot', script: 'wren-boot-worker.js', data: {}}]})};
        }
    });
    target.register('burrwood', {
        id: 'burrwood-night',
        createScene() {
            const {crystals} = require('./burrwood-choir');
            const night = {id: 'burrwood-night', script: 'burrwood-night-worker.js', data: {crystals}};
            return {packet: () => ({rendererExtensions: [night]})};
        }
    });
    target.register('burrwood', require('./burrwood-sluice'));
    target.register('burrwood', require('./burrwood-cliff'));
    target.register('burrwood', require('./burrwood-supper'));
    target.register('burrwood', require('./burrwood-forage'));
    target.register('burrwood', require('./burrwood-kitchen'));
    target.register('burrwood', require('./burrwood-brewing'));
    target.register('burrwood', require('./burrwood-mill'));
    target.register('burrwood', require('./burrwood-bakery'));
    target.register('burrwood', require('./burrwood-stitch'));
    target.register('burrwood', require('./burrwood-choir'));
    target.register('burrwood', require('./burrwood-couriers'));
    target.register('burrwood', require('./burrwood-dormice'));
    target.register('burrwood', require('./burrwood-hints'));
    target.register('burrwood', require('./burrwood-secrets'));
    const BurrwoodHouse = require('./burrwood-house');
    target.register('burrwood', {id: 'collection-doors', createScene: world => new BurrwoodHouse(world)});
}

module.exports = {register};
