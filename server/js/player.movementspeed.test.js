const fs = require('fs');
const vm = require('vm');
global.Types = {};
jest.mock('./lib/class', () => {
    const exports = {};
    require('vm').runInNewContext(require('fs').readFileSync(require.resolve('./lib/class'), 'utf8'), {exports});
    return exports;
});
const Messages = require('./message');
const Types = require('../../shared/js/gametypes');
const format = {};
vm.runInNewContext(fs.readFileSync(require.resolve('./format'), 'utf8'), {Class: require('./lib/class').Class, exports: format, require});
const {PlayerClassModifiers} = require('./playerclassmodifiers');
const couriers = require('../../client/js/couriers-worker');

function setup(classMoveSpeed = 1) {
    let methods;
    const platformClient = {getLooperModifierData: async () => ({moveSpeed: classMoveSpeed, xp: 1})};
    const session = {mapId: 'main', entityId: 42, walletId: 'wallet', nftId: 'avatar', xp: 300, gameData: {}};
    const cache = {get: () => session, set: jest.fn()};
    vm.runInNewContext(fs.readFileSync(require.resolve('./player'), 'utf8'), {
        module: {exports: {}}, process: {env: {}}, console, performance: {now: () => 1000}, setTimeout: jest.fn(),
        Character: {extend: value => {methods = value; return function () {}; }},
        require: name => {
            if (name === '../../shared/js/gametypes') return Types;
            if (name === './eventequipment') return {effectiveLevel: (_player, _field, level) => level};
            if (name === './format') return format;
            if (name === './formulas') return {level: xp => xp};
            if (name === './utils') return {randomOrientation: () => 1};
            if (name === './socialchat') return {gameplayNameFromSession: () => 'Player'};
            if (name === './playerclassmodifiers.js') return {PlayerClassModifiers};
            if (name === './looperlandsplatformclient.js') return {LooperLandsPlatformClient: function () {return platformClient;}};
            if (name === '../../client/js/couriers-worker') return couriers;
            if (name === './quests/queststate') return require('./quests/queststate');
            if (name === './message') return Messages;
            if (name === './discord.js') return {sendMessage: jest.fn()};
            if (name === './gameloglore') return require('./gameloglore');
            if (name === './dao.js') return {saveAvatarMapAndCheckpoint: jest.fn()};
            if (name === './worldclock') return {syncPlayer: jest.fn()};
            return {};
        }
    });
    const player = {...methods, id: 42, level: 1, playerClassModifiers: new PlayerClassModifiers(platformClient, 'avatar'),
        connection: {close: jest.fn()}, server: {id: 'world_main', server: {cache}, addPlayer: jest.fn(), enter_callback: jest.fn(), pushToPlayer: jest.fn()},
        resetTimeout: jest.fn(), equipArmor: jest.fn(), equipWeapon: jest.fn(), updatePosition: jest.fn(),
        updateHitPoints: jest.fn(), send: jest.fn(), isBot: () => false, startFlowPolling: jest.fn().mockResolvedValue(),
        playerEventBroker: {setPlayer: jest.fn(), spawnEvent: jest.fn(), questCompleteEvent: jest.fn()}};
    return {player, session};
}

test.each([[1, 120], [50, 104], [100, 87], [200, 54], [300, 48], [100000, 48]])(
    'level %i keeps progression below the global ceiling and uses %i ms per tile', (level, duration) => {
        const {player} = setup();
        player.level = level;
        expect(player.getMoveSpeed()).toBe(duration);
    }
);

test('the personal cap only limits earned speed and can be restored to the global maximum', () => {
    const {player} = setup();
    player.setMovementSpeedLimit(50);
    expect(player.getMoveSpeed()).toBe(120);
    player.level = 100;
    expect(player.getMoveSpeed()).toBe(96);
    player.level = 300;
    expect(player.getMoveSpeed()).toBe(96);
    player.setMovementSpeedLimit(75);
    expect(player.getMoveSpeed()).toBe(64);
    player.setMovementSpeedLimit(67);
    expect(player.getMoveSpeed()).toBe(72);
    player.setMovementSpeedLimit(100);
    expect(player.getMoveSpeed()).toBe(48);
});

