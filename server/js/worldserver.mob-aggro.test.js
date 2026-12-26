const fs = require('fs');
const vm = require('vm');
const _ = require('underscore');
global.Types = {};
const Types = require('../../shared/js/gametypes');
const Properties = require('./properties');

function setup() {
    const sandbox = {exports: {}, Types, setTimeout, clearTimeout, clearInterval,
        setInterval: () => 0, process: {env: {}}, console: {log() {}}, FormatChecker: function () {}};
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(require.resolve('./lib/class'), 'utf8'), sandbox);
    const dependencies = {
        './lib/class': sandbox.exports, './npc': function () {}, underscore: _, './properties': Properties,
        '../../shared/js/gametypes': Types,
        '../../shared/js/tilevisibility': require('../../shared/js/tilevisibility'),
        './utils': {randomOrientation: () => Types.Orientations.DOWN, random: () => 0, distanceTo: require('./utils').distanceTo},
        './formulas': {gaussianRangeRandom: () => 0}, './format': {check: () => true},
        './looperlandsplatformclient.js': {LooperLandsPlatformClient: function () {}},
        './quests/playereventbroker.js': {PlayerEventBroker: function () {}},
        './flows/worldeventbroker.js': {WorldEventBroker: function () {}},
        './worlddefinitions': require('./worlddefinitions'),
        './turtlesurfer': require('./turtlesurfer'),
        './localdooraccess': require('./localdooraccess'),
    };
    function load(file) {
        sandbox.module = {exports: {}};
        sandbox.require = name => dependencies[name] || {};
        vm.runInContext('(function(require, module) {\n' + fs.readFileSync(require.resolve(file), 'utf8') +
            '\n})(require, module);', sandbox);
        dependencies[file] = sandbox.module.exports;
        return sandbox.module.exports;
    }
    load('./message');
    load('./entity');
    load('./character');
    const Mob = load('./mob');
    const Player = load('./player');
    const World = load('./worldserver');
    // Keep the actual attack callback: it moves a mob beside its selected target.
    const world = new World('world_test', 10, {cache: {get: () => undefined}});
    Object.assign(world, {
        map: {getRequiredNFT: () => undefined, getDoorTrigger: () => undefined, getCheckpointAt: () => undefined,
            isOutOfBounds: () => false, isColliding: () => false},
        handleEntityGroupMembership: jest.fn(() => false), pushToAdjacentGroups: jest.fn(),
        pushRelevantEntityListTo: jest.fn(),
    });
    function addPlayer(id, x = 10, y = 10) {
        const connection = {id, listen: jest.fn(), onClose: jest.fn(), sendUTF8: jest.fn()};
        const player = new Player(connection, world);
        Object.assign(player, {hasEnteredGame: true, resetTimeout: jest.fn(), broadcast: jest.fn()});
        player.setPosition(x, y);
        world.entities[id] = player;
        world.players[id] = player;
        return player;
    }
    function addMob(id = 7, kind = Types.Entities.RAT, x = 10, y = 12) {
        const mob = new Mob(id, kind, x, y);
        mob.onMove(world.onMobMoveCallback.bind(world));
        mob.onExitCombat(jest.fn());
        world.entities[id] = mob;
        return mob;
    }
    const teleport = (player, x = 80, y = 80) => player.handleMessage([Types.Messages.TELEPORT, x, y]);
    return {world, addPlayer, addMob, teleport};
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
});

test.each([[14, 15], [80, 80]])('same-map door travel to %s,%s leaves pursuing mobs behind', async (x, y) => {
    const {world, addPlayer, addMob, teleport} = setup();
    const player = addPlayer(1);
    const mobs = [addMob(7), addMob(8)];
    for (const mob of mobs) {
        world.handleMobHate(mob.id, player.id, 5);
        mob.receiveDamage(10, player.id);
    }
    const positions = mobs.map(mob => [mob.x, mob.y]);
    world.pushToAdjacentGroups.mockClear();

    await teleport(player, x, y);

    expect([player.x, player.y]).toEqual([x, y]);
    expect(mobs.map(mob => [mob.x, mob.y])).toEqual(positions);
    expect(world.pushToAdjacentGroups).not.toHaveBeenCalled();
    expect(player.attackers).toEqual({});
    expect(player.haters).toEqual({});
    for (const mob of mobs) {
        expect(mob.target).toBeNull();
        expect(mob.hatelist).toEqual([]);
        expect(mob.dmgTakenArray).toEqual([]);
        expect(mob.spawn().serialize().slice(3, 5)).toEqual(positions[mobs.indexOf(mob)]);
    }

    jest.advanceTimersByTime(1000);
    for (const mob of mobs) {
        expect([mob.x, mob.y]).toEqual([mob.spawningX, mob.spawningY]);
        expect(mob.target).toBeNull();
        expect(mob.exitCombat_callback).toHaveBeenCalledTimes(1);
    }
});

