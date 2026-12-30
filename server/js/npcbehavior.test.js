const fs = require('fs');
const os = require('os');
const path = require('path');
// The legacy inheritance helper relies on sloppy-mode arguments.callee.
// Load its real source without Babel's strict-mode wrapper.
jest.mock('./lib/class', () => {
    const exports = {};
    require('vm').runInNewContext(require('fs').readFileSync(require.resolve('./lib/class'), 'utf8'), {exports});
    return exports;
});
global.Types = {};
const Types = require('../../shared/js/gametypes');
require('../world-definitions').register();
const {NpcBehavior, validateConfig, loadConfig} = require('./npcbehavior');
const {NpcMemory} = require('./npcmemory');
const {WorldScenes} = require('./worlddefinitions');

function setup(options = {}) {
    let time = 1000000;
    const definitions = options.npcs || [{key: 'watch', kind: 'guard', label: 'Watch', preset: 'patrol',
        origin: {x: 2, y: 2}, area: {x: 1, y: 1, width: 18, height: 18}, stepMs: 500,
        route: [{x: 5, y: 2, waitSeconds: 3, activity: 'watching'}],
        questIds: ['HELP'], lines: {greeting: ['Hello'], return: ['Welcome back'], talk: ['On patrol'],
            kill: ['Well fought'], quest: ['Thanks for helping']}}];
    const npcs = Object.fromEntries(definitions.map((definition, index) => [index + 100, {
        id: index + 100, type: 'npc', kind: Types.getKindFromString(definition.kind), ...definition.origin, group: '0-0',
        getState() { return [this.id, this.kind, this.x, this.y, false, this.behaviorState]; }
    }]));
    const player = {id: 1, nftId: 'avatar-one', sessionId: 'session-one', x: 12, y: 12, hasEnteredGame: true,
        isBot: () => false};
    const blocked = new Set();
    const session = {gameData: {quests: {}}};
    const world = {id: 'world_test', npcs, entities: {...npcs, 1: player}, players: {1: player},
        server: {cache: {get: () => session}},
        map: options.map || {isOutOfBounds: (x, y) => x < 1 || y < 1 || x > 19 || y > 19,
            isColliding: (x, y) => blocked.has(x + ',' + y), doors: [],
            getSceneAt: () => ({name: 'Town'})},
        pushToPlayer: jest.fn(), pushToAdjacentGroups: jest.fn(), pushToGroup: jest.fn(),
        moveNpc: jest.fn((npc, x, y) => { npc.x = x; npc.y = y; })};
    const memory = options.memory || new NpcMemory();
    const controller = new NpcBehavior(world, {enabled: true, npcs: definitions, speech: options.speech, conversations: options.conversations || [],
        ambience: {scene: 'Town', cycleSeconds: 180, nightOpacity: 0.12, particles: 'fireflies', particleCount: 12}}, memory, () => time);
    world.npcBehavior = controller;
    world.scenes = new WorldScenes([]);
    return {controller, world, player, blocked, session, memory, npc: npcs[100],
        advance: milliseconds => {
            time += milliseconds;
            controller.tick();
            world.scenes.tick();
            world.scenes.sync(world, time);
        }};
}

const chatTexts = world => world.pushToPlayer.mock.calls.map(([, message]) => message.serialize())
    .filter(message => message[0] === Types.Messages.CHAT).map(message => message[2]);

test('residents leave the entry, the hall approach and Bobbin’s fishing pier free', () => {
    const {npcs} = require('../npc-behaviors/burrwood.json');
    const stops = npcs.flatMap(npc => [...npc.route, ...npc.schedule.phases.flatMap(phase => phase.route)]);
    expect(stops.filter(({x, y}) => x >= 77 && x <= 94 && y >= 116 && y <= 122)).toEqual([]);
});

test.each([
    [7, 34, 121, 'fenn'], [12, 108, 120, 'purl'], [16, 132, 119, 'tansy'], [19, 71, 120, 'fenn'],
    [20, 42, 756, 'purl'], [21, 42, 756, 'fenn'],
    [12, 81, 69, 'moss'], [12, 90, 223, 'flit'], [16, 95, 320, 'wick'], [16, 84, 547, 'kip']
])('Burrwood neighbours meet at hour %i near %i,%i starting with %s', (hour, x, y, speaker) => {
        const {npcs, conversations} = require('../npc-behaviors/burrwood.json');
        const map = require('../maps/world_server_burrwood.json');
        const blocked = new Set(map.collisions);
        const {world, player, controller, advance, session} = setup({npcs, conversations, map: {
            doors: map.doors, getSceneAt: () => ({name: 'Stump Square'}),
            isColliding: (x, y) => blocked.has(y * map.width + x),
            isOutOfBounds: (x, y) => x < 1 || y < 1 || x >= map.width || y >= map.height
        }});
        controller.worldTime = () => hour / 24 * 3600000;
        Object.assign(player, {x, y});
        for (let second = 0; second < 180; second++) advance(1000);
        expect(world.moveNpc).toHaveBeenCalled();
        const scene = conversations.find(({hours, steps}) => hours[0] <= hour && hour < hours[1] &&
            steps[0].npc === 'burrwood-' + speaker);
        expect(chatTexts(world)).toEqual(expect.arrayContaining(scene.steps.map(s => s.text)));
        expect(session.gameData.quests).toEqual({});
    });

test('invited guests can enter around a player on the doorstep, but never through a blocked door', () => {
    const {npcs} = require('../npc-behaviors/burrwood.json');
    const map = require('../maps/world_server_burrwood.json');
    const walls = new Set(map.collisions);
    const {phaseAt} = require('./npcschedule');
    const supper = 21 / 24 * 3600000;
    const guests = npcs.filter(npc => phaseAt(npc.schedule, supper).location === 'long-table');
    const {player, controller, world, advance} = setup({npcs: guests, map: {
        doors: map.doors, isColliding: (x, y) => walls.has(y * map.width + x),
        isOutOfBounds: (x, y) => x < 1 || y < 1 || x >= map.width || y >= map.height
    }});
    controller.worldTime = () => supper;
    Object.assign(player, {type: 'player', x: 74, y: 116});
    const tick = seconds => {for (let i = 0; i < seconds * 5; i++) advance(200);};
    const visitors = [...controller.routines.values()];
    expect(visitors).toHaveLength(3);
    const door = 115 * map.width + 74;
    walls.add(door);
    tick(50);
    expect(visitors.every(v => v.schedule.room === 'outside')).toBe(true);
    walls.delete(door);
    world.entities[2] = {id: 2, type: 'npc', x: 74, y: 115};
    tick(10);
    expect(visitors.every(v => v.schedule.room === 'outside')).toBe(true);
    delete world.entities[2];
    tick(80);
    expect(visitors.every(v => v.schedule.room === 'long-table')).toBe(true);
    for (const {npc} of visitors) {
        const moves = world.moveNpc.mock.calls.filter(([actor]) => actor === npc);
        expect(moves.some(([, x, y]) => x === 74 && y === 116)).toBe(false);
        const crossing = moves.findIndex(([, , , teleport]) => teleport);
        expect(crossing).toBeGreaterThan(0);
        const [, x, y] = moves[crossing - 1];
        expect(Math.abs(x - 74) + Math.abs(y - 116)).toBe(1);
        const [, tx, ty] = moves[crossing];
        expect(Math.abs(tx - 43) + Math.abs(ty - 767)).toBeLessThanOrEqual(1);
        expect(walls.has(ty * map.width + tx)).toBe(false);
    }
});

