global.Types = {};
global.quests = [];
jest.mock('../dao', () => ({registerChoice: jest.fn(async () => ({success: true})), setQuestStatus: jest.fn()}));
jest.mock('../worldclock', () => ({now: jest.fn()}));
jest.mock('../formulas', () => ({level: () => 1}));
jest.mock('../looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {}}));
jest.mock('../message', () => ({}));

const Types = require('../../../shared/js/gametypes');
const {scenes} = require('../../../client/js/burrwoodsky-worker');
const {duration} = require('../../../client/js/worldtime-worker');
const map = require('../../maps/world_server_burrwood.json');
const {placedFx} = require('../../../tools/worlds/burrwood.json');
const {quest, createScene, conditionsAt} = require('./sky-in-pieces');
const {definitions} = require('../worlddefinitions');
const registry = require('./quests');
const {PlayerEventBroker} = require('./playereventbroker');
const {record} = require('./photographs');
const clock = require('../worldclock');
const dao = require('../dao');

definitions.register('burrwood', {id: quest.photoScene, createScene, quests: [quest]});
const hourLength = duration / 24;
const at = (hour, ms = 5000) => clock.now.mockReturnValue(hour * hourLength + ms);
const scene = id => scenes.find(row => row.id === id);
const actor = (name, x, y) => ({kind: Types.getKindFromString('burrwood_' + name), x, y});
function visit() {
    const session = {nftId: 'iris-guest', mapId: 'burrwood', gameData: {quests: {IN_PROGRESS: [{questKey: quest.id}]}, choices: []}};
    const cache = new Map([['guest', session]]);
    const world = {id: 'world_burrwood', server: {cache}, npcs: {}, placedFx: {rows: placedFx},
        map: {getSceneAt: (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)}};
    world.scenes = definitions.create(world);
    const player = {sessionId: 'guest', id: 21, server: world, send: jest.fn()};
    player.playerEventBroker = new PlayerEventBroker(player);
    player.playerEventBroker.setPlayer(player);
    const move = ({x, y}) => Object.assign(player, {x, y});
    async function send(shot, ids) {
        player.send.mockClear();
        await record(player, shot, ids);
        const [packet] = player.send.mock.calls.at(-1) || [];
        if (packet) expect(packet.slice(0, 2)).toEqual([Types.Messages.WORLD_PHOTO, shot]);
        return packet?.[2];
    }
    return {player, world, session, cache, move, send,
        snap: (id, ...ids) => send(1, ['sky:' + id, ...ids]),
        prepare: (id, index) => send(0, ['prepare:' + id + ':' + index]),
        sky: () => world.scenes.packet(player).sky};
}

beforeEach(() => {
    jest.clearAllMocks();
    at(12);
});

test('all sixteen sketches can be taken out of order and survive a reload before returning to Iris', async () => {
    const {world, move, snap, prepare, cache, sky} = visit();
    Object.assign(world.npcs, {11: actor('conker', 75, 38), 12: actor('kip', 82, 546), 13: actor('oona', 86, 546),
        14: actor('fenn', 69, 118), 15: actor('purl', 71, 120), 16: actor('tansy', 70, 119)});
    const shots = [
        ['blue', 22], ['kites', 20], ['frogs', 14], ['dive', 6], ['market', 19, '14', '15', '16'],
        ['tea', 15, '12', '13'], ['friends', 12, 'fx:hedgehog0'], ['conker', 9, '11'],
        ['telescope', 23], ['bridge', 20], ['inn', 14], ['glider', 6],
        ['falls', 11], ['crown', 11], ['dam', 11], ['balloon', 11]
    ];
    for (const [i, [id, hour, ...subjects]] of shots.entries()) {
        at(hour);
        const {stand, preps} = scene(id);
        for (const [n, prep] of preps.entries()) {
            move(prep);
            expect((await prepare(id, n + 1)).message).toBeTruthy();
        }
        move(stand);
        const result = await snap(id, ...subjects);
        expect(result).toMatchObject({scene: true, done: i + 1, total: 16, added: [quest.objectives.find(o => o.id === id).photoName]});
        expect(result.returnHint).toBe(i === 15 ? quest.returnHint : undefined);
        cache.set('guest', structuredClone(cache.get('guest')));
        expect(sky().done).toContain(id);
    }
    expect(await snap('balloon')).toMatchObject({duplicate: true, added: [], done: 16});
    expect(dao.registerChoice).toHaveBeenCalledTimes(16 + 1 + 3 + 3 + 4);
    expect(registry.readyToReport(quest.id, cache.get('guest'))).toBe(true);
    expect(dao.setQuestStatus).not.toHaveBeenCalled();
});

test('the weather forecast agrees with the rendered fade on both sides of day and weather cycle boundaries', () => {
    const {sky} = visit();
    for (const hour of [0, 8, 14, 20, 33, 99]) {
        at(hour);
        const {forecast, conditions} = sky();
        for (const key of ['rain', 'snow']) {
            const {start, end} = forecast[key];
            expect(end).toBeGreaterThan(clock.now());
            expect(conditions[key]).toBe(clock.now() >= start);
            expect(conditionsAt(start - 1)[key]).toBe(false);
            expect(conditionsAt(start)[key]).toBe(true);
            expect(conditionsAt(end - 1)[key]).toBe(true);
            expect(conditionsAt(end)[key]).toBe(false);
        }
    }
    expect(conditionsAt(5 * hourLength)).toMatchObject({sunrise: true, moonlight: false});
    expect(conditionsAt(7 * hourLength).sunrise).toBe(false);
    expect(conditionsAt(19 * hourLength).moonlight).toBe(true);
});

test('a scene token alone cannot bypass the clock, weather, location or actual group composition', async () => {
    const {move, snap, send, world} = visit();
    for (const id of ['glider', 'inn', 'bridge', 'telescope']) {
        move(scene(id).stand);
        expect(await snap(id)).toMatchObject({scene: true, added: [], message: expect.any(String)});
    }
    expect((await snap('balloon')).done).toBe(0);
    move(scene('market').stand);
    Object.assign(world.npcs, {1: actor('fenn', 69, 118), 2: actor('purl', 71, 120), 3: actor('tansy', 130, 120)});
    expect((await snap('market', '1', '2', '3')).done).toBe(0);
    world.npcs[3].x = 70;
    expect((await snap('market', '1', '2', '2')).done).toBe(0);
    expect((await snap('market', '1', '2', '3')).done).toBe(0); // Tansy is level with Purl.
    expect((await send(1, ['1', '2', '3'])).done).toBe(0);
    move(scene('tea').stand);
    Object.assign(world.npcs, {4: actor('kip', 86, 546), 5: actor('oona', 82, 546)});
    expect((await snap('tea', '4', '5')).done).toBe(0);
    move({x: 86, y: 69}); // The adjacent scene clips the bridge.
    at(20);
    expect((await snap('bridge')).done).toBe(0);
    move(scene('friends').stand);
    expect((await snap('friends', 'fx:hedgehog1')).done).toBe(0);
    at(12, 1000);
    expect((await snap('friends', 'fx:hedgehog0')).done).toBe(0);
    expect(dao.registerChoice).not.toHaveBeenCalled();
});

test.each(['blue', 'kites', 'frogs', 'dive'])('%s preparations persist across windows, failed timing and retakes', async id => {
    const {move, snap, prepare, sky, session} = visit();
    const {stand, preps} = scene(id);
    const hour = {blue: 22, kites: 20, frogs: 14, dive: 6}[id];
    at(hour);
    move(stand);
    expect((await snap(id)).done).toBe(0);
    at(12);
    for (const [i, prep] of preps.entries()) {
        move(prep);
        await prepare(id, i + 1);
        await prepare(id, i + 1);
        session.gameData = structuredClone(session.gameData);
        expect(sky().preparations[id]).toBe(i + 1);
    }
    move(stand);
    expect((await snap(id)).done).toBe(0);
    at(hour, 6900);
    expect((await snap(id)).done).toBe(0);
    at(hour, 16750); // A frame at the end of the pose arrived after the shutter animation.
    expect((await snap(id)).done).toBe(1);
    expect(dao.registerChoice).toHaveBeenCalledTimes(preps.length + 1);
});

test('preparations only work in order, within reach, on the right map and with this book active', async () => {
    const {move, prepare, sky, session, send, player} = visit();
    move(scene('blue').preps[1]);
    await prepare('blue', 2);
    await prepare('blue', 1);
    move(scene('blue').preps[0]);
    await send(1, ['prepare:blue:1']);
    await send(0, ['prepare:blue:1', 'sky:blue']);
    await send(0, ['prepare:blue:1:2']);
    await send(0, ['sky:blue']);
    await prepare('unknown', 1);
    player.isDead = true;
    await prepare('blue', 1);
    player.isDead = false;
    session.mapId = 'main';
    await prepare('blue', 1);
    expect(sky()).toBeUndefined();
    session.mapId = 'burrwood';
    session.gameData.quests = {IRIS_PAUSED: [{questKey: quest.id}]};
    await prepare('blue', 1);
    expect(sky()).toBeUndefined();
    expect(dao.registerChoice).not.toHaveBeenCalled();
});

test('failed or concurrent saves cannot create progress for another avatar', async () => {
    const {move, prepare, sky, session, cache} = visit();
    move(scene('dive').preps[0]);
    dao.registerChoice.mockResolvedValueOnce({success: false});
    expect((await prepare('dive', 1)).message).toContain('try again');
    expect(sky().preparations.dive).toBe(0);
    let release;
    dao.registerChoice.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const saving = prepare('dive', 1);
    await prepare('dive', 1);
    cache.set('guest', {...structuredClone(session), nftId: 'different'});
    release({success: true});
    await saving;
    expect(dao.registerChoice).toHaveBeenCalledTimes(2);
    expect(sky().preparations.dive).toBe(0);
    await prepare('dive', 1);
    expect(sky().preparations.dive).toBe(1);
});