test('class and temporary movement bonuses respect both ceilings and expire normally', async () => {
    jest.useFakeTimers();
    try {
        const {player} = setup(1.2);
        player.level = 50;
        await Promise.resolve();
        expect(player.getMoveSpeed()).toBe(101);
        player.playerClassModifiers.applyTemporaryModifierWithTimeout('moveSpeed', 10, 10000);
        expect(player.getMoveSpeed()).toBe(48);
        player.setMovementSpeedLimit(80);
        expect(player.getMoveSpeed()).toBe(60);
        jest.advanceTimersByTime(10000);
        expect(player.getMoveSpeed()).toBe(101);
    } finally {
        jest.useRealTimers();
    }
});

test('only completing The Forgotten Couriers grants the boots immediately, once and without a timer', async () => {
    const {player, session} = setup();
    session.xp = 1;
    session.gameData.quests = {IN_PROGRESS: [{questKey: couriers.id, completed: true}]};
    await player.handleMessage([Types.Messages.HELLO, 'Player', 1, 1, 'session']);
    player.handleCompletedQuests([{id: 'OTHER', noExperience: true}]);
    expect(player.getMoveSpeed()).toBe(120);
    const quest = {id: couriers.id, noExperience: true};
    player.handleCompletedQuests([quest, quest]);
    expect(player.getMoveSpeed()).toBe(114);
    expect(await player.playerClassModifiers.getAllModifiers()).toMatchObject({moveSpeed: 1.05});
    expect(player.playerClassModifiers.getActiveTemporaryModifiers()).toEqual([]);
});

test('a courier preference accepts only a boolean for the sending player', () => {
    expect(format.check([Types.Messages.COURIER_TRAIL, true])).toBe(true);
    expect(format.check([Types.Messages.COURIER_TRAIL, 'true'])).toBe(false);
    expect(format.check([Types.Messages.COURIER_TRAIL, 42, true])).toBe(false);
});

test('a dive takes no coordinates and only moves on a valid scene landing, echoing the jump to the diver', async () => {
    const {player} = setup();
    const {CLIFF_DIVE, TELEPORT, MOVE} = Types.Messages;
    expect(format.check([CLIFF_DIVE, 21, 512])).toBe(false);
    const landing = jest.fn(() => ({x: 21, y: 512}));
    Object.assign(player, {x: 21, y: 504, hasEnteredGame: true, clearTarget: jest.fn(), move_callback: jest.fn(),
        zone_callback: jest.fn(), broadcast_callback: jest.fn(), _super(x, y) {this.x = x; this.y = y;}});
    player.server.isValidPosition = (x, y) => x === 21 && y === 512;
    player.server.server.activity = {meaningful: jest.fn()};
    await player.handleMessage([CLIFF_DIVE]);
    player.server.scenes = new Map([['burrwood-cliff', {landing}]]);
    landing.mockReturnValueOnce(undefined).mockReturnValueOnce({x: 21, y: 513});
    await player.handleMessage([CLIFF_DIVE]);
    await player.handleMessage([CLIFF_DIVE]);
    expect(player).toMatchObject({x: 21, y: 504});
    expect(player.broadcast_callback).not.toHaveBeenCalled();
    expect(player.clearTarget).not.toHaveBeenCalled();
    await player.handleMessage([CLIFF_DIVE]);
    expect(player.connection.close).not.toHaveBeenCalled();
    expect(player.move_callback).toHaveBeenCalledWith(21, 512);
    expect(player.zone_callback).toHaveBeenCalledTimes(1);
    expect(player.server.server.activity.meaningful).toHaveBeenCalledTimes(1);
    const [[jump, ignoreSelf]] = player.broadcast_callback.mock.calls;
    expect(ignoreSelf).toBe(false);
    expect(jump.serialize()).toEqual([TELEPORT, player.id, 21, 512, 'dive']);

    await player.handleMessage([MOVE, 21, 512]);
    const [walk, ignoreWalker] = player.broadcast_callback.mock.calls[1];
    expect(ignoreWalker).toBe(true);
    expect(walk.serialize()).toEqual([MOVE, player.id, 21, 512]);
    expect(player.server.server.activity.meaningful).toHaveBeenCalledTimes(1);
});

