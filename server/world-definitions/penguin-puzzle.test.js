global.Types = {};
const {WorldDefinitions} = require('../js/worlddefinitions');
const GameMap = require('../js/map');
const {isAvailable} = require('../js/contentavailability');
const {register} = require('./penguin-puzzle');
const christmas = require('../../tools/seasons/duckville.json').events.find(event => event.id === 'christmas');
const map = Object.assign(Object.create(GameMap.prototype), require('../maps/world_server_duckville.json'));
const sign = christmas.actors.find(actor => actor.key === 'christmas:penguin-ice');

function island(pack = christmas) {
    const definitions = new WorldDefinitions();
    register(definitions, pack);
    return {world: definitions.create({id: 'world_duckville', map}), dialogue: definitions.dialogues('duckville')[0]};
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

test('the Christmas window and event switch gate the sign interaction and rink together', () => {
    jest.useFakeTimers();
    const {world, dialogue} = island();
    for (const [date, open] of [
        ['2026-12-17T23:59:59Z', false], ['2026-12-18T00:00:00Z', true],
        ['2026-12-28T23:59:59Z', true], ['2026-12-29T00:00:00Z', false]
    ]) {
        jest.setSystemTime(new Date(date));
        expect(isAvailable(dialogue.availability)).toBe(open);
        expect(world.packet({}).rendererExtensions.length > 0).toBe(open);
    }
    jest.setSystemTime(new Date('2026-12-24T12:00:00Z'));
    const disabled = island({...christmas, enabled: false});
    expect(disabled.world.packet({}).rendererExtensions).toEqual([]);
    expect(isAvailable(disabled.dialogue.availability)).toBe(false);
    expect(island({...christmas, actors: []}).dialogue).toBeUndefined();
});