test('the bakery admits a visitor through matching public landings only', () => {
    const {npcs} = require('../npc-behaviors/burrwood.json');
    const map = require('../maps/world_server_burrwood.json');
    const walls = new Set(map.collisions);
    const visitor = npcs.find(npc => npc.schedule.buildings.some(b => b.key === 'bakery'));
    const {controller, world, advance} = setup({npcs: [structuredClone(visitor)], map: {
        doors: structuredClone(map.doors), isColliding: (x, y) => walls.has(y * map.width + x),
        isOutOfBounds: (x, y) => x < 1 || y < 1 || x >= map.width || y >= map.height
    }});
    const visit = visitor.schedule.phases.find(p => p.location === 'bakery');
    controller.worldTime = () => visit.at / 24 * 3600000;
    for (let i = 0; i < 180; i++) advance(1000);
    const guest = controller.routines.get(visitor.key);
    expect(guest.schedule.room).toBe('bakery');
    expect(world.moveNpc).toHaveBeenCalledWith(guest.npc, 142, 445, true);
    controller.worldTime = () => 0;
    for (let i = 0; i < 180; i++) advance(1000);
    expect(world.moveNpc).toHaveBeenCalledWith(guest.npc, 98, 116, true);

    const {NpcSchedule} = require('./npcschedule');
    const door = world.map.doors.find(d => d.x === 98 && d.y === 115);
    door.tquest = 'private';
    expect(() => new NpcSchedule(controller, guest)).toThrow(/public return door/);
    delete door.tquest;
    door.ty--;
    expect(() => new NpcSchedule(controller, guest)).toThrow(/public return door/);
});

