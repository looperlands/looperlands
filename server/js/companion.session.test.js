const fs = require('fs');
const vm = require('vm');
global.Types = {};
jest.mock('./lib/class', () => {
    const exports = {};
    require('vm').runInNewContext(require('fs').readFileSync(require.resolve('./lib/class'), 'utf8'), {exports});
    return exports;
});
const Types = require('../../shared/js/gametypes');
const Messages = require('./message');

const [companionId, companionKind] = Object.entries(Types.Entities)
    .find(([id, kind]) => id.startsWith('NFT_') && Types.isBot(kind));

function setup() {
    const sessions = new Map();
    const cache = {
        get: id => sessions.get(id),
        set: (id, data) => sessions.set(id, structuredClone(data)),
        del: id => sessions.delete(id),
        keys: () => [...sessions.keys()]
    };
    const gameData = {items: {gold: 42}, quests: {}, mobKills: {}, choices: {}};
    const dao = {
        walletHasNFT: jest.fn().mockResolvedValue(true),
        loadAvatarGameData: jest.fn().mockResolvedValue(gameData),
        saveAvatarMapAndCheckpoint: jest.fn()
    };
    const source = fs.readFileSync(require.resolve('./ws'), 'utf8');
    let createSession;
    vm.runInNewContext(source.slice(
        source.indexOf('        async function newSession('),
        source.indexOf("        app.post('/session/:sessionId/teleport'")
    ), {
        app: {post: (path, handler) => {createSession = handler;}},
        self: {socialChat: {isOnline: () => false}},
        canEnterMap: require('./mapaccess').canEnterMap, cache, dao, Types, platformClient: {}, crypto: require('crypto'),
        process: {env: {LOOPWORMS_API_KEY: 'test-key'}}, console: {error: jest.fn()}
    });

    const body = {
        nftId: companionId.replace('NFT_', '0x'), mapId: 'main', xp: 10,
        walletId: 'wallet', owner: 'owner', x: 12, y: 20, name: 'Companion', bot: true
    };
    const res = {status: jest.fn().mockReturnThis(), json: jest.fn(), send: jest.fn()};
    const create = () => createSession({body, headers: {'x-api-key': 'test-key'}}, res);
    return {sessions, cache, dao, gameData, body, res, create};
}

