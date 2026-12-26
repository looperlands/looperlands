// The legacy message classes use arguments.callee outside strict mode.
jest.mock('../js/lib/class', () => {
    const exports = {};
    require('vm').runInNewContext(require('fs').readFileSync(require.resolve('../js/lib/class'), 'utf8'), {exports});
    return exports;
});
global.Types = {};
const Types = require('../../shared/js/gametypes');
const ServerMap = require('../js/map');
const {placements} = require('../js/localnpcbuilder');
const {NpcBehavior} = require('../js/npcbehavior');
const {NpcMemory} = require('../js/npcmemory');
const {WorldDefinitions} = require('../js/worlddefinitions');
const floor = require('../maps/world_server_relayfactory.json');
const {createShift, echoPlates} = require('./relay-shift');
const {factoryGates} = require('./relay-gates');
const {dispatchPacket} = require('./relay-dispatch');
const {railPacket} = require('./relay-rail');

function playerTiles() {
    const {state} = createShift();
    const {coolant, signal, launch, replay} = dispatchPacket();
    const {ticket, whistle, switches, valves} = railPacket();
    const tiles = new Set([
        ...floor.checkpoints.map(({x, y}) => [x, y]),
        ...floor.triggers.map(({x, y}) => [x, y]),
        ...floor.doors.map(({x, y}) => [x, y]),
        ...floor.doors.filter(d => !d.tmap).map(({tx, ty}) => [tx, ty]),
        ...echoPlates, ...state.controls.mirrors, ...state.controls.rocker,
        ...coolant.pads, ...signal.pads, coolant.reset, signal.reset, launch, replay,
        ticket, whistle, ...switches, ...valves,
        [32, 85], [19, 85], [48, 86], [69, 86], [82, 83], [86, 83], [90, 83],
        [80, 108], [86, 108], [92, 108], [54, 115], [62, 115]
    ].map(String));
    // Both push grids and every shutter, even when the shift opens the way.
    for (const [x, y, w, h] of [[49, 80, 11, 7], [70, 80, 10, 7], ...factoryGates(state)]) {
        for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) tiles.add(i + ',' + j);
    }
    return tiles;
}

function observeShift() {
    const registry = new WorldDefinitions();
    require('./relay-factory').register(registry);
    const config = registry.behavior('relayfactory');
    const map = Object.create(ServerMap.prototype);
    map.initMap(floor);
    map.generateCollisionGrid();
    const npcs = Object.fromEntries(placements(floor).map(({kind, x, y}) => {
        const id = Number('8' + x + y);
        return [id, {id, type: 'npc', kind: Types.getKindFromString(kind), x, y, visited: new Set([x + ',' + y])}];
    }));
    const player = {id: 1, type: 'player', nftId: 'visitor', ...map.startingAreas[0].getRandomPosition(),
        hasEnteredGame: true, isBot: () => false};
    let now = 1000000;
    const chat = [];
    const world = {id: 'world_relayfactory', map, npcs, entities: {...npcs, 1: player}, players: {1: player},
        server: {cache: new Map()}, pushToAdjacentGroups() {},
        pushToPlayer(_, message) {
            const [type, id, text, flags] = message.serialize();
            if (type === Types.Messages.CHAT && flags?.ambient) chat.push({npc: npcs[id].behaviorState.key, text});
        },
        moveNpc(npc, x, y) {
            expect(behavior.occupied({x, y}, npc)).toBe(false);
            npc.visited.add(x + ',' + y);
            Object.assign(npc, {x, y});
        }};
    const behavior = new NpcBehavior(world, config, new NpcMemory(), () => now, () => 0);
    for (const end = now + 180000; now < end; now += 200) behavior.tick();
    world.npcBehavior = behavior;
    return {behavior, config, player, chat, world, registry};
}

test('the exported crew walks the factory while a player waits at the entrance, keeping puzzle tiles clear', () => {
    const {behavior, config} = observeShift();
    expect(config.enabled).toBe(true);
    expect(behavior.routines.size).toBe(config.npcs.length);
    expect(placements(floor)).toHaveLength(config.npcs.length);
    const reserved = playerTiles();
    for (const [key, {npc, definition}] of behavior.routines) {
        expect(behavior.walkable(definition.origin)).toBe(true);
        expect(npc.visited.size).toBeGreaterThan(1);
        const {x, y, width, height} = definition.area;
        // A detour around another player can take any tile in this work area.
        const conflicts = [];
        for (let i = x; i < x + width; i++) for (let j = y; j < y + height; j++) {
            if (reserved.has(i + ',' + j)) conflicts.push([key, i, j]);
        }
        expect(conflicts).toEqual([]);
        const missing = definition.route.filter(({x, y}) => !npc.visited.has(x + ',' + y));
        expect(missing.map(({x, y}) => [key, x, y])).toEqual([]);
        expect([...npc.visited].filter(tile => reserved.has(tile)).map(tile => key + ' at ' + tile)).toEqual([]);
    }
});

test('a player following the mail route can ask a local operator for directions to Last Stop', () => {
    const {behavior, player} = observeShift();
    const {npc} = behavior.routines.get('relay-mica');
    Object.assign(player, {x: npc.x, y: npc.y - 1});
    const talk = () => behavior.interact(player, npc.kind, npc.id).text;
    expect([talk(), talk(), talk()]).toContainEqual(expect.stringMatching(/Last Stop.*south stairs.*Dead Letters/));
    const {npc: clerk} = behavior.routines.get('relay-punch');
    expect(clerk.behaviorState.interactionLabel).toBe('Talk to Punch');
    expect(behavior.interact(player, clerk.kind, clerk.id)).toBeNull();
});

test('a new arrival can overhear a complete exchange and talk to Alice', () => {
    const {config, behavior, chat, player} = observeShift();
    const exchange = config.conversations.find(({steps}) =>
        ['relay-alice', 'relay-zip'].every(key => steps.some(step => step.npc === key)));
    expect(exchange).toBeDefined();
    expect(chat).toEqual(expect.arrayContaining(exchange.steps));
    const {npc} = behavior.routines.get('relay-alice');
    expect(npc.behaviorState.interactionLabel).toBe('Talk to Alice');
    Object.assign(player, {x: npc.x, y: npc.y + 1});
    expect(behavior.interact(player, npc.kind, npc.id)).toMatchObject({text: expect.stringMatching(/\S/)});
    expect(npc.behaviorState.activity).toBe('talking');
});

test('extending the span prompts one local call from the tender, even with multiple players', () => {
    const {world, player, registry} = observeShift();
    const scene = registry.create(world);
    const spectator = {...player, id: 2};
    world.players[2] = spectator;
    Object.assign(player, {x: 52, y: 83});
    const latch = world.npcBehavior.routines.get('relay-latch').npc;
    const calls = [];
    world.sendNotifications = jest.fn();
    world.pushToPlayer = (recipient, message) => {
        const [type, id] = message.serialize();
        if (type === Types.Messages.CHAT && id === latch.id) calls.push(recipient.id);
    };
    scene.tick();
    for (player.x = 53; player.x <= 59; player.x++) scene.tick();
    scene.tick();
    expect(scene.get('relay-factory').signal('bridge')).toBe(true);
    expect(calls).toEqual([player.id]);
});