test('supper guests respond on the map, then return to their outside routines', () => {
    const {npcs} = require('../npc-behaviors/burrwood.json');
    const map = require('../maps/world_server_burrwood.json');
    const walls = new Set(map.collisions);
    const {player, controller, world, advance, session} = setup({
        npcs: npcs.filter(npc => npc.key === 'burrwood-tansy'),
        map: {
            doors: map.doors, isColliding: (x, y) => walls.has(y * map.width + x),
            isOutOfBounds: (x, y) => x < 1 || y < 1 || x >= map.width || y >= map.height
        }
    });
    let hour = 20;
    controller.worldTime = () => hour / 24 * 3600000;
    const visitor = controller.routines.get('burrwood-tansy');
    world.map.getSceneAt = (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
    const supper = require('../world-definitions/burrwood-supper').createScene(world);
    const guest = {x: 43, y: 765};
    const served = () => supper.packet(guest).rendererExtensions[0].data.servedAt;
    expect(supper.packet({x: 74, y: 116})).toBeUndefined();
    const step = () => {advance(1000); supper.tick();};
    // Keep the doorway occupied. Arrivals must find a clear adjacent landing.
    Object.assign(player, {type: 'player', x: 43, y: 767});
    for (let i = 0; i < 120 && visitor.schedule.room === 'outside'; i++) step();
    expect(served()).toBeNull();
    expect(visitor.schedule.room).toBe('long-table');
    expect(world.moveNpc).not.toHaveBeenCalledWith(visitor.npc, 43, 767, true);
    for (let i = 0; i < 100 && served() === null; i++) step();
    expect(served()).toBe(controller.worldTime());
    const first = supper.packet(guest);
    hour = 21;
    for (let i = 0; i < 20; i++) step();
    expect(supper.packet(player)).toEqual(first);
    Object.assign(player, {x: visitor.npc.x, y: visitor.npc.y - 1});
    controller.hear(player, 'Any tea left?');
    expect(visitor.schedule.visitLines().food).toContain(chatTexts(world).at(-1));
    expect(controller.interact(player, visitor.npc.kind, visitor.npc.id)).toMatchObject({inWorld: true, text: expect.any(String)});
    expect(session.gameData.quests).toEqual({});
    const seat = {x: visitor.npc.x, y: visitor.npc.y};
    hour = 22;
    // The change of shift must wait for the last reader, even beyond the initial pause.
    for (let i = 0; i < 8; i++) {
        controller.listen(player, visitor.npc.id);
        for (let j = 0; j < 4; j++) step();
        expect(visitor.npc).toMatchObject(seat);
        expect(visitor.schedule.room).toBe('long-table');
    }
    controller.listen(player, visitor.npc.id, false);
    for (let i = 0; i < 120; i++) step();
    expect(served()).toBeNull();
    expect(visitor.schedule.room).toBe('outside');
    expect(visitor.schedule.visitLines()).toBeUndefined();
    expect(world.moveNpc).toHaveBeenCalledWith(visitor.npc, 74, 116, true);
});

test('one world controller moves one tile per interval with two connected players', () => {
    const {controller, world, advance, npc, player} = setup();
    world.players[2] = {...player, id: 2, nftId: 'avatar-two'};
    world.entities[2] = world.players[2];
    advance(2000);
    expect(world.moveNpc).toHaveBeenCalledTimes(1);
    expect({x: npc.x, y: npc.y}).toEqual({x: 3, y: 2});
    controller.tick();
    expect(world.moveNpc).toHaveBeenCalledTimes(1);
    advance(500);
    expect({x: npc.x, y: npc.y}).toEqual({x: 4, y: 2});
});

test('Burrwood wildlife starts moving from nearby without leaving its narrow path', () => {
    const petal = require('../../tools/npcs/burrwood.json').npcs.find(npc => npc.kind === 'burrwood_petal');
    const {npc, player, advance, world} = setup({npcs: [petal], map: {
        isOutOfBounds: () => false, isColliding: () => false, doors: []
    }});
    Object.assign(player, {type: 'player', x: 103, y: 114});
    advance(2000);
    expect(world.moveNpc).not.toHaveBeenCalled();
    player.y = 113;
    advance(500);
    expect(npc).toMatchObject({x: 102, y: 107});
    advance(500);
    Object.assign(player, {x: 104, y: 107});
    advance(4000);
    expect(world.moveNpc).toHaveBeenCalledTimes(1);
    player.y = 109;
    advance(2000);
    expect(npc).toMatchObject({x: 103, y: 107});
});

test('a cutscene actor keeps walking while its audience is outside the routine area', () => {
    const {controller, world, player, advance} = setup();
    player.x = 30; player.y = 30;
    advance(2000);
    expect(world.moveNpc).not.toHaveBeenCalled();
    controller.routines.get('watch').sceneOwner = {player};
    advance(500);
    expect(world.moveNpc).toHaveBeenCalledTimes(1);
});

test('a cutscene follows a real NPC route and starts the next step after its final tile finishes', () => {
    const {SequenceDirector} = require('./scriptedsequence');
    const S = require('../../shared/js/scriptedsequences');
    const h = setup(), packets = [];
    h.player.x = 30; h.player.y = 30;
    h.player.connection = {_connection: {emit: (event, packet) => packets.push(packet), on() {}, off() {}}};
    const definition = {...S.create('follow'), steps: [
        {type: 'move', actor: 'watch', x: 4, y: 2, seconds: 5},
        {type: 'caption', text: 'Arrived', seconds: 1}
    ]};
    const director = new SequenceDirector(h.world, [definition], h.controller.now);
    director.tick();
    expect(packets.at(-1).step).toMatchObject({type: 'move', actorId: h.npc.id});
    const advance = milliseconds => {h.advance(milliseconds); director.tick();};
    advance(200);
    expect(packets.at(-1)).toMatchObject({type: 'actor_move', x: 3, y: 2});
    advance(500);
    expect(h.npc.x).toBe(4);
    expect(packets.some(packet => packet.type === 'move_complete')).toBe(false);
    advance(400);
    expect(packets.some(packet => packet.step?.type === 'caption')).toBe(false);
    advance(100);
    expect(packets.at(-1)).toMatchObject({type: 'move_complete', x: 4, y: 2});
    advance(200);
    expect(packets.at(-1).step).toMatchObject({type: 'caption', text: 'Arrived'});
});

test('routes avoid walls, doors and occupied tiles', () => {
    const {controller, world, blocked, npc} = setup();
    blocked.add('3,2');
    world.map.doors = [{x: 2, y: 1}];
    world.entities[7] = {id: 7, type: 'player', x: 3, y: 3};
    const route = controller.findPath(controller.routines.get('watch'), {x: 5, y: 2});
    expect(route.length).toBeGreaterThan(3);
    expect(route).not.toContainEqual({x: 3, y: 2});
    expect(route).not.toContainEqual({x: 2, y: 1});
    expect(route).not.toContainEqual({x: 3, y: 3});
    let previous = npc;
    for (const point of route) {
        expect(Math.abs(point.x - previous.x) + Math.abs(point.y - previous.y)).toBe(1);
        previous = point;
    }
});

test('interaction pauses movement and resumes without teleporting when the player leaves', () => {
    const {controller, world, player, advance, npc} = setup();
    player.x = 2; player.y = 3;
    expect(controller.interact(player, npc.kind, npc.id)).toEqual({text: 'Hello'});
    player.x = 12; player.y = 12;
    advance(19000);
    expect(world.moveNpc).not.toHaveBeenCalled();
    advance(1200);
    expect(world.moveNpc).toHaveBeenCalledTimes(1);
});

test('preserving original dialogue keeps ambient greetings and pauses the routine on every click', () => {
    const definition = {...loadConfig('main').npcs.find(npc => npc.key === 'town-tanashi'),
        origin: {x: 2, y: 2}, area: {x: 1, y: 1, width: 18, height: 18},
        route: [{x: 5, y: 2, waitSeconds: 3, activity: 'walking'}]};
    const {controller, world, player, advance, npc} = setup({npcs: [definition]});
    player.x = 2; player.y = 3;
    advance(200);
    expect(chatTexts(world)).toEqual([definition.lines.greeting[0]]);
    for (let click = 0; click < 4; click++) {
        // A null routine reply allows the existing server quest/dialogue path
        // to fall back to the client's original conversation sequence.
        expect(controller.interact(player, npc.kind, npc.id)).toBeNull();
        advance(1000);
    }
    expect(npc.behaviorState.activity).toBe('talking');
    player.x = 12; player.y = 12;
    advance(18000);
    expect(world.moveNpc).not.toHaveBeenCalled();
    advance(2000);
    expect(world.moveNpc).toHaveBeenCalledTimes(1);
    expect(() => validateConfig({enabled: true, npcs: [{...definition, preserveDialogue: 'true'}]})).toThrow();
});

test('greetings stay private, are throttled, and remember the avatar in a new session', () => {
    const {controller, world, player, advance, memory} = setup();
    player.x = 2; player.y = 3;
    advance(200);
    expect(chatTexts(world)).toEqual(['Hello']);
    advance(6000);
    expect(chatTexts(world)).toEqual(['Hello']);
    player.x = 12; player.y = 12; advance(200);
    player.x = 2; player.y = 3; advance(200);
    expect(chatTexts(world)).toEqual(['Hello']);
    const next = setup({memory});
    next.player.x = 2; next.player.y = 3;
    next.advance(200);
    expect(chatTexts(next.world)).toEqual(['Welcome back']);
    expect(controller.playerStates.size).toBe(1);
    delete world.players[1]; advance(200);
    expect(controller.playerStates.size).toBe(0);
});

test('an NPC approached during speech greets once after the speech ends', () => {
    const {controller, world, player, advance} = setup();
    controller.routines.get('watch').speechUntil = 1001000;
    player.x = 2; player.y = 3;
    advance(200); expect(chatTexts(world)).toEqual([]);
    advance(1000); expect(chatTexts(world)).toEqual(['Hello']);
});

test('three nearby NPCs share a speech cooldown while direct dialogue stays immediate', () => {
    const base = setup().controller.config.npcs[0];
    const {controller, world, player, advance} = setup({npcs: [base,
        {...base, key: 'friend', kind: 'villager', origin: {x: 4, y: 2}},
        {...base, key: 'neighbour', kind: 'villagegirl', origin: {x: 3, y: 4}}]});
    player.x = 3; player.y = 3;
    advance(200);
    expect(chatTexts(world)).toEqual(['Hello']);
    advance(6000);
    expect(chatTexts(world)).toEqual(['Hello']);
    expect(controller.interact(player, Types.Entities.VILLAGER, 101)).toEqual({text: 'Hello'});
    expect(controller.canSpeak(controller.routines.get('neighbour'), 1007000)).toBe(false);
    expect(controller.canSpeak(controller.routines.get('neighbour'), 1030000)).toBe(true);
});

test('NPC conversations take priority over overlapping player greetings', () => {
    const base = setup().controller.config.npcs[0];
    const {controller, world, player, advance} = setup({npcs: [base,
        {...base, key: 'friend', kind: 'villager', origin: {x: 4, y: 2}}],
        conversations: [{cooldownSeconds: 60, steps: [{npc: 'watch', text: 'Hello friend'}, {npc: 'friend', text: 'Hello watch'}]}]});
    player.x = 3; player.y = 3;
    controller.nextConversation = 1000000;
    advance(200); advance(200); advance(6000);
    expect(chatTexts(world)).toEqual(['Hello friend', 'Hello watch']);
});

test('quest recognition is persistent even if completion happens away from the NPC', () => {
    const memory = new NpcMemory();
    const {controller, player} = setup({memory});
    controller.react('quest', player, {quest: {id: 'UNRELATED'}});
    expect(memory.has('test', 'watch', player, 'helped')).toBe(false);
    controller.react('quest', player, {quest: {id: 'HELP'}});
    const next = setup({memory});
    next.player.x = 2; next.player.y = 3;
    expect(next.controller.interact(next.player, next.npc.kind, next.npc.id)).toEqual({text: 'Thanks for helping'});
});

test('combat reactions are local, throttled and do not overwrite a conversation', () => {
    const {controller, world, player, advance, npc} = setup();
    const mob = {kind: Types.Entities.RAT, x: 3, y: 2};
    player.x = 10; player.y = 2;
    controller.react('kill', player, {mob});
    controller.react('kill', player, {mob});
    expect(chatTexts(world)).toEqual(['Well fought']);
    player.x = 2; player.y = 3;
    controller.interact(player, npc.kind, npc.id);
    controller.react('kill', player, {mob});
    expect(chatTexts(world)).toEqual(['Well fought']);
    player.x = 18; player.y = 18;
    advance(31000);
    controller.react('kill', player, {mob});
    expect(chatTexts(world)).toEqual(['Well fought']);
});

test('idle worlds do not move NPCs and Forest keeps the world clock without Town fireflies', () => {
    const {world, advance, player} = setup();
    world.map.getSceneAt = () => ({name: 'Forest'});
    player.x = 19; player.y = 19;
    advance(2000);
    const messages = world.pushToPlayer.mock.calls.map(([, message]) => message.serialize());
    expect(messages).toContainEqual([Types.Messages.WORLD_AMBIENCE, expect.objectContaining({epoch: 0, cycleSeconds: 180, nightOpacity: 0.12, particles: 'none'})]);
    delete world.players[1];
    const moves = world.moveNpc.mock.calls.length;
    advance(5000);
    expect(world.moveNpc).toHaveBeenCalledTimes(moves);
});

test('duplicate NPC kinds are selected by entity identity and distant requests do not pause them', () => {
    const base = setup().controller.config.npcs[0];
    const {controller, player, npc} = setup({npcs: [base, {...base, key: 'other-watch', origin: {x: 4, y: 2}}]});
    player.x = 2; player.y = 3;
    controller.interact(player, npc.kind, 101);
    expect(controller.routines.get('watch').pauseUntil).toBe(0);
    expect(controller.routines.get('other-watch').pauseUntil).toBeGreaterThan(0);
    player.x = 18; player.y = 18;
    expect(controller.interact(player, npc.kind, npc.id)).toBeNull();
});

test('conversation steps run once for both nearby players', () => {
    const base = setup().controller.config.npcs[0];
    const {controller, world, player, advance} = setup({npcs: [base,
        {...base, key: 'friend', kind: 'villager', origin: {x: 4, y: 2}}],
        conversations: [{cooldownSeconds: 60, steps: [{npc: 'watch', text: 'Hello friend'}, {npc: 'friend', text: 'Hello watch'}]}]});
    player.x = 10; player.y = 3;
    world.players[2] = {...player, id: 2, nftId: 'avatar-two'};
    controller.nextConversation = 1000000;
    advance(200); advance(200);
    expect(chatTexts(world).filter(text => text === 'Hello friend')).toHaveLength(2);
    advance(6000);
    expect(chatTexts(world).filter(text => text === 'Hello watch')).toHaveLength(2);
});

test('recognition survives loading the store from disk and keeps raw identity out of the file', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'npc-memory-test-'));
    const filename = path.join(directory, 'memory.json');
    try {
        const player = {nftId: 'avatar-one'};
        new NpcMemory(filename).remember('main', 'watch', player, 'met');
        expect(new NpcMemory(filename).has('main', 'watch', player, 'met')).toBe(true);
        expect(fs.readFileSync(filename, 'utf8')).not.toContain('avatar-one');
        fs.writeFileSync(filename, '{broken');
        expect(() => new NpcMemory(filename)).toThrow();
        expect(fs.readFileSync(filename, 'utf8')).toBe('{broken');
    } finally { fs.rmSync(directory, {recursive: true, force: true}); }
});