function connectCompanion(cache, sessionId, eventEquipment) {
    const worldModule = {exports: {}};
    vm.runInNewContext(fs.readFileSync(require.resolve('./worldserver'), 'utf8'), {
        module: worldModule,
        require: name => {
            if (name === './lib/class') return {Class: {extend: methods => methods}};
            if (name === 'underscore') return require('underscore');
            return {};
        }
    });
    const owner = {id: 'owner', walletId: 'wallet', hasEnteredGame: true, isBot: () => false};
    const mapId = cache.get(sessionId).mapId;
    const world = Object.assign(Object.create(worldModule.exports), {
        id: 'world_' + mapId, players: {owner}, entities: {owner}, outgoingQueues: {},
        server: {cache, eventEquipment}, addEntity: jest.fn(), enter_callback: jest.fn(),
        map: {isOutOfBounds: () => false, isColliding: () => false}
    });
    world.server.worldsMap = {[mapId]: world};
    world.enter_callback.mockImplementation(player => {
        player.onMove(jest.fn());
        player.onZone(jest.fn());
    });

    const formatModule = {exports: {}};
    vm.runInNewContext(fs.readFileSync(require.resolve('./format'), 'utf8'), {
        exports: formatModule.exports, Class: require('./lib/class').Class,
        require: name => name === 'underscore' ? require('underscore') : Types
    });
    const playerModule = {exports: {}};
    vm.runInNewContext(fs.readFileSync(require.resolve('./player'), 'utf8'), {
        module: playerModule, process: {env: {}}, performance: {now: () => 1000}, clearTimeout,
        Character: {extend: methods => methods}, FormatChecker: function () {},
        require: name => {
            switch (name) {
                case '../../shared/js/gametypes': return Types;
                case './format': return formatModule.exports;
                case './fishingequipment': return require('./fishingequipment');
                case './message': return Messages;
                case './utils': return {randomOrientation: () => 1};
                case './formulas': return {level: xp => 1 + Math.floor(xp / 100), MAX_LEVEL: 9999};
                case './avatarappearance': return require('./avatarappearance');
                case './eventequipment': return {effectiveLevel: () => 999};
                case './discord.js': return {sendMessage: jest.fn()};
                case './gameloglore': return require('./gameloglore');
                case './socialchat': return {gameplayNameFromSession: data => data.name};
                case './dao.js': return {saveAvatarMapAndCheckpoint: jest.fn()};
                case './worldclock': return {syncPlayer: jest.fn()};
                case './looperlandsplatformclient.js': return {LooperLandsPlatformClient: function () {}};
                case './playerclassmodifiers.js': return {PlayerClassModifiers: function () {}};
                case './quests/queststate': return require('./quests/queststate');
                case '../../client/js/couriers-worker': return require('../../client/js/couriers-worker');
                case './quests/playereventbroker.js': return {PlayerEventBroker: function () {
                    this.setPlayer = jest.fn(); this.spawnEvent = jest.fn();
                }};
                default: return {};
            }
        }
    });
    const player = playerModule.exports;
    const connection = {id: 'companion', listen: jest.fn(), onClose: jest.fn(), close: jest.fn(), sendUTF8: jest.fn()};
    connection.close.mockImplementation(() => connection.onClose.mock.calls[0][0]());
    player._super = () => {player.id = connection.id;};
    player.init(connection, world);
    Object.assign(player, {
        resetTimeout: jest.fn(), equipArmor: jest.fn(), equipWeapon: jest.fn(),
        setPosition: (x, y) => Object.assign(player, {x, y}),
        updateHitPoints: jest.fn(), send: jest.fn(), startFlowPolling: jest.fn().mockResolvedValue(),
        clearTarget: jest.fn(), broadcast: jest.fn()
    });
    return {
        player, connection, world, receive: connection.listen.mock.calls[0][0],
        hello: () => connection.listen.mock.calls[0][0]([
            Types.Messages.HELLO, 'Companion', companionKind, Types.Entities.TRANSPARENT_WEAPON, sessionId
        ])
    };
}

test('a companion can join directly after POST /session without the browser session-loading request', async () => {
    const {create, res, cache, dao, gameData, body} = setup();
    await create();
    const {sessionId} = res.send.mock.calls[0][0];
    expect(cache.get(sessionId).newLogin).toBeUndefined();
    const companion = connectCompanion(cache, sessionId);
    await companion.hello();
    expect(companion.connection.close).not.toHaveBeenCalled();
    expect(companion.player.hasEnteredGame).toBe(true);
    expect(companion.player.companionOwnerId).toBe('owner');
    expect(companion.player.send).toHaveBeenCalledWith(expect.arrayContaining([Types.Messages.WELCOME, 'companion']));
    expect(dao.loadAvatarGameData).toHaveBeenCalledWith(body.nftId);
    expect(cache.get(sessionId).gameData).toEqual(gameData);
});

async function burrwoodCompanion(position, ownerPosition = position) {
    const {create, res, cache, body} = setup();
    Object.assign(body, {mapId: 'burrwood'}, position);
    await create();
    const companion = connectCompanion(cache, res.send.mock.calls[0][0].sessionId);
    const {world, player} = companion;
    const owner = Object.assign(world.players.owner, ownerPosition);
    const ServerMap = require('./map');
    const House = require('../world-definitions/burrwood-house');
    world.map = Object.create(ServerMap.prototype);
    world.map.initMap(require('../maps/world_server_burrwood.json'));
    world.map.generateCollisionGrid();
    world.releasePlayerAggro = jest.fn();
    player._getBaseState = () => [player.id, player.kind, player.x, player.y];
    world.scenes = new Map([
        ['collection-doors', new House(world)],
        ['burrwood-mill', require('../world-definitions/burrwood-mill').createScene(world)]
    ]);
    await companion.hello();
    return {...companion, owner, cache};
}

