global.Types = {};
jest.mock('../js/npc', () => class Npc {constructor(id, kind, x, y) {Object.assign(this, {id, kind, x, y});}});
const {WorldDefinitions} = require('../js/worlddefinitions');
const GameMap = require('../js/map');
const {isAvailable} = require('../js/contentavailability');
const {register} = require('./penguin-puzzle');
const map = Object.assign(Object.create(GameMap.prototype), require('../maps/world_server_duckville.json'));
const sign = {x: 148, y: 26};

function island() {
    const definitions = new WorldDefinitions();
    register(definitions);
    const npcs = {};
    const world = definitions.create({id: 'world_duckville', map, entities: {}, npcs,
        isValidPosition: () => true, addEntity: jest.fn()});
    return {world, npcs, dialogue: definitions.dialogues('duckville')[0]};
}

afterEach(() => jest.useRealTimers());

test('the walkable sign opens the puzzle beside the rink for each visitor', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-24T12:00:00Z'));
    const {world, dialogue} = island();
    const [rink] = world.packet({id: 1}).rendererExtensions;
    expect(rink).toEqual({id: 'winter-penguin-puzzle', script: 'winter-penguin-puzzle-worker.js',
        data: {sceneId: 742, x: 138, y: 24}});
    expect(world.packet({id: 2}).rendererExtensions).toEqual([rink]);
    expect(dialogue.nodes[dialogue.start].activity).toBe('penguin-ice');
    for (const y of [sign.y, sign.y + 1]) {
        expect(map.collisions).not.toContain(y * map.width + sign.x);
        expect(map.getSceneAt(sign.x, y)?.id).toBe(rink.data.sceneId);
        expect(map.staticEntities[y * map.width + sign.x + 1]).toBeUndefined();
    }
});

test.each(['2026-12-24T12:00:00Z', '2027-01-04T12:00:00Z'])('the sign and rink are available on %s', date => {
    jest.useFakeTimers().setSystemTime(new Date(date));
    const {world, dialogue, npcs} = island();
    expect(isAvailable(dialogue.availability)).toBe(true);
    expect(world.packet({}).rendererExtensions).toHaveLength(1);
    expect(Object.values(npcs)).toMatchObject([{x: sign.x, y: sign.y, behaviorState: {key: dialogue.key, interactionLabel: 'Play'}}]);
});