test('failed memory writes leave the in-memory recognition unchanged', () => {
    const memory = new NpcMemory();
    memory.filename = '/does-not-exist/npc-memory.json';
    const player = {nftId: 'avatar-one'};
    expect(() => memory.remember('main', 'watch', player, 'met')).toThrow();
    expect(memory.has('main', 'watch', player, 'met')).toBe(false);
});

test('memory write failures do not stop a world tick or player interaction', () => {
    const memory = new NpcMemory();
    memory.remember = () => { throw new Error('Disk unavailable'); };
    const {world, controller, advance, player, npc} = setup({memory});
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
        player.x = 2; player.y = 3;
        expect(() => advance(200)).not.toThrow();
        expect(chatTexts(world)).toEqual(['Hello']);
        expect(() => controller.interact(player, npc.kind, npc.id)).not.toThrow();
        expect(error).toHaveBeenCalledTimes(1);
    } finally { error.mockRestore(); }
});

test('an authored conversation yields when a player talks to either participant', () => {
    const base = setup().controller.config.npcs[0];
    const {controller, world, player, advance} = setup({npcs: [base,
        {...base, key: 'friend', kind: 'villager', origin: {x: 4, y: 2}}],
        conversations: [{cooldownSeconds: 60, steps: [{npc: 'watch', text: 'First line'}, {npc: 'friend', text: 'Second line'}]}]});
    player.x = 10; player.y = 3;
    controller.nextConversation = 1000000;
    advance(200); advance(200);
    player.x = 2; player.y = 3;
    controller.interact(player, Types.Entities.GUARD, 100);
    advance(6000);
    expect(controller.conversation).toBeNull();
    expect(chatTexts(world)).not.toContain('Second line');
});

test('route-only NPCs preserve legacy dialogue instead of returning null text', () => {
    const base = setup().controller.config.npcs[0];
    const {controller, player, npc} = setup({npcs: [{...base, lines: {}}]});
    player.x = 2; player.y = 3;
    expect(controller.interact(player, npc.kind, npc.id)).toBeNull();
});