test('a companion follows its owner into the clubhouse, down every floor and back to the square', async () => {
    const {world, player, owner, receive} = await burrwoodCompanion({x: 74, y: 116});
    for (const id of [45, 47, 49, 51, 53, 55, 56, 54, 52, 50, 48, 46]) {
        const checkpoint = world.map.getCheckpoint(id);
        const {tx, ty} = world.map.doors.find(door => checkpoint.contains(door.tx, door.ty));
        const follow = [Types.Messages.SUMMON_FOLLOW, tx, ty];
        const before = {x: player.x, y: player.y};
        await receive(follow);
        expect(player).toMatchObject(before);
        Object.assign(owner, {x: tx, y: ty});
        await receive([Types.Messages.MOVE, tx, ty]);
        expect(player).toMatchObject(before);
        await receive(follow);
        expect(world.map.getSceneAt(player.x, player.y)).toBe(world.map.getSceneAt(tx, ty));
        expect(world.isValidPosition(player.x, player.y)).toBe(true);
        expect(Math.max(Math.abs(player.x - tx), Math.abs(player.y - ty))).toBe(1);
        expect(player.broadcast.mock.calls.at(-1)[0].serialize().slice(0, 5))
            .toEqual([Types.Messages.SPAWN, player.id, player.kind, player.x, player.y]);
    }
    expect(player.zone_callback).toHaveBeenCalledTimes(12);
    expect(world.releasePlayerAggro).toHaveBeenCalledTimes(12);
    expect(player.move_callback).not.toHaveBeenCalled();
});

test.each([[42, 756], [97, 895]])('summoning at %i,%i keeps the companion with its owner on arrival', async (x, y) => {
    const {player, receive} = await burrwoodCompanion({x, y});
    expect(player.hasEnteredGame).toBe(true);
    expect(player).toMatchObject({x, y});
    await receive([Types.Messages.SUMMON_FOLLOW, x, y]);
    expect(player.broadcast.mock.calls[0][0].serialize()).toEqual([Types.Messages.MOVE, player.id, player.x, player.y]);
    expect(player.move_callback).toHaveBeenCalledWith(player.x, player.y);
});

test('a stale summon cannot enter a different floor or follow through a personal passage', async () => {
    const {player, owner, receive, cache} = await burrwoodCompanion({x: 100, y: 770}, {x: 42, y: 756});
    expect(player).toMatchObject({x: 74, y: 116});
    expect(cache.get(player.sessionId).checkpointId).toBe(46);
    await receive([Types.Messages.SUMMON_FOLLOW, owner.x, owner.y]);
    expect(player).toMatchObject({x: 41, y: 755});
    Object.assign(owner, {x: 121, y: 495});
    await receive([Types.Messages.SUMMON_FOLLOW, owner.x, owner.y]);
    expect(player).toMatchObject({x: 41, y: 755});
});

test('only the linked companion can follow a live owner through the door', async () => {
    const {player, owner, receive} = await burrwoodCompanion({x: 74, y: 116});
    Object.assign(owner, {x: 43, y: 767, disconnected: true});
    const follow = [Types.Messages.SUMMON_FOLLOW, owner.x, owner.y];
    await receive(follow);
    owner.disconnected = false;
    player.isBot = () => false;
    await receive(follow);
    expect(player.broadcast).not.toHaveBeenCalled();
    expect(player).toMatchObject({x: 74, y: 116});
});

test('a companion cannot keep a saved checkpoint from another private floor', async () => {
    const {player, cache} = await burrwoodCompanion({x: 42, y: 756, checkpointId: 55});
    expect(player.lastCheckpoint.id).toBe(46);
    expect(cache.get(player.sessionId).checkpointId).toBe(46);
});

