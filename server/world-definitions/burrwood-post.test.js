global.Types = {};
jest.mock("../js/message", () => ({Sound: class {constructor(sound) {this.sound = sound;}}}));
const createPost = require('./burrwood-post');
const map = require('../maps/world_server_burrwood.json');
const {WorldDefinitions} = require('../js/worlddefinitions');

const visitor = (x, y) => ({x, y, hasEnteredGame: true, isBot: () => false});
const getSceneAt = (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
const alice = visitor(144, 236), bob = visitor(34, 447);
let world, post;
const data = player => post.packet(player)?.rendererExtensions[0].data;

beforeEach(() => {
    jest.useFakeTimers().setSystemTime(100000);
    world = {id: 'world_burrwood', map: {...map, getSceneAt}, players: {alice, bob}, pushToPlayer: jest.fn()};
    post = createPost(world);
});
afterEach(() => jest.useRealTimers());

test('registered at the actual two ends of the Crown Post chute, inaccessible from unrelated scenes', () => {
    const registry = new WorldDefinitions();
    require('./burrwood').register(registry);
    post = registry.create(world).get('burrwood-post');
    const from = data(alice), to = data(bob);
    expect(from.scene).toBe(8);
    expect(to.scene).toBe(13);
    expect(map.doors).toContainEqual(expect.objectContaining({x: from.x, y: from.y, tx: bob.x, ty: bob.y}));
    expect(map.doors).toContainEqual(expect.objectContaining({x: to.x, y: to.y, tx: alice.x, ty: alice.y, tquest: 'BURR_BOOT'}));
    expect(data(visitor(74, 116))).toBeUndefined();
    expect(data(visitor(144, 195))).toBeUndefined();
});

test('one shared dispatch, transition to the active phase, local sounds once, no loop or late replay', () => {
    world.players.other = visitor(145, 236);
    world.players.far = visitor(44, 447);
    post.tick();
    const start = data(alice).startedAt;
    expect(start).toBe(100000);
    expect(data(bob).startedAt).toBe(start);
    jest.advanceTimersByTime(1400);
    post.tick();
    expect(world.pushToPlayer.mock.calls.map(([p, sound]) => [p, sound.sound])).toEqual([[alice, 'chess-tap'], [world.players.other, 'chess-tap']]);
    world.players.alice = visitor(34, 447);
    expect(data(world.players.alice).startedAt).toBe(start);
    jest.advanceTimersByTime(2600);
    post.tick();
    expect(world.pushToPlayer.mock.calls.slice(2).map(([p, sound]) => [p, sound.sound])).toEqual([[world.players.alice, 'toast-clink'], [bob, 'toast-clink']]);
    jest.advanceTimersByTime(5000);
    post.tick();
    expect(data(bob).startedAt).toBeNull();
    expect(world.pushToPlayer).toHaveBeenCalledTimes(4);
});

test('only a new live approach sends mail and stale sound cues are skipped', () => {
    const player = visitor(144, 237);
    world.players = {player, dead: {...alice, isDead: true}, bot: {...alice, isBot: () => true}};
    player.y = 241;
    post.tick();
    expect(data(bob).startedAt).toBeNull();
    for (const start of [100100, 109200]) {
        player.y = 237;
        jest.advanceTimersByTime(100);
        post.tick();
        expect(data(player).startedAt).toBe(start);
        player.y = 241;
        jest.advanceTimersByTime(9000);
        post.tick();
    }
    expect(world.pushToPlayer).not.toHaveBeenCalled();
});