test('ambient reactions use quest and choice memory, survive a new session, and stay personal', () => {
    const base = setup().controller.config.npcs[0];
    const definition = {...base, reactions: [{when: {questCompleted: 'PICNIC', choice: 'quiet'},
        lines: {return: ['I remember your quiet picnic invitation.']}}]};
    const {controller, session, player, memory} = setup({npcs: [definition]});
    session.gameData = {quests: {COMPLETED: [{questKey: 'PICNIC'}]}, choices: ['quiet']};
    expect(controller.line(controller.routines.get('watch'), 'return', player)).toContain('quiet picnic');
    const returning = setup({npcs: [definition], memory});
    expect(returning.controller.line(returning.controller.routines.get('watch'), 'return', returning.player)).toContain('quiet picnic');
    const stranger = {...returning.player, nftId: 'avatar-other'};
    expect(returning.controller.line(returning.controller.routines.get('watch'), 'return', stranger)).toBe('Welcome back');
    expect(() => validateConfig({enabled: true, npcs: [{...definition,
        reactions: [{when: {invented: 'condition'}, lines: {return: ['Invalid']}}]}]})).toThrow();
});

test('pilot configuration is valid and rejects duplicate keys, invalid routes and markup', () => {
    const config = loadConfig('main');
    expect(config.npcs).toHaveLength(4);
    expect(() => validateConfig({...config, npcs: [config.npcs[0], config.npcs[0]]})).toThrow();
    expect(() => validateConfig({...config, npcs: [{...config.npcs[0], stepMs: 10}]})).toThrow();
    expect(() => validateConfig({...config, npcs: [{...config.npcs[0], interactionLabel: '<b>Talk</b>'}]})).toThrow();
    for (const activationMargin of [-1, 0.5, '6']) {
        expect(() => validateConfig({...config, npcs: [{...config.npcs[0], activationMargin}]})).toThrow();
    }
    expect(() => validateConfig({...config, npcs: [{...config.npcs[0], lines: {greeting: ['<script>']}}]})).toThrow();
});

test('all pilot routes are connected on the actual map and avoid doors', async () => {
    const ServerMap = require('./map');
    const map = await new Promise(resolve => {
        const loaded = new ServerMap(path.join(__dirname, '../maps/world_server_main.json'));
        loaded.ready(() => resolve(loaded));
    });
    map.generateCollisionGrid();
    const config = loadConfig('main');
    const npcs = Object.fromEntries(config.npcs.map((definition, index) => [index + 100, {
        id: index + 100, type: 'npc', kind: Types.getKindFromString(definition.kind), ...definition.origin
    }]));
    const controller = new NpcBehavior({id: 'world_main', map, npcs, entities: npcs}, config, new NpcMemory());
    expect(controller.routines.size).toBe(4);
    for (const routine of controller.routines.values()) {
        for (const waypoint of routine.definition.route) {
            const route = controller.findPath(routine, waypoint);
            expect(route.length).toBeGreaterThan(0);
            expect(route.at(-1)).toEqual({x: waypoint.x, y: waypoint.y});
            Object.assign(routine.npc, waypoint);
        }
    }
});


test('Town and Forest retain the same clock and tint in a world with the picnic controller', () => {
    const {world, player, advance} = setup();
    const packet = jest.fn(() => ({story: {goal: 'Preparing'}}));
    world.scenes = new WorldScenes([{id: 'picnic', scene: {packet}}]);
    advance(200);
    const town = world.pushToPlayer.mock.calls.map(([, message]) => message.serialize()).find(packet => packet[0] === Types.Messages.WORLD_AMBIENCE)[1];
    world.pushToPlayer.mockClear();
    world.map.getSceneAt = () => ({name: 'Forest'}); player.y = 8;
    advance(20);
    expect(packet).toHaveBeenCalledTimes(1);
    advance(180);
    const forest = world.pushToPlayer.mock.calls.map(([, message]) => message.serialize()).find(packet => packet[0] === Types.Messages.WORLD_AMBIENCE)[1];
    expect(forest.nightOpacity).toBe(town.nightOpacity);
    expect(forest.epoch).toBe(town.epoch);
    expect(forest.cycleSeconds).toBe(town.cycleSeconds);
    expect(forest.serverTime - town.serverTime).toBe(200);
    expect(town.particles).toBe('fireflies');
    expect(forest.particles).toBe('none');
    world.pushToPlayer.mockClear(); advance(200);
    expect(world.pushToPlayer).not.toHaveBeenCalled();
    expect(forest).toMatchObject({effects: [], story: {goal: 'Preparing'}});
});

test('a tile step updates a gate between NPC ticks in a single combined packet', () => {
    const {world, player, advance} = setup();
    world.players[2] = {...player, id: 2, isBot: () => true};
    world.players[3] = {...player, id: 3, hasEnteredGame: false};
    let open;
    world.scenes = new WorldScenes([{id: 'gate', scene: {
        tick() { open = player.x === 13; },
        packet() { return {reportTileSteps: true, blockedSteps: open ? [] : [[13, 12, 14, 12]]}; }
    }}]);
    advance(2000);
    player.x = 13;
    advance(20);
    advance(20);
    const calls = world.pushToPlayer.mock.calls;
    expect(calls.map(([recipient]) => recipient.id)).toEqual([player.id, player.id]);
    const [closed, opened] = calls.map(([, message]) => message.serialize()[1]);
    expect(closed).toMatchObject({reportTileSteps: true, blockedSteps: [[13, 12, 14, 12]], particles: 'fireflies'});
    expect(opened).toMatchObject({reportTileSteps: true, blockedSteps: [], particles: 'fireflies'});
    expect(opened.serverTime - closed.serverTime).toBe(20);
    expect(world.moveNpc).toHaveBeenCalledTimes(1);
});