test('a companion uses its own platform XP and broadcasts only newly earned forms, including the first', async () => {
    const {create, res, cache, gameData, body} = setup();
    const appearance = {nftId: body.nftId, assetType: 'companion', tokenHash: 'base',
        options: {evolutions: [{level: 4, sprite: 'adult'}, {level: 2, sprite: 'young'}]}};
    gameData.companion = {xp: 99, name: 'Kingfisher', appearance};
    body.f2p = true;
    body.xp = 5000;
    body.avatar = {...appearance, tokenHash: 'forged'};
    await create();
    const {sessionId} = res.send.mock.calls[0][0];
    expect(cache.get(sessionId)).toMatchObject({xp: 99, resolvedName: 'Kingfisher'});
    const {player, hello, world} = connectCompanion(cache, sessionId);
    world.players.owner.level = 999;
    await hello();
    expect(player.level).toBe(1);
    expect(player.avatarAppearance).toBeNull();
    expect(player.broadcast).not.toHaveBeenCalled();
    await player.handleExperience(1);
    await player.handleExperience(1);
    expect(player.broadcast).toHaveBeenCalledTimes(1);
    expect(player.broadcast.mock.calls[0][0].serialize()).toEqual([Types.Messages.AVATAR_APPEARANCE, 'companion',
        {assetType: 'companion', nftId: body.nftId, tokenHash: 'young', evolutionLevel: 2, level: 2, canHoldWeapon: false, ownerId: 'owner'}, true]);
    await player.handleExperience(340);
    expect(player.broadcast).toHaveBeenCalledTimes(2);
    expect(player.broadcast.mock.calls[1][0].serialize()[2]).toMatchObject({evolutionLevel: 4, level: 5});
    expect(player.avatarAppearance).toMatchObject({tokenHash: 'adult', evolutionLevel: 4});
    expect(cache.get(sessionId).xp).toBe(441);
    expect(world.players.owner.level).toBe(999);
});

test('summoning an already evolved companion loads its highest form silently for nearby players', async () => {
    const {create, res, cache, gameData, body} = setup();
    gameData.companion = {xp: 400, appearance: {nftId: body.nftId, assetType: 'companion', tokenHash: 'base',
        options: {evolutions: [{level: 3, sprite: 'young'}, {level: 5, sprite: 'adult'}]}}};
    await create();
    const {player, hello} = connectCompanion(cache, res.send.mock.calls[0][0].sessionId);
    await hello();
    player._getBaseState = () => [player.id, Types.Entities.WARRIOR, 12, 20];
    expect(new Messages.Spawn(player).serialize()[13]).toMatchObject({assetType: 'companion', tokenHash: 'adult', evolutionLevel: 5});
    expect(player.broadcast).not.toHaveBeenCalled();
});

test('companion sessions load platform data even if a caller supplies its own game data', async () => {
    const {create, res, cache, gameData, body} = setup();
    body.avatar = {nftId: body.nftId, assetType: 'companion', tokenHash: 'forged'};
    body.gameData = {items: {gold: 999}};
    await create();
    const {sessionId} = res.send.mock.calls[0][0];
    expect(cache.get(sessionId).gameData).toEqual(gameData);
    expect(cache.get(sessionId).avatar).toBeUndefined();
});

test.each(['reject', 'undefined'])('companion data failure %s returns 503 without creating a session and can be retried', async failure => {
    const {create, res, sessions, dao} = setup();
    if (failure === 'reject') dao.loadAvatarGameData.mockRejectedValueOnce(new Error('platform unavailable'));
    else dao.loadAvatarGameData.mockResolvedValueOnce(undefined);
    await create();
    expect(res.status).toHaveBeenLastCalledWith(503);
    expect(res.send).not.toHaveBeenCalled();
    expect(sessions.size).toBe(0);
    await create();
    expect(res.status).toHaveBeenLastCalledWith(200);
    expect(sessions.size).toBe(1);
});

test('an ordinary avatar still loads data through the browser login flow', async () => {
    const {create, res, body, dao, cache} = setup();
    body.nftId = '0xavatar';
    // The bot flag alone must not change how an avatar session is initialized.
    await create();
    expect(dao.loadAvatarGameData).not.toHaveBeenCalled();
    const {sessionId} = res.send.mock.calls[0][0];
    expect(cache.get(sessionId).gameData).toBeUndefined();
    expect(cache.get(sessionId).newLogin).toBe(true);
});


function delayedEquipment() {
    let finish;
    const pending = new Promise(resolve => {finish = resolve;});
    return {register: jest.fn(() => pending), unregister: jest.fn(), finish};
}

