const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {setImmediate: nextEventLoopTurn} = require('timers');

const source = fs.readFileSync(require.resolve('./game'), 'utf8');
const settle = () => new Promise(nextEventLoopTurn);

function deferred() {
    let resolve, reject;
    const promise = new Promise((done, fail) => {resolve = done; reject = fail;});
    return {promise, resolve, reject};
}

function setup() {
    const modules = {}, requests = [], polls = [];
    const axios = {
        put: jest.fn(() => {const request = deferred(); requests.push(request); return request.promise;}),
        get: jest.fn(() => {const request = deferred(); polls.push(request); return request.promise;}),
    };
    const sandbox = {
        axios, Date, setTimeout, clearTimeout,
        console: {log: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn()},
        document: {activeElement: null},
        $: () => ({hasClass: () => false, filter: () => ({length: 0})}),
        Types: {Orientations: {LEFT: 1, RIGHT: 2, UP: 3, DOWN: 4}},
        define(dependencies, factory) {
            modules.current = typeof dependencies === 'function' ? dependencies()
                : factory(...dependencies.map(name => modules[name] || function () {}));
        },
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, 'lib/class.js'), 'utf8'), sandbox);
    for (const name of ['entity', 'transition', 'character', 'updater', 'game']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, name + '.js'), 'utf8'), sandbox);
        modules[name] = modules.current;
    }
    const player = Object.assign(Object.create(modules.character.prototype), {
        id: 1, name: 'Local', classEmoji: '', x: 0, y: 0, gridX: 0, gridY: 0,
        path: null, newDestination: null, moveSpeed: 120, movement: new modules.transition(),
        checkAggro: jest.fn(), walk(orientation) {this.orientation = orientation;}, idle: jest.fn(),
        setAttackRate: jest.fn(),
    });
    const remote = {id: 2, name: 'Remote', classEmoji: '', moveSpeed: 80, setAttackRate: jest.fn()};
    const game = Object.assign(Object.create(modules.game.prototype), {
        player, entities: {1: player, 2: remote}, started: true, playerPositionReady: true,
        client: {connection: {connected: true}}, sessionId: 'session/one', mapId: 'main',
        currentTime: 0, keyboardMovement: false,
        combatPrototype: {state: {live: true}, locked: () => false, connect: jest.fn()},
        app: {hideChat: jest.fn(), settings: {getMovementSpeedLimit: () => 75}},
        renderer: {renderFrame: jest.fn()}, toolImpactFeedback: {render: jest.fn()},
        gamepadListener: {update: jest.fn()}, updateCursorLogic: jest.fn(), canUseCenteredCamera: () => false,
        showNotification: jest.fn(), forEachEntity: callback => callback(player),
    });
    const updater = Object.assign(Object.create(modules.updater.prototype), {game});
    game.updater = {update() {updater.updateCharacter(player); updater.updateTransitions();}};
    const KeyboardHandler = vm.runInContext(fs.readFileSync(require.resolve('./keyboardhandler'), 'utf8') + '\nKeyBoardHandler;', sandbox);
    const keyboard = Object.assign(Object.create(KeyboardHandler.prototype), {game, app: game.app});
    function frame(time) {jest.setSystemTime(time); game.tick();}
    return {game, player, remote, axios, requests, polls, frame, keyboard, sandbox};
}

beforeEach(() => {jest.useFakeTimers(); jest.setSystemTime(0);});
afterEach(() => {jest.useRealTimers();});

test('the authoritative limit updates only the local avatar and unchanged preferences do not repeat the request', async () => {
    const {game, player, remote, axios, requests} = setup();
    const applied = game.setMovementSpeedLimit(75);
    game.setMovementSpeedLimit(75);
    expect(axios.put).toHaveBeenCalledTimes(1);
    expect(axios.put).toHaveBeenCalledWith('/session/session%2Fone/movement-speed-limit',
        {movementSpeedLimit: 75, position: {x: 0, y: 0}}, {timeout: 3000});
    expect(player.moveSpeed).toBe(120);
    requests[0].resolve({data: {movementSpeedLimit: 75, moveSpeed: 64}});
    await applied;
    expect(player.moveSpeed).toBe(64);
    expect(remote.moveSpeed).toBe(80);
    expect(game.movementSpeedLimitSync).toBeNull();
    game.setMovementSpeedLimit(75);
    expect(axios.put).toHaveBeenCalledTimes(1);
});