test('Pike works only at each existing outdoor stop and leaves quest dialogue in charge', () => {
    const pike = loadConfig('burrwood').npcs.find(npc => npc.key === 'burrwood-pike');
    const map = require('../maps/world_server_burrwood.json');
    const walls = new Set(map.collisions);
    const {controller, player, npc, advance, world, session} = setup({npcs: [pike], map: {
        doors: map.doors, isColliding: (x, y) => walls.has(y * map.width + x),
        isOutOfBounds: (x, y) => x < 1 || y < 1 || x >= map.width || y >= map.height
    }});
    Object.assign(player, {x: 31, y: 121});
    const stops = [[31, 117, 'idle_spanner_check', 14], [34, 116, 'idle_inspect_gear', 24], [36, 116, 'idle_pencil_mark', 16]];
    for (const [x, y, idleAnimation, seconds] of stops) {
        for (let step = 0; step < 20 && !npc.behaviorState.idleAnimation; step++) advance(600);
        expect(npc).toMatchObject({kind: 1800000018, x, y});
        expect(npc.getState().at(-1).idleAnimation).toBe(idleAnimation);
        const change = world.pushToAdjacentGroups.mock.calls.at(-1)[1].serialize();
        expect(change).toEqual([Types.Messages.NPC_STATE, npc.id, expect.objectContaining({idleAnimation})]);
        world.pushToAdjacentGroups.mockClear();
        advance(1000);
        expect(world.pushToAdjacentGroups).not.toHaveBeenCalled();

        Object.assign(player, {x: x - 1, y});
        expect(controller.interact(player, npc.kind, npc.id)).toBeNull();
        expect(controller.listen(player, npc.id)).toBe(true);
        expect(npc.behaviorState).toMatchObject({activity: 'talking', orientation: Types.Orientations.LEFT});
        expect(npc.behaviorState.idleAnimation).toBeUndefined();
        world.players[2] = {...player, id: 2, x: x + 1};
        controller.listen(world.players[2], npc.id);
        controller.listen(player, npc.id, false);
        expect(npc.behaviorState.idleAnimation).toBeUndefined();
        expect(npc.behaviorState.orientation).toBe(Types.Orientations.RIGHT);
        delete world.players[2];
        Object.assign(player, {x: 31, y: 121});
        advance(1000);
        expect(npc.behaviorState.idleAnimation).toBe(idleAnimation);
        advance((seconds - 2) * 1000);
        expect(npc.behaviorState.idleAnimation).toBeUndefined();
        expect(npc.behaviorState.activity).toBe('walking');
    }
    expect(session.gameData.quests).toEqual({});
});

test('when a reader outlasts the wait a blocked route cannot restart the previous task', () => {
    const original = setup().controller.config.npcs[0];
    const route = [{...original.origin, waitSeconds: 2, idleAnimation: 'idle_inspect_gear'}, ...original.route];
    const {controller, player, npc, advance, blocked} = setup({npcs: [{...original, route}]});
    advance(2000);
    expect(npc.behaviorState.idleAnimation).toBe('idle_inspect_gear');
    Object.assign(player, {x: 2, y: 3});
    controller.listen(player, npc.id);
    blocked.add('5,2');
    advance(3000);
    expect(npc).toMatchObject(original.origin);
    controller.listen(player, npc.id, false);
    advance(200);
    expect(npc.behaviorState.idleAnimation).toBeUndefined();
});

test('a change of shift interrupts a scheduled idle even when departure is blocked', () => {
    const original = setup().controller.config.npcs[0];
    const work = {at: 0, key: 'work', activity: 'writing', label: 'shop', location: 'outside',
        travelling: 'walking', explanation: 'I write letters.',
        route: [{...original.origin, waitSeconds: 30, idleAnimation: 'idle_pencil_mark'}]};
    const home = {...work, at: 12, key: 'home', activity: 'resting', route: original.route};
    const {controller, npc, advance, blocked} = setup({npcs: [{...original, schedule: {buildings: [], phases: [work, home]}}]});
    controller.worldTime = () => 0;
    advance(2000);
    expect(npc.behaviorState.idleAnimation).toBe('idle_pencil_mark');
    blocked.add('5,2');
    controller.worldTime = () => require('../../client/js/worldtime-worker').duration * 0.6;
    advance(200);
    expect(npc.behaviorState.schedule).toBe('home');
    expect(npc.behaviorState.idleAnimation).toBeUndefined();
});

test.each(['walk_right', 'idle_', 'idle_a.b', 'idle_' + 'a'.repeat(41), 3, null])('rejects invalid idle animation %p on regular and scheduled stops', idleAnimation => {
    const npc = structuredClone(require('../npc-behaviors/burrwood.json').npcs[0]);
    const config = {enabled: true, npcs: [npc]};
    npc.route[0].idleAnimation = idleAnimation;
    expect(() => validateConfig(config)).toThrow('Invalid NPC routine');
    delete npc.route[0].idleAnimation;
    npc.schedule.phases[0].route[0].idleAnimation = idleAnimation;
    expect(() => validateConfig(config)).toThrow('Invalid NPC schedule phase');
});

test('a renewed conversation holds an NPC for long reading and resumes after the last reader leaves', () => {
    const {controller, world, player, npc, advance} = setup();
    player.x = 2; player.y = 3;
    world.players[2] = {...player, id: 2};
    controller.interact(player, npc.kind, npc.id);
    expect(controller.listen(player, npc.id)).toBe(true);
    for (let i = 0; i < 20; i++) {advance(4000); controller.listen(player, npc.id);}
    expect(world.moveNpc).not.toHaveBeenCalled();
    expect(chatTexts(world)).toEqual([]);
    controller.listen(world.players[2], npc.id);
    controller.listen(player, npc.id, false); advance(2000);
    expect(world.moveNpc).not.toHaveBeenCalled();
    expect(npc.behaviorState.activity).toBe('talking');
    controller.listen(world.players[2], npc.id, false); advance(200); advance(6200);
    expect(world.moveNpc).toHaveBeenCalledTimes(1);
});

test.each(['expired', 'walked away', 'dead', 'disconnected', 'not entered', 'bot'])('a reader who is %s cannot keep an NPC held', reason => {
    const {controller, world, player, npc, advance} = setup();
    player.x = 2; player.y = 3;
    controller.listen(player, npc.id); advance(1000);
    if (reason === 'walked away') player.x = 18;
    if (reason === 'dead') player.isDead = true;
    if (reason === 'disconnected') delete world.players[player.id];
    if (reason === 'not entered') player.hasEnteredGame = false;
    if (reason === 'bot') player.isBot = () => true;
    advance(reason === 'expired' ? 15000 : 200);
    expect(controller.routines.get('watch').listeners.size).toBe(0);
    expect(npc.behaviorState.activity).not.toBe('talking');
});

test('distant, dead or stale readers cannot start holds, and other NPC identities are rejected', () => {
    const {controller, player, npc} = setup();
    expect(controller.listen(player, npc.id)).toBe(false);
    player.x = 2; player.y = 3;
    expect(controller.listen({...player}, npc.id)).toBe(false);
    expect(controller.listen(player, 999)).toBe(false);
    player.isDead = true; expect(controller.listen(player, npc.id)).toBe(false);
    player.isDead = false; expect(controller.listen(player, npc.id)).toBe(true);
});

test('regional exchanges happen only during their authored part of the shared day', () => {
    const base = setup().controller.config.npcs[0];
    const {controller, world, player} = setup({npcs: [base,
        {...base, key: 'friend', kind: 'villager', origin: {x: 4, y: 2}}],
        conversations: [{cooldownSeconds: 60, hours: [16, 19], steps: [{npc: 'watch', text: 'Time for a rest.'}]}]});
    player.x = 3; player.y = 3;
    controller.worldTime = () => 14 / 24 * 3600000;
    controller.nextConversation = 0; controller.tickConversation(1000000);
    expect(controller.conversation).toBeNull();
    controller.worldTime = () => 16.5 / 24 * 3600000;
    controller.nextConversation = 0; controller.tickConversation(1000000); controller.tickConversation(1000200);
    expect(chatTexts(world)).toContain('Time for a rest.');
    controller.worldTime = () => 19 / 24 * 3600000;
    controller.nextConversation = 0; controller.tickConversation(1020000);
    expect(controller.conversation).toBeNull();
});


