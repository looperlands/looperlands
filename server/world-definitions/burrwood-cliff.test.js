global.Types = {};
const {WorldDefinitions} = require('../js/worlddefinitions');
const ServerMap = require('../js/map');
const {applyMap, serverWaterSurfaces} = require('../js/mapmakercontent');
const cliff = require('./burrwood-cliff');

const client = applyMap(require('path').resolve(__dirname, '../..'), 'burrwood', require('../../client/maps/world_client_burrwood.json'));
const map = Object.create(ServerMap.prototype);
map.initMap({...require('../maps/world_server_burrwood.json'), scenes: client.scenes, waterSurfaces: serverWaterSurfaces(client)});
map.generateCollisionGrid();
const registry = new WorldDefinitions();
registry.register('burrwood', cliff);

function setup() {
    const player = {id: 5, x: 21, y: 504, hasEnteredGame: true, hitPoints: 10, isBot: () => false};
    const world = {id: 'world_burrwood', players: {[player.id]: player}, map: Object.create(map),
        isValidPosition: (x, y) => !map.isOutOfBounds(x, y) && !map.isColliding(x, y)};
    const scenes = registry.create(world);
    return {player, world, scenes, landing: () => scenes.get(cliff.id).landing(player)};
}

test('the ledge and dive are visible together only in the Flying Yard', () => {
    const {player, scenes} = setup();
    expect(scenes.packet(player)).toMatchObject({
        cliffDive: {x: 20, y: 504, width: 3, landingY: 512},
        rendererExtensions: [{id: 'burrwood-cliff', script: 'burrwood-cliff-worker.js', data: {site: 'yard', x: 16, y: 502}}]
    });
    const square = scenes.packet({x: 86, y: 117});
    expect(square.cliffDive).toBeUndefined();
    expect(square.rendererExtensions).toEqual([]);
});

test.each([
    [103, 48, {site: 'steps', x: 97, y: 43}],
    [85, 611, {site: 'roots', x: 74, y: 607}]
])('terrain at %i, %i has no dive action', (x, y, data) => {
    const {scenes, player, landing} = setup();
    Object.assign(player, {x, y});
    const packet = scenes.packet(player);
    expect(packet.rendererExtensions).toEqual([{id: cliff.id, script: 'burrwood-cliff-worker.js', data}]);
    expect(packet.cliffDive).toBeUndefined();
    expect(landing()).toBeUndefined();
});

test.each([20, 21, 22])('column %i leads from dry ground to walkable deep water on the authored map', x => {
    const {player, world, landing} = setup();
    player.x = x;
    const target = landing();
    expect(target).toEqual({x, y: 512});
    expect(world.isValidPosition(target.x, target.y)).toBe(true);
    expect(map.getSceneAt(x, 512).name).toBe('The Flying Yard');
    Object.assign(player, target);
    expect(landing()).toBeUndefined();
});

test.each([{x: 19}, {x: 23}, {x: 20.5}, {y: 503}, {y: 505}, {hasEnteredGame: false},
    {disconnected: true}, {isDead: true}, {hitPoints: 0}, {isBot: () => true},
    {fishingSpot: {}}, {fishingRequest: {}}, {pendingFish: {}}])('cannot launch with %p', state => {
    const {player, landing} = setup();
    Object.assign(player, state);
    expect(landing()).toBeUndefined();
});

test('rejects a stale player, a scene boundary or a changed shoreline', () => {
    const {world, player, landing} = setup();
    world.players[player.id] = {...player};
    expect(landing()).toBeUndefined();
    world.players[player.id] = player;
    world.map.getSceneAt = (x, y) => ({id: y === 504 ? 204 : 205});
    expect(landing()).toBeUndefined();
    delete world.map.getSceneAt;
    world.map.waterSurfaces = {sample: () => ({depth: 1})};
    expect(landing()).toBeUndefined();
    world.map.waterSurfaces = {sample: (x, y) => y >= 512 * 16 ? {depth: .3} : null};
    expect(landing()).toBeUndefined();
    world.map.waterSurfaces = null;
    expect(landing()).toBeUndefined();
});