test('a moving avatar completes its current tile before requesting a limit and does not continue the old route', async () => {
    const {game, player, axios, requests, frame, keyboard} = setup();
    const stopped = jest.fn();
    player.onStopPathing(stopped);
    player.followPath([[0, 0], [1, 0], [2, 0]]);
    frame(0); frame(60);
    expect(player.x).toBe(8);
    game.setMovementSpeedLimit(75);
    expect(axios.put).not.toHaveBeenCalled();
    expect(keyboard.movementIsBlocked()).toBe(true);
    game.click({x: 4, y: 0});
    expect(game.app.hideChat).not.toHaveBeenCalled();
    frame(119);
    expect(axios.put).not.toHaveBeenCalled();
    frame(120);
    expect(stopped).toHaveBeenCalledWith(1, 0);
    expect(player.x).toBe(16);
    expect(player.isMoving()).toBe(false);
    expect(axios.put).toHaveBeenCalledWith(expect.any(String),
        {movementSpeedLimit: 75, position: {x: 1, y: 0}}, expect.any(Object));
    requests[0].resolve({data: {movementSpeedLimit: 75, moveSpeed: 64}});
    await settle();
    frame(240);
    expect(player.x).toBe(16);
    expect(player.moveSpeed).toBe(64);
    expect(keyboard.movementIsBlocked()).toBe(false);
});

test('a completed tile awaiting a reroute is finished before syncing and its late worker response cannot restart movement', async () => {
    const {game, player, axios, requests, frame} = setup();
    const route = deferred(), stopped = jest.fn();
    player.onRequestPath(() => route.promise);
    player.onStopPathing(stopped);
    player.followPath([[0, 0], [1, 0], [2, 0]]);
    player.continueTo(3, 0);
    frame(0); frame(120);
    expect(player.isMoving()).toBe(true);
    expect(player.movement.inProgress).toBe(false);
    expect(player.pendingPathRequestId).not.toBeNull();
    const applied = game.setMovementSpeedLimit(50);
    expect(stopped).toHaveBeenCalledWith(1, 0);
    expect(player.path).toBeNull();
    expect(axios.put).toHaveBeenCalledTimes(1);
    route.resolve([[1, 0], [2, 0], [3, 0]]);
    await settle();
    expect(player.path).toBeNull();
    requests[0].resolve({data: {movementSpeedLimit: 50, moveSpeed: 96}});
    await applied;
    expect(game.movementSpeedLimitSync).toBeNull();
    expect(player.moveSpeed).toBe(96);
});

test('rapid choices are serialized and only the latest pending choice is sent next', async () => {
    const {game, player, axios, requests} = setup();
    const first = game.setMovementSpeedLimit(75);
    game.setMovementSpeedLimit(50);
    game.setMovementSpeedLimit(100);
    expect(axios.put).toHaveBeenCalledTimes(1);
    requests[0].resolve({data: {movementSpeedLimit: 75, moveSpeed: 64}});
    await first;
    expect(axios.put).toHaveBeenCalledTimes(2);
    expect(axios.put.mock.calls.map(([, body]) => body.movementSpeedLimit)).toEqual([75, 100]);
    expect(game.movementSpeedLimitSync).toBeTruthy();
    requests[1].resolve({data: {movementSpeedLimit: 100, moveSpeed: 48}});
    await settle();
    expect(player.moveSpeed).toBe(48);
    expect(game.movementSpeedLimitSync).toBeNull();
});