test('a mob retargets the remaining player without clearing the new attack link', async () => {
    const {world, addPlayer, addMob, teleport} = setup();
    const traveler = addPlayer(1);
    const remaining = addPlayer(2, 12, 10);
    const mob = addMob();
    world.handleMobHate(mob.id, traveler.id, 100);
    world.handleMobHate(mob.id, remaining.id, 50);
    mob.receiveDamage(1, traveler.id);
    mob.receiveDamage(2, remaining.id);
    world.pushToAdjacentGroups.mockClear();

    await teleport(traveler);

    expect(traveler.attackers).toEqual({});
    expect(traveler.haters).toEqual({});
    expect(mob.target).toBe(remaining.id);
    expect(remaining.attackers[mob.id]).toBe(mob);
    expect(remaining.haters[mob.id]).toBe(mob);
    expect(mob.hatelist).toEqual([{id: remaining.id, hate: 50}]);
    expect(mob.dmgTakenArray).toEqual([{id: remaining.id, dmg: 2}]);
    expect(mob.returnTimeout).toBeNull();
    expect([mob.x, mob.y]).toEqual([remaining.x, remaining.y - 1]);
    const attacks = world.pushToAdjacentGroups.mock.calls.map(([, packet]) => packet.serialize())
        .filter(packet => packet[0] === Types.Messages.ATTACK);
    expect(attacks).toEqual([[Types.Messages.ATTACK, mob.id, remaining.id]]);
});

test('door travel clears secondary hate without interrupting the player still being attacked', async () => {
    const {world, addPlayer, addMob, teleport} = setup();
    const traveler = addPlayer(1);
    const remaining = addPlayer(2, 12, 10);
    const mob = addMob();
    world.handleMobHate(mob.id, remaining.id, 100);
    world.handleMobHate(mob.id, traveler.id, 5);
    mob.receiveDamage(10, traveler.id);
    const position = [mob.x, mob.y];
    world.pushToAdjacentGroups.mockClear();

    await teleport(traveler);

    expect(traveler.haters).toEqual({});
    expect(mob.hates(traveler.id)).toBe(false);
    expect(mob.wasDamagedBy(traveler.id)).toBe(false);
    expect(mob.target).toBe(remaining.id);
    expect(remaining.attackers[mob.id]).toBe(mob);
    expect([mob.x, mob.y]).toEqual(position);
    expect(world.pushToAdjacentGroups).not.toHaveBeenCalled();
    expect(mob.returnTimeout).toBeNull();
});

test('boarding drops pursuing sharks, keeps other enemies and permits shark aggro again after dismount', () => {
    const {world, addPlayer, addMob} = setup();
    world.turtleBerth = {x:37,y:274,w:3,h:4};
    const rider = addPlayer(1,39,274), rat = addMob(7), shark = addMob(8);
    rider.isBot = () => false;
    shark.kind = Types.Entities.M88NJAWS;
    for (const mob of [rat,shark]) world.handleMobHate(mob.id,rider.id,5);
    require('./turtlesurfer').command(rider,'mount');
    expect(shark.target).toBeNull();
    expect(rat.target).toBe(rider.id);
    world.handleMobHate(shark.id,rider.id,5);
    expect(shark.target).toBeNull();
    require('./turtlesurfer').command(rider,'leave');
    rider.zone_callback = jest.fn();
    require('./turtlesurfer').tick(rider,Date.now()+400);
    world.handleMobHate(shark.id,rider.id,5);
    expect(shark.target).toBe(rider.id);
});

test('taking an instrument releases aggro and protects the musician only on stage', async () => {
    const {world, addPlayer, addMob} = setup();
    world.id = 'world_taikotown';
    world.band = require('./taikoband').fromMap(world);
    const player = addPlayer(1, 79, 309);
    Object.assign(player, {isBot: () => false, send: jest.fn(), hitPoints: 100});
    const mob = addMob(7, Types.Entities.RAT, 79, 311);
    expect(world.handleMobHate(mob.id, player.id, 5)).toBe(true);
    await player.handleMessage([Types.Messages.BAND, 'join', 2, 0]);
    expect(player.send).toHaveBeenCalledWith([Types.Messages.BAND, expect.objectContaining({own: 2})]);
    expect(mob.target).toBeNull();
    expect(world.handleMobHate(mob.id, player.id, 5)).toBe(false);
    player.handleHurt(mob, 10);
    expect(player.hitPoints).toBe(100);
    player.setPosition(79, 314);
    expect(world.handleMobHate(mob.id, player.id, 5)).toBe(true);
});

