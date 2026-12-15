const fs = require('fs'), vm = require('vm');
global.Types = {};
const Types = require('../../shared/js/gametypes');
function setup() {
    let methods;
    const worldClock = {syncPlayer: jest.fn()};
    const save = jest.fn();
    function PlayerClass() {}
    vm.runInNewContext(fs.readFileSync(require.resolve('./player'), 'utf8'), {
        module: {exports: {}}, process: {env: {}}, console, FormatChecker: function () {}, performance: {now: () => 1000},
        Character: {extend: value => {methods = value; return PlayerClass;}},
        require: name => {
            if (name === '../../shared/js/gametypes') return Types;
            if (name === './format') return {check: () => true};
            if (name === './worldclock') return worldClock;
            if (name === './dao.js') return {saveAvatarMapAndCheckpoint: save};
            if (name === './message') return {Teleport: function () {}};
            if (name === './localdooraccess') return {allowAll: () => false};
            if (name === './quests/playereventbroker.js') return {PlayerEventBroker: function () {this.spawnEvent = jest.fn();}};
            if (name === './looperlandsplatformclient.js') return {LooperLandsPlatformClient: function () {}};
            return {};
        }
    });
    const player = Object.assign(new PlayerClass(), methods, {_super: () => {}});
    const connection = {id: 42, listen: jest.fn(), onClose: jest.fn(), close: jest.fn(), sendUTF8: jest.fn()};
    const world = Object.fromEntries(['addEntity', 'addPlayer', 'enter_callback', 'pushRelevantEntityListTo', 'pushToggledLayersTo', 'pushTileStagesTo'].map(key => [key, jest.fn()]));
    player.init(connection, world);
    Object.assign(player, {hasEnteredGame: true, isDead: true, sessionId: 'same-session', lastCheckpoint: {id: 3},
        id: 42, level: 9, weapon: 'same-weapon', resetTimeout: jest.fn(), clearTarget: jest.fn(),
        updatePosition: jest.fn(() => {player.x = 12; player.y = 20;}),
        updateHitPoints: jest.fn(() => {player.hitPoints = 200;}), send: jest.fn(), startFlowPolling: jest.fn().mockResolvedValue()});
    return {player, world, receive: connection.listen.mock.calls[0][0], connection, worldClock, save};
}

test('only a valid visit or approved landing updates both the respawn and the reconnect session', async () => {
    const {player, world, receive, save} = setup();
    const Checkpoint = require('./checkpoint');
    const walk = new Checkpoint(7, 4, 5, 2, 2), arrival = new Checkpoint(8, 24, 35, 3, 3);
    const cache = new Map([[player.sessionId, {nftId: 'local', mapId: 'one', checkpointId: 3}]]);
    world.server = {cache};
    world.map = {
        getCheckpoint: id => id === 7 ? walk : arrival,
        getCheckpointAt: (x, y) => arrival.contains(x, y) ? arrival : undefined,
        getDoorTrigger: () => 'gate', getRequiredNFT: () => undefined
    };
    world.checkTriggerActive = jest.fn(() => false);
    world.isValidPosition = () => true;
    world.handlePlayerVanish = jest.fn();
    Object.assign(player, {nftId: 'local', mapId: 'one', x: 4, y: 5, broadcast: jest.fn(),
        setPosition(x, y) {Object.assign(this, {x, y});}});
    await receive([Types.Messages.CHECK, 7]); // Still dead.
    player.isDead = false;
    await receive([Types.Messages.CHECK, 8]); // Outside the claimed zone.
    expect(save).not.toHaveBeenCalled();
    await receive([Types.Messages.CHECK, 7]);
    expect(save).toHaveBeenCalledWith('local', 'one', 7);
    const ride = () => receive([Types.Messages.TELEPORT, 25, 36]);
    await ride();
    expect(player.lastCheckpoint).toBe(walk);
    expect(cache.get(player.sessionId).checkpointId).toBe(7);
    world.checkTriggerActive.mockReturnValue(true);
    await ride();
    expect(player.lastCheckpoint).toBe(arrival);
    expect(cache.get(player.sessionId).checkpointId).toBe(8);
    expect(save).toHaveBeenLastCalledWith('local', 'one', 8);
    await receive([Types.Messages.CHECK, 8]);
    expect(save).toHaveBeenCalledTimes(2);
});

test('dead HELLO revives in the same authenticated session at the server checkpoint exactly once', async () => {
    const {player, world, receive, connection, worldClock} = setup();
    await receive([Types.Messages.HELLO, 'ignored', 'ignored', 'ignored', 'same-session']);
    expect(player).toMatchObject({isDead: false, id: 42, level: 9, weapon: 'same-weapon', x: 12, y: 20});
    expect(player.send).toHaveBeenCalledWith([Types.Messages.WELCOME, 42, undefined, 12, 20, 200, undefined, 1000]);
    expect(worldClock.syncPlayer).toHaveBeenCalledWith(player);
    expect(world.addEntity).toHaveBeenCalledWith(player);
    expect(world.addPlayer).not.toHaveBeenCalled();
    expect(world.enter_callback).not.toHaveBeenCalled();
    expect(player.playerEventBroker.spawnEvent).toHaveBeenCalledWith(player, 3);
    expect(player.revive()).toBe(false);
    expect(world.addEntity).toHaveBeenCalledTimes(1);
    expect(connection.close).not.toHaveBeenCalled();
});

test('dead players cannot move or replace the authenticated session', async () => {
    const {player, world, receive} = setup();
    await receive([Types.Messages.MOVE, 99, 99]);
    await receive([Types.Messages.HELLO, '', '', '', 'other-session']);
    expect(player.isDead).toBe(true);
    expect(world.addEntity).not.toHaveBeenCalled();
    expect(player.updatePosition).not.toHaveBeenCalled();
});

test('spawn flows wait for their handlers and are skipped if another death intervenes', async () => {
    const {player} = setup();
    let resolve;
    player.startFlowPolling = () => new Promise(done => {resolve = done;});
    expect(player.revive()).toBe(true);
    expect(player.playerEventBroker.spawnEvent).not.toHaveBeenCalled();
    player.isDead = true;
    resolve(); await Promise.resolve();
    expect(player.playerEventBroker.spawnEvent).not.toHaveBeenCalled();
});

test('a surf revive uses the dock once and retains the ordinary checkpoint for later deaths', () => {
    const {player}=setup();
    player.revivePosition={x:39,y:274};
    player.setPosition=(x,y)=>Object.assign(player,{x,y});
    player.revive();
    expect(player).toMatchObject({x:39,y:274,revivePosition:null});
    expect(player.updatePosition).not.toHaveBeenCalled();
    player.isDead=true;
    player.revive();
    expect(player).toMatchObject({x:12,y:20});
});