test.each(['before', 'during'])('a poll started %s a limit change cannot restore stale local speed, while remote updates still apply', async timing => {
    const {game, player, remote, requests, polls} = setup();
    if (timing === 'before') game.getServerInfo();
    const applied = game.setMovementSpeedLimit(75);
    if (timing === 'during') game.getServerInfo();
    requests[0].resolve({data: {movementSpeedLimit: 75, moveSpeed: 64}});
    await applied;
    polls[0].resolve({data: {characterInfo: {
        1: {moveSpeed: 24, attackRate: 700, stealth: 2, hitPoints: 99, maxHitPoints: 100, classEmoji: ''},
        2: {moveSpeed: 60, attackRate: 900, stealth: 1, hitPoints: 80, maxHitPoints: 100, classEmoji: ''},
    }}});
    await settle();
    expect(player.moveSpeed).toBe(64);
    expect(player.hitPoints).toBe(99);
    expect(player.setAttackRate).toHaveBeenCalledWith(700);
    expect(remote.moveSpeed).toBe(60);
    expect(remote.hitPoints).toBe(80);
});

test('a reply from an old session cannot change speed or release the new session request', async () => {
    const {game, player, requests} = setup();
    const oldRequest = game.setMovementSpeedLimit(75);
    game.sessionId = 'session/two';
    game.client = {connection: {connected: true}};
    const newRequest = game.setMovementSpeedLimit(50);
    const activeSync = game.movementSpeedLimitSync;
    requests[0].resolve({data: {movementSpeedLimit: 75, moveSpeed: 64}});
    await oldRequest;
    expect(player.moveSpeed).toBe(120);
    expect(game.movementSpeedLimitSync).toBe(activeSync);
    requests[1].resolve({data: {movementSpeedLimit: 50, moveSpeed: 96}});
    await newRequest;
    expect(player.moveSpeed).toBe(96);
    expect(game.movementSpeedLimitSync).toBeNull();
});

test('a position mismatch retries after 100ms and applies once the final socket step has arrived', async () => {
    const {game, player, axios, requests, frame, keyboard} = setup();
    const first = game.setMovementSpeedLimit(75);
    requests[0].reject({response: {status: 409}});
    await first;
    expect(game.showNotification).not.toHaveBeenCalled();
    expect(keyboard.movementIsBlocked()).toBe(true);
    frame(99);
    expect(axios.put).toHaveBeenCalledTimes(1);
    frame(100);
    expect(axios.put).toHaveBeenCalledTimes(2);
    requests[1].resolve({data: {movementSpeedLimit: 75, moveSpeed: 64}});
    await settle();
    expect(player.moveSpeed).toBe(64);
    expect(keyboard.movementIsBlocked()).toBe(false);
});

test('disposing the socket during a request releases the pending change without applying its response', async () => {
    const {game, player, requests} = setup();
    const applied = game.setMovementSpeedLimit(75);
    game.client.connection = null;
    requests[0].resolve({data: {movementSpeedLimit: 75, moveSpeed: 64}});
    await expect(applied).resolves.toBeUndefined();
    expect(game.movementSpeedLimitSync).toBeNull();
    expect(player.moveSpeed).toBe(120);
    expect(game.showNotification).not.toHaveBeenCalled();
});

test('a failed request releases movement and offers another save without changing speed', async () => {
    const {game, player, requests, keyboard} = setup();
    const applied = game.setMovementSpeedLimit(75);
    expect(keyboard.movementIsBlocked()).toBe(true);
    requests[0].reject(new Error('Network unavailable'));
    await applied;
    expect(game.movementSpeedLimitSync).toBeNull();
    expect(keyboard.movementIsBlocked()).toBe(false);
    expect(player.moveSpeed).toBe(120);
    expect(game.showNotification).toHaveBeenCalledWith('Could not apply your movement speed limit. Please save it again.');
    game.setMovementSpeedLimit(75);
    expect(requests).toHaveLength(2);
    requests[1].resolve({data: {movementSpeedLimit: 75, moveSpeed: 64}});
    await settle();
});

test('turtle surfing omits the client position guard because the server moves the rider independently', async () => {
    const {game, player, axios, requests} = setup();
    player.surfPose = true;
    const applied = game.setMovementSpeedLimit(50);
    expect(axios.put).toHaveBeenCalledWith(expect.any(String), {movementSpeedLimit: 50}, expect.any(Object));
    requests[0].resolve({data: {movementSpeedLimit: 50, moveSpeed: 96}});
    await applied;
    expect(player.moveSpeed).toBe(96);
});