test.each(['login', 'quest'])('only earned boots can share a trail after %s, independently of sparks and speed', async source => {
    const {player, session} = setup();
    const share = enabled => player.handleMessage([Types.Messages.COURIER_TRAIL, enabled]);
    player.broadcast = jest.fn();
    player._getBaseState = () => [player.id, player.kind, 1, 2];
    if (source === 'login') session.gameData.quests = {FINISHED: [{id: couriers.id}]};
    await player.handleMessage([Types.Messages.HELLO, 'Player', 1, 1, 'session']);
    if (source === 'quest') {
        await share(true);
        expect(player.broadcast).not.toHaveBeenCalled();
        expect(new Messages.Spawn(player).serialize()[15]).toBe(false);
        player.handleCompletedQuests([{id: couriers.id, noExperience: true}]);
    }
    player.selectedTrail = 'trail:blue-sparks';
    const speed = player.getMoveSpeed();
    await share(true);
    await share(true);
    expect(new Messages.Spawn(player).serialize().slice(12)).toEqual(['trail:blue-sparks', null, false, true]);
    await share(false);
    expect(player.broadcast.mock.calls.map(([packet]) => packet.serialize())).toEqual([
        [Types.Messages.PLAYER_TRAIL, 42, 'trail:blue-sparks', true],
        [Types.Messages.PLAYER_TRAIL, 42, 'trail:blue-sparks', false]
    ]);
    expect(new Messages.Spawn(player).serialize()[15]).toBe(false);
    expect(player.getMoveSpeed()).toBe(speed);
});

test.each([['COMPLETED', 'questKey', 'burrwood'], ['FINISHED', 'id', 'main']])(
    'restores boots from %s on login to any map, preserving boosts and caps',
    async (status, field, mapId) => {
        jest.useFakeTimers();
        try {
            const {player, session} = setup(1.2);
            session.mapId = mapId;
            player.server.id = 'world_' + mapId;
            session.xp = 50;
            session.gameData.quests = {[status]: [{[field]: couriers.id}]};
            await player.handleMessage([Types.Messages.HELLO, 'Player', 1, 1, 'session']);
            expect(player.getMoveSpeed()).toBe(96);
            player.playerClassModifiers.applyTemporaryModifierWithTimeout('moveSpeed', 2, 10000);
            expect(player.getMoveSpeed()).toBe(77);
            expect(await player.playerClassModifiers.getAllModifiers()).toMatchObject({moveSpeed: 2.52});
            player.setMovementSpeedLimit(50);
            expect(player.getMoveSpeed()).toBe(96);
            player.setMovementSpeedLimit(100);
            jest.advanceTimersByTime(10000);
            expect(await player.playerClassModifiers.getAllModifiers()).toMatchObject({moveSpeed: 1.26});
            expect(player.getMoveSpeed()).toBe(96);
            player.level = 300;
            expect(player.getMoveSpeed()).toBe(48);
        } finally {
            jest.useRealTimers();
        }
    }
);

test.each([[50, 50, 96], [75, 75, 64], [100, 100, 48], [undefined, 100, 48], [0, 100, 48], ['75', 100, 48], [Infinity, 100, 48]])(
    'login restores cached preference %p before entering the world', async (saved, expected, duration) => {
        const {player, session} = setup();
        session.movementSpeedLimit = saved;
        player.server.enter_callback.mockImplementation(p => {
            expect(p.movementSpeedLimit).toBe(expected);
            expect(p.getMoveSpeed()).toBe(duration);
        });
        await player.handleMessage([Types.Messages.HELLO, 'Player', 1, 1, 'session']);
        expect(player.connection.close).not.toHaveBeenCalled();
        expect(player.server.enter_callback).toHaveBeenCalledTimes(1);
    }
);

test('map travel copies the saved preference instead of trusting a supplied speed', async () => {
    const source = fs.readFileSync(require.resolve('./ws'), 'utf8');
    const start = source.indexOf("        app.post('/session/:sessionId/teleport'");
    const end = source.indexOf("        app.get('/session/:sessionId'", start);
    let handler;
    const session = {nftId: 'avatar', walletId: 'wallet', movementSpeedLimit: 65};
    const newSession = jest.fn().mockResolvedValue({sessionId: 'new'});
    vm.runInNewContext(source.slice(start, end), {
        app: {post: (_path, fn) => {handler = fn;}}, cache: {get: () => session},
        activePlayer: () => ({}), newSession
    });
    const body = {x: 10, y: 20, map: 'duckville', movementSpeedLimit: 1000};
    const res = {status: jest.fn().mockReturnThis(), send: jest.fn()};
    await handler({params: {sessionId: 'old'}, body}, res);
    expect(newSession).toHaveBeenCalledWith(expect.objectContaining({movementSpeedLimit: 65}), true);
    expect(res.status).toHaveBeenCalledWith(200);
});