test.each([[23, true], [1, true], [2, false], [22, true], [21, false]])('overnight conversations respect configured window at hour %s', (hour, permitted) => {
    const base = setup().controller.config.npcs[0];
    const {controller, player} = setup({npcs: [base], conversations: [{cooldownSeconds: 60, hours: [22, 2], steps: [{npc: 'watch', text: 'Night watch.'}]}]});
    player.x = 3; player.y = 3; controller.worldTime = () => hour / 24 * 3600000;
    controller.nextConversation = 0; controller.tickConversation(1000000);
    expect(Boolean(controller.conversation)).toBe(permitted);
});
test.each([[[0, 0]], [[0, 24]], [[3]], [['night', 7]]])('invalid conversation hours are rejected: %j', hours => {
    const config = setup().controller.config;
    config.conversations = [{cooldownSeconds: 60, hours, steps: [{npc: 'watch', text: 'Hello'}]}];
    expect(() => validateConfig(config)).toThrow('Invalid NPC conversation');
});

test('production areas have distinct layered effects, preserved clocks and no indoor particles', () => {
    const {controller, world, player, advance} = setup();
    controller.config.ambience = loadConfig('main').ambience;
    const scenes = require('../maps/world_server_main.json').scenes;
    const expected = {Town: ['fireflies', 'pollen'], Forest: ['leaves', 'pollen'], Desert: ['dust', 'gusts'],
        Beach: ['spray', 'sand'], 'Party beach': ['spray', 'sand'], Lavaland: ['embers', 'ash'], Graveyard: ['mist', 'fireflies']};
    for (const [name, types] of Object.entries(expected)) {
        const scene = scenes.find(scene => scene.name === name);
        world.map.getSceneAt = () => scene;
        world.pushToPlayer.mockClear(); advance(200);
        const packet = world.pushToPlayer.mock.calls.map(([, message]) => message.serialize()).find(p => p[0] === Types.Messages.WORLD_AMBIENCE)[1];
        expect(packet.effects.map(effect => effect.type)).toEqual(types);
        expect(packet.bounds).toEqual({x: scene.x * 16, y: scene.y * 16, width: scene.w * 16, height: scene.h * 16});
        expect(packet.effects.reduce((count, effect) => count + effect.count, 0)).toBeLessThanOrEqual(24);
        expect(packet.epoch).toBe(0);
        expect(packet.mode).toBe('cycle');
        expect(packet.areas).toBeUndefined();
        world.pushToPlayer.mockClear(); advance(200);
        expect(world.pushToPlayer).not.toHaveBeenCalled();
    }
    for (const scene of [scenes.find(scene => scene.name === 'Windmill'), scenes.find(scene => scene.name === 'Gauntlet'), undefined]) {
        world.map.getSceneAt = () => scene;
        expect(controller.ambienceFor(player).effects).toEqual([]);
    }
    delete controller.config.ambience;
    expect(controller.ambienceFor(player)).toBeNull();
});

test.each([
    {Forest: [{type: 'invented', count: 1}]},
    {Desert: [{type: 'dust', count: 25}]},
    {Beach: [{type: 'spray', count: 1.5}]},
    {Town: [{type: 'fireflies', count: 20}, {type: 'pollen', count: 8}]},
    {Forest: 'leaves'},
    []
])('area presets reject unsupported or excessive particle workloads: %j', areas => {
    const config = loadConfig('main'); config.ambience.areas = areas;
    expect(() => validateConfig(config)).toThrow('Invalid area ambience');
});

test('clubhouse visits cover every shift and take guests beyond the square', () => {
    const {npcs} = require('../npc-behaviors/burrwood.json');
    const {phaseAt} = require('./npcschedule');
    const guests = npcs.filter(npc => npc.schedule.buildings.some(b => b.key === 'long-table'));
    expect(guests).toHaveLength(13);
    const shifts = new Set(guests.flatMap(npc => npc.schedule.phases.map(p => p.at)));
    for (const hour of shifts) {
        const present = guests.filter(npc => phaseAt(npc.schedule, hour / 24 * 3600000).location === 'long-table');
        expect(present.length).toBeGreaterThanOrEqual(2);
    }
    for (const guest of guests) {
        const places = new Set(guest.schedule.phases.filter(p => p.key !== 'sleep').map(p => p.label));
        expect(places.size).toBeGreaterThanOrEqual(3);
    }
});

function meetingSetup(names, options = {}) {
    const config = loadConfig('burrwood');
    const chosen = names.map(name => 'burrwood-' + name);
    const npcs = chosen.map((key, index) => {
        const original = config.npcs.find(npc => npc.key === key);
        const origin = {x: 2 + index * 2, y: 2};
        return {...original, origin, area: {x: 1, y: 1, width: 150, height: 780}, schedule: undefined,
            route: [{...origin, waitSeconds: 1000}], lines: {}};
    });
    const conversations = options.scenes || config.conversations.filter(scene => scene.steps.every(step => chosen.includes(step.npc)));
    const subject = setup({npcs, conversations, speech: config.speech, map: {doors: [], isOutOfBounds: () => false, isColliding: () => false}});
    const {controller, player} = subject;
    controller.worldTime = () => 0;
    controller.nextConversation = 0;
    const actors = [...controller.routines.values()];
    for (const actor of actors) actor.nextStep = Infinity;
    Object.assign(player, {x: 3, y: 5});
    function exchange(wait = 2000) {
        subject.advance(wait);
        const [scene] = controller.meetings.active;
        expect(scene).toBeDefined();
        scene.definition.steps.forEach(() => subject.advance(6000));
        expect(controller.meetings.active.size).toBe(0);
        subject.advance(25000);
        return scene.definition;
    }
    return {...subject, actors, exchange};
}

test('the ferry rumour can pass between pairs, with no wedding talk before or after it', () => {
    const {controller, actors, exchange, advance, player, session} = meetingSetup(['purl', 'tansy', 'clove']);
    const [purl, tansy, clove] = actors;
    const stage = () => controller.meetings.stories.get('blue-tickets');
    clove.npc.x = 40;
    expect(exchange().story.at).toBe('start');
    expect(stage()).toBe('invited');
    purl.npc.x = 40;
    clove.npc.x = 6;
    expect(exchange().story.next).toBe('rumour');
    tansy.npc.x = 40;
    purl.npc.x = 2;
    expect(exchange().story.next).toBe('cleared');
    clove.npc.x = 40;
    tansy.npc.x = 4;
    expect(exchange().story.next).toBe('moored');
    advance(30000);
    expect(controller.meetings.stories.get('blue-tickets')).toBe('moored');
    expect(session.gameData.quests).toEqual({});
    expect(controller.memory.has('test', purl.definition.key, player, 'burr:tale:purl')).toBe(false);
});