test('WELCOME restores the saved preference only after the new spawn position is ready', async () => {
    const {game, player, axios, requests, sandbox} = setup();
    let welcome;
    game.client.onWelcome = callback => {welcome = callback;};
    game.playerPositionReady = false;
    game.reviving = true;
    game.storage = {incrementRevives: jest.fn()};
    game.map = {preloadNearDoors: jest.fn()};
    game.renderer.getEntityBoundingRect = () => ({});
    Object.assign(game.app, {hideDeath: jest.fn(), initEquipmentIcons: jest.fn()});
    game.app.settings.getReducedMotion = () => false;
    game.audioManager = {updateMusic: jest.fn(), playSound: jest.fn()};
    for (const method of ['prepareRevivedPlayer', 'applyAvatarAppearance', 'updateBars', 'resetCamera',
        'updatePlateauMode', 'syncWorldTime', 'addEntity', 'startScenePolling', 'handleScene', 'renderStatistics']) {
        game[method] = jest.fn();
    }
    const start = source.indexOf('this.client.onWelcome(');
    const end = source.indexOf('                    if (!self.storage.hasAlreadyPlayed()) {', start);
    const trail = {publish: jest.fn()};
    vm.runInNewContext(source.slice(start, end).replace('this.client.onWelcome', 'self.client.onWelcome') + '});',
        {self: game, WorldScenery: {trail}, setTimeout: jest.fn(), clearTimeout, console: sandbox.console});
    game.setMovementSpeedLimit(75);
    expect(axios.put).not.toHaveBeenCalled();
    welcome(1, 'Local', 12, 20, 200, 'Explorer', 1234);
    expect(trail.publish).toHaveBeenCalledWith(game);
    expect(player.gridX).toBe(12);
    expect(player.gridY).toBe(20);
    expect(axios.put).toHaveBeenCalledWith(expect.any(String),
        {movementSpeedLimit: 75, position: {x: 12, y: 20}}, expect.any(Object));
    requests[0].resolve({data: {movementSpeedLimit: 75, moveSpeed: 64}});
    await settle();
    expect(player.moveSpeed).toBe(64);
});

describe('snow cover for sliding', () => {
    function snowyTown() {
        const {game} = setup();
        const scene = {id: '624', weatherExposure: 'outdoor'};
        game.map = {
            mapId: 'main', isLoaded: true, width: 10,
            getCurrentScene: () => scene,
            isOutOfBounds: (x, y) => x < 0 || x >= 10 || y < 0 || y >= 6,
        };
        game.snowCover = {mapId: 'main', sceneId: '624', cells: new Set([23, 24])};
        return {game, scene};
    }

    test('only covered land tiles count, even when an out-of-bounds coordinate aliases a covered cell', () => {
        const {game} = snowyTown();
        expect(game.isSnowCovered(3, 2)).toBe(true);
        expect(game.isSnowCovered(2, 3)).toBe(false);
        expect(game.isSnowCovered(13, 1)).toBe(false);

        game.map.waterSurfaces = {sample: (x, y) => x === 56 && y === 40 ? {depth: .3} : null};
        expect(game.isSnowCovered(3, 2)).toBe(false);
        expect(game.isSnowCovered(4, 2)).toBe(true);
    });

    test('a previous frame cannot enable sliding indoors or after changing scenes or maps', () => {
        const {game, scene} = snowyTown();
        scene.weatherExposure = 'indoor';
        expect(game.isSnowCovered(3, 2)).toBe(false);
        scene.weatherExposure = 'outdoor';
        scene.id = '628';
        expect(game.isSnowCovered(3, 2)).toBe(false);
        scene.id = '624';
        game.map.mapId = 'm88n';
        expect(game.isSnowCovered(3, 2)).toBe(false);
    });

    test('sliding stays off while the map loads and after the renderer clears the snow', () => {
        const {game} = snowyTown();
        game.map.isLoaded = false;
        expect(game.isSnowCovered(3, 2)).toBe(false);
        game.map.isLoaded = true;
        game.snowCover = undefined;
        expect(game.isSnowCovered(3, 2)).toBe(false);
    });
});
