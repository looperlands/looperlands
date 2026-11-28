global.Types = {};
const {WorldDefinitions} = require('../js/worlddefinitions');
const GameMap = require('../js/map');
const {register} = require('./penguin-race');
const christmas = require('../../tools/seasons/duckville.json').events.find(event => event.id === 'christmas');
const map = Object.assign(Object.create(GameMap.prototype), require('../maps/world_server_duckville.json'));
const board = christmas.actors.find(actor => actor.key === 'christmas:penguin-race');

function island(pack = christmas) {
    const definitions = new WorldDefinitions();
    register(definitions, pack);
    return {world: definitions.create({id: 'world_duckville', map}), boardDialogue: definitions.dialogues('duckville')[0]};
}

afterEach(() => jest.useRealTimers());

test('spectators can walk up beside the finish flag without standing on the course', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-24T12:00:00Z'));
    const {data: track} = island().world.packet({}).rendererExtensions[0];
    expect(board).toMatchObject({x: track.x + 10, y: track.y + 2});
    for (const y of [board.y, board.y + 1]) {
        expect(map.collisions).not.toContain(y * map.width + board.x);
        expect(map.getSceneAt(board.x, y)?.id).toBe(track.sceneId);
        expect(map.staticEntities[y * map.width + board.x + 1]).toBeUndefined();
    }
});

test('each of the eight board choices can be changed without moving another spectator’s marker', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-24T12:00:00Z'));
    const {world, boardDialogue} = island(), first = {}, second = {};
    const track = player => world.packet(player).rendererExtensions[0].data;
    const choose = (player, node, npcKey = board.key) => world.event(player, 'DIALOGUE_SELECTED', {npcKey, node});
    const rows = boardDialogue.nodes[boardDialogue.start].options.flatMap(group => boardDialogue.nodes[group.goto].options);
    expect(rows).toHaveLength(8);
    expect(track(first)).toMatchObject({sceneId: 742, x: 138, y: 24, pick: null});
    for (const [index, row] of rows.entries()) {
        expect(boardDialogue.nodes[row.goto].text).toContain(row.text);
        choose(first, row.goto);
        expect(track(first).pick).toBe(index + 1);
        expect(track(second).pick).toBeNull();
    }
    choose(first, rows[0].goto, 'christmas:pip');
    choose(first, 'bib_99');
    expect(track(first).pick).toBe(8);
    choose(second, rows[1].goto);
    world.forget(first);
    expect(track(first).pick).toBeNull();
    expect(track(second).pick).toBe(2);
});

test('the race and conversation use the island Christmas calendar and switch', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T23:59:59Z'));
    const {world, boardDialogue} = island(), player = {};
    expect(boardDialogue.availability).toEqual({...christmas.availability, enabled: true});
    expect(world.packet(player).rendererExtensions).toEqual([]);
    world.event(player, 'DIALOGUE_SELECTED', {npcKey: board.key, node: 'bib_1'});
    jest.setSystemTime(new Date('2026-12-18T00:00:00Z'));
    expect(world.packet(player).rendererExtensions[0].data.pick).toBeNull();
    expect(island({...christmas, enabled: false}).world.packet(player).rendererExtensions).toEqual([]);
    jest.setSystemTime(new Date('2026-12-29T00:00:00Z'));
    expect(world.packet(player).rendererExtensions).toEqual([]);
    expect(island({...christmas, actors: []}).boardDialogue).toBeUndefined();
});