test('leaving, losing sight of the other speaker or talking to one cannot finish a public story', () => {
    for (const interruption of ['walk', 'listen', 'disappear']) {
        const {controller, world, player, actors, advance} = meetingSetup(['purl', 'tansy']);
        advance(200); advance(200);
        expect(chatTexts(world)).toHaveLength(1);
        if (interruption === 'walk') player.x = 60;
        if (interruption === 'listen') controller.listen(player, actors[0].npc.id);
        if (interruption === 'disappear') delete world.entities[actors[1].npc.id];
        advance(6000);
        expect(chatTexts(world)).toHaveLength(1);
        expect(controller.meetings.active.size).toBe(0);
        expect(controller.meetings.stories.size).toBe(0);
    }
});

test('different crowds can hear simultaneous exchanges, but a pair needs a common audience', () => {
    const {world, player, actors, controller, advance} = meetingSetup(['purl', 'tansy', 'moss', 'rill']);
    actors[2].npc.x = 48;
    actors[3].npc.x = 50;
    player.x = 17; player.y = 2;
    world.players[2] = {...player, id: 2, x: -10};
    advance(2000);
    expect(controller.meetings.active.size).toBe(0);
    player.x = 3;
    world.players[2].x = 49;
    advance(2000); advance(200);
    expect(controller.meetings.active.size).toBe(2);
    expect(chatTexts(world)).toHaveLength(2);
});

test('a prop exchange needs both speakers at the actual object and does not immediately repeat', () => {
    const {actors, player, exchange} = meetingSetup(['clove', 'rye']);
    const [clove, rye] = actors;
    const tin = require('../../tools/tiles/burrwood.json').placements.find(p => p.action === 'lookPieTin');
    clove.npc.x = tin.x - 4; clove.npc.y = tin.y;
    rye.npc.x = tin.x - 8; rye.npc.y = tin.y;
    Object.assign(player, {x: tin.x, y: tin.y});
    expect(exchange().near).toBeUndefined();
    rye.npc.x = tin.x - 2;
    expect(exchange(70000).near).toMatchObject({x: tin.x, y: tin.y});
    expect(exchange(70000).near).toBeUndefined();
});

test('removing a landmark skips its exchanges and leaves other scenes available', () => {
    const {conversations} = require('../npc-behaviors/burrwood-conversations');
    const {placedFx} = require('../../tools/worlds/burrwood.json');
    const fire = placedFx.find(f => f.id === 'long-table-fire');
    const remaining = conversations.filter(({near}) => near?.x !== fire.x || near?.y !== fire.y);
    expect(remaining.length).toBeLessThan(conversations.length);
    jest.isolateModules(() => {
        jest.doMock('../../tools/worlds/burrwood.json', () => ({placedFx: placedFx.filter(f => f !== fire)}));
        try {
            expect(require('../npc-behaviors/burrwood-conversations').conversations).toEqual(remaining);
        } finally {
            jest.dontMock('../../tools/worlds/burrwood.json');
        }
    });
});

test('only visible welcomes advance the greeting, and the original dialogue can be switched off', () => {
    const definition = {...setup().controller.config.npcs[0], preserveDialogue: true, greetingNode: 'hello'};
    definition.lines.return = ['Back already?', 'I kept your seat.'];
    const {controller, player, npc} = setup({npcs: [definition]});
    Object.assign(player, {x: 2, y: 3});
    function read(replyGroup) {
        const visit = controller.interact(player, npc.kind, npc.id);
        return controller.decorateDialogue(npc, {replyGroup, text: 'Turn left.'}, visit).text;
    }
    expect(read('hello')).toBe('Hello');
    expect(read('directions')).toBe('Turn left.');
    expect(read('hello')).toBe('Back already?');
    expect(read('directions')).toBe('Turn left.');
    expect(read('hello')).toBe('I kept your seat.');
    const standalone = setup({npcs: [{...definition, preserveDialogue: false}]});
    expect(standalone.controller.interact(player, npc.kind, npc.id)).toEqual({text: 'Hello'});
});

test('a resident’s clubhouse welcome keeps the story menu and never replaces an answer', () => {
    const config = loadConfig('burrwood');
    const resident = config.npcs.find(n => n.key === 'burrwood-tansy');
    const map = require('../maps/world_server_burrwood.json');
    const {controller, npc, player} = setup({npcs: [resident], map: {
        doors: map.doors, isColliding: () => false, isOutOfBounds: () => false
    }});
    controller.routines.get(resident.key).schedule.room = 'long-table';
    Object.assign(npc, {x: 44, y: 757}); Object.assign(player, {x: 45, y: 757});
    const options = [{goto: 'story'}];
    const visit = controller.interact(player, npc.kind, npc.id);
    const hello = controller.decorateDialogue(npc, {text: 'Hello', replyGroup: 'hello', options}, visit);
    expect(resident.schedule.buildings[0].lines.talk).toContain(hello.text);
    expect(hello.options).toEqual(options);
    expect(controller.decorateDialogue(npc, {text: 'A clue', replyGroup: 'story'}, visit).text).toBe('A clue');
});

test('the scheduler rolls a detour once per lap and never rerolls on a path retry', () => {
    const original = setup().controller.config.npcs[0];
    const phase = {at: 0, key: 'work', activity: 'visiting', label: 'shop', location: 'outside',
        travelling: 'walking', explanation: 'I deliver the post.', route: [
            {...original.origin, waitSeconds: 1}, {x: 4, y: 2, chance: 0.6, waitSeconds: 1}, {x: 6, y: 2, waitSeconds: 1}]};
    const npc = {...original, schedule: {buildings: [], phases: [phase]}};
    const {controller, advance, blocked} = setup({npcs: [npc]});
    const actor = controller.routines.get('watch');
    const roll = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
        blocked.add('4,2');
        advance(2000);
        expect(actor.schedule.destination().x).toBe(4);
        roll.mockReturnValue(0.8);
        advance(1000); advance(2000);
        expect(actor.schedule.destination().x).toBe(4);
        advance(21000);
        expect(actor.schedule.destination().x).toBe(6);
        blocked.delete('4,2');
        for (let i = 0; i < 11; i++) advance(1000);
        expect(actor.npc.x).toBe(2);
        expect(actor.schedule.destination().x).toBe(6);
    } finally {roll.mockRestore();}
    for (const chance of [-0.1, 0, 1.5, '0.5']) {
        phase.route[1].chance = chance;
        expect(() => validateConfig({enabled: true, npcs: [npc]})).toThrow('schedule phase');
    }
});