test('immediate companion follow packets wait for HELLO and keep the latest owner position', async () => {
    const {create, res, cache} = setup();
    await create();
    const equipment = delayedEquipment();
    const {player, connection, world, hello, receive} = connectCompanion(cache, res.send.mock.calls[0][0].sessionId, equipment);
    const joining = hello();
    await receive([Types.Messages.SUMMON_FOLLOW, 12, 20]);
    await receive([Types.Messages.SUMMON_FOLLOW, 40, 50]);
    expect(player.hasEnteredGame).toBe(false);
    expect(player.move_callback).toBeUndefined();
    equipment.finish();
    await joining;

    expect(connection.close).not.toHaveBeenCalled();
    expect(player.hasEnteredGame).toBe(true);
    expect(player).toMatchObject({x: 39, y: 49});
    expect(player.move_callback).toHaveBeenCalledTimes(1);
    expect(player.broadcast.mock.invocationCallOrder[0]).toBeGreaterThan(player.playerEventBroker.setPlayer.mock.invocationCallOrder[0]);
    expect(player.broadcast.mock.calls[0][0].serialize()).toEqual([Types.Messages.MOVE, player.id, 39, 49]);
    expect(world.players[player.id]).toBe(player);
    expect(player.pendingCompanionFollow).toBeUndefined();

    await receive([Types.Messages.SUMMON_FOLLOW, 45, 55]);
    expect(player).toMatchObject({x: 44, y: 54});
    expect(player.move_callback).toHaveBeenCalledTimes(2);
    expect(player.zone_callback).toHaveBeenCalledTimes(2);
});

test('disconnect during companion registration cannot leave a frozen spawn or restore registration', async () => {
    const {create, res, cache} = setup();
    await create();
    const equipment = delayedEquipment();
    const {player, connection, world, hello, receive} = connectCompanion(cache, res.send.mock.calls[0][0].sessionId, equipment);
    const joining = hello();
    await receive([Types.Messages.SUMMON_FOLLOW, 40, 50]);
    connection.onClose.mock.calls[0][0]();
    // Model registration completing after disconnect cleanup already ran.
    equipment.unregister.mockClear();
    equipment.finish();
    await joining;

    expect(equipment.unregister).toHaveBeenCalledWith(player);
    expect(world.addEntity).not.toHaveBeenCalled();
    expect(world.enter_callback).not.toHaveBeenCalled();
    expect(world.players[player.id]).toBeUndefined();
    expect(player.send).not.toHaveBeenCalled();
    expect(player.hasEnteredGame).toBe(false);
    expect(player.pendingCompanionFollow).toBeUndefined();
    await receive([Types.Messages.SUMMON_FOLLOW, 45, 55]);
    expect(player.move_callback).toBeUndefined();
});

test.each(['before HELLO', 'ordinary avatar', 'other action', 'malformed follow'])(
    'early packets remain invalid for %s', async scenario => {
        const {create, res, cache} = setup();
        await create();
        const equipment = delayedEquipment();
        const {player, connection, world, hello, receive} = connectCompanion(cache, res.send.mock.calls[0][0].sessionId, equipment);
        const joining = scenario === 'before HELLO' ? Promise.resolve() : hello();
        if (scenario === 'ordinary avatar') player.isBot = () => false;
        const action = scenario === 'other action' ? Types.Messages.MOVE : Types.Messages.SUMMON_FOLLOW;
        const packet = [action, 40, scenario === 'malformed follow' ? 'invalid' : 50];
        await receive(packet);
        equipment.finish();
        await joining;
        const reason = scenario === 'malformed follow'
            ? 'Invalid SUMMON_FOLLOW message format: ' : 'Invalid handshake message: ';
        expect(connection.close).toHaveBeenCalledWith(reason + packet);
        expect(world.addEntity).not.toHaveBeenCalled();
        expect(player.hasEnteredGame).toBe(false);
    }
);


test('failed companion equipment registration discards buffered follow without entering the world', async () => {
    const {create, res, cache} = setup();
    await create();
    let reject;
    const equipment = {register: () => new Promise((resolve, fail) => {reject = fail;}), unregister: jest.fn()};
    const {player, connection, world, hello, receive} = connectCompanion(cache, res.send.mock.calls[0][0].sessionId, equipment);
    const joining = hello();
    await receive([Types.Messages.SUMMON_FOLLOW, 40, 50]);
    reject(new Error('equipment unavailable'));
    await joining;
    expect(connection.close).toHaveBeenCalledWith('Event equipment service unavailable. Please reconnect.');
    expect(world.addEntity).not.toHaveBeenCalled();
    expect(player.hasEnteredGame).toBe(false);
    expect(player.pendingCompanionFollow).toBeUndefined();
    expect(player.move_callback).toBeUndefined();
});