function useDuckvilleCollision(world) {
    const map = require('../maps/world_server_duckville.json');
    const collisions = new Set(map.collisions);
    world.map.isOutOfBounds = (x, y) => x <= 0 || y <= 0 || x >= map.width || y >= map.height;
    world.map.isColliding = (x, y) => collisions.has(y * map.width + x);
}

test.each([false, true])('the real Duckville wall stops the Saw with a second player present: %s', secondPlayer => {
    const {world, addPlayer, addMob} = setup();
    useDuckvilleCollision(world);
    const player = addPlayer(1, 135, 148);
    const observer = secondPlayer ? addPlayer(2, 136, 148) : null;
    const saw = addMob(7, Types.Entities.M88NSAW, 135, 155);
    expect(world.isValidPosition(135, 147)).toBe(true);
    expect(world.isValidPosition(135, 152)).toBe(false);
    world.handleMobSpecial = jest.fn();
    player.move_callback = jest.fn();
    player.playerClassModifiers = {hate: 1};
    player.handleMessage([Types.Messages.AGGRO, saw.id]);

    for (const recipient of [player, observer].filter(Boolean)) {
        recipient.group = 'nearby';
        world.groups.nearby = {entities: {[saw.id]: saw}};
        world.pushToPlayer = jest.fn();
        world.pushSpawnsToPlayer(recipient, [saw.id]);
        const [[, packet]] = world.pushToPlayer.mock.calls;
        expect(packet.serialize().slice(3, 5)).toEqual([135, 155]);
    }
    expect(saw.target).toBeNull();
    expect(player.attackers).toEqual({});
    expect(saw.hatelist).toEqual([]);
    expect(world.handleMobSpecial).not.toHaveBeenCalled();
});

test('an active chase and a fresh aggro both respect live collision when a doorway closes', async () => {
    const {world, addPlayer, addMob} = setup();
    let doorOpen = true;
    world.map.isColliding = (x, y) => y === 8 && (x !== 10 || !doorOpen);
    world.pushToggledLayersTo = jest.fn();
    world.pushTileStagesTo = jest.fn();
    const player = addPlayer(1, 10, 10);
    const mob = addMob(7, Types.Entities.RAT, 10, 6);
    player.playerEventBroker.observePlace = () => Promise.resolve();
    world.enter_callback(player);
    // Acquire the player while still on the same side of the door.
    player.setPosition(10, 7);
    expect(world.handleMobHate(mob.id, player.id, 5)).toBe(true);
    expect([mob.x, mob.y]).toEqual([10, 6]);

    doorOpen = false;
    player.setPosition(10, 10);
    player.move_callback(10, 10);
    expect([mob.x, mob.y]).toEqual([10, 6]);
    expect(world.handleMobHate(mob.id, player.id, 5)).toBe(false);
    expect(mob.hatelist[0].hate).toBe(5);

    doorOpen = true;
    player.move_callback(10, 10);
    expect([mob.x, mob.y]).toEqual([10, 9]);
});

test('a clear line to the player does not allow projection to a far-side attack tile', () => {
    const {world, addPlayer, addMob} = setup();
    const player = addPlayer(1, 10, 10);
    const mob = addMob(7, Types.Entities.RAT, 10, 12);
    world.map.isColliding = (x, y) => (x === 9 || x === 11) && y === 11;
    const getPosition = mob.getPositionNextTo.bind(mob);
    mob.getPositionNextTo = (target, side) => getPosition(target, side === 'N' ? 'W' : side);
    // The open tile to the west is tried first but the diagonal is blocked.
    expect(world.hasMobSight(mob, player)).toBe(true);
    expect(world.hasMobSight(mob, {x: 9, y: 10})).toBe(false);
    expect(world.hasMobSight(mob, {x: 11, y: 10})).toBe(false);
    expect(world.findMobPursuitPosition(mob, player)).toEqual({x: 10, y: 11});
});

test('a higher-hate player behind a wall does not block the reachable second player', () => {
    const {world, addPlayer, addMob} = setup();
    const outside = addPlayer(1, 10, 7);
    const nearby = addPlayer(2, 11, 6);
    const mob = addMob(7, Types.Entities.RAT, 10, 6);
    world.map.isColliding = (_x, y) => y === 8;
    expect(world.handleMobHate(mob.id, outside.id, 100)).toBe(true);
    outside.setPosition(10, 10);
    expect(world.handleMobHate(mob.id, nearby.id, 5)).toBe(true);
    expect(mob.target).toBe(nearby.id);
    expect(outside.attackers).toEqual({});
    expect(nearby.attackers[mob.id]).toBe(mob);
});
