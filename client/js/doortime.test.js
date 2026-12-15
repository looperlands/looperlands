const fs = require('fs');
const path = require('path');
const vm = require('vm');
const WorldTime = require('./worldtime-worker');
const at = hour => hour / 24 * WorldTime.duration;

test.each([
    ['08:00-18:00', 7.99, false], ['08:00-18:00', 8, true],
    ['08:00-18:00', 17.99, true], ['08:00-18:00', 18, false],
    ['22:00-06:00', 22, true], ['22:00-06:00', 0, true],
    ['22:00-06:00', 5.99, true], ['22:00-06:00', 6, false],
    ['22:00-06:00', 21.99, false], ['00:00-00:00', 12, true],
    ['08:30-09:15', 8.5, true], ['08:30-09:15', 9.25, false],
    [undefined, 12, true], ['', 12, false], ['24:00-06:00', 0, false],
    ['08:60-18:00', 12, false], ['bad', 12, false], [null, 12, false],
])('%s at game hour %s permits entry: %s', (range, hour, allowed) => {
    expect(WorldTime.isInRange(at(hour), range)).toBe(allowed);
});

test('opening hours repeat each game day, including before the clock epoch', () => {
    expect(WorldTime.isInRange(at(8) + WorldTime.duration * 3, '08:00-18:00')).toBe(true);
    expect(WorldTime.isInRange(at(-1), '22:00-06:00')).toBe(true);
});

function loadDefinition(file, dependencies = {}, globals = {}) {
    let definition;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), {
        Class: {extend: value => value},
        define: (names, factory) => {definition = factory(...names.map(name => dependencies[name] || {}));},
        ...globals,
    });
    return definition;
}

test.each([0, 1])('map loading preserves opening hours for entrance type %s', p => {
    const map = Object.create(loadDefinition('map.js', {}, {
        _: require('underscore'), Types: {Orientations: {DOWN: 4}},
    }));
    map.width = 100;
    const doors = map._getDoors({doors: [{x: 10, y: 20, tx: 30, ty: 40, p,
        ttime_range: '22:00-06:00', ttime_message: 'Opens at night.', ttravel_prompt: 'Climb to the roof?'}]});
    const dest = doors[map.GridPositionToTileIndex(10, 20)];
    expect(dest.timeRange).toBe('22:00-06:00');
    expect(dest.time_message).toBe('Opens at night.');
    expect(dest.travelPrompt).toBe('Climb to the roof?');
    expect(dest.portal).toBe(p === 1);
});

function entrance(dest, hour = 12) {
    const game = Object.create(loadDefinition('game.js', {'worldtime-worker': WorldTime}));
    const axios = {get: jest.fn(() => Promise.resolve({data: true})),
        post: jest.fn(() => Promise.resolve({status: 200, data: {sessionId: 'next'}}))};
    const window = {location: {}, open: jest.fn(), sessionStorage: {setItem: jest.fn()}};
    let stop, visible = false;
    Object.assign(game, {
        getLiveWorldTime: () => at(hour), showNotification: jest.fn(), travelToMap: jest.fn(),
        handleScene: jest.fn(), isItemAt: () => false, updatePos: jest.fn(),
        app: {isMapTransitionVisible: () => visible, setMapTransition: jest.fn(active => {visible = active;})},
        map: {isDoor: () => true, getDoorDestination: () => dest, getCurrentTrigger: () => undefined},
        player: {gridX: 10, gridY: 20, hasTarget: () => false, forEachAttacker: jest.fn(),
            onStopPathing: callback => {stop = callback;}},
    });
    // Register the real stop-pathing callback without connecting to a live server.
    const source = fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8');
    const start = source.indexOf('self.player.onStopPathing(function');
    const end = source.indexOf('self.player.onRequestPath', start);
    vm.runInNewContext(source.slice(start, end), {self: game, axios, window, Chest: function () {}});
    return {game, axios, window, stop: () => stop(10, 20)};
}

test('a travel prompt waits for confirmation and rechecks the player position before moving', () => {
    const {game, stop} = entrance({x: 30, y: 40, travelPrompt: 'Climb?'});
    game.travelThroughLocalDoor = jest.fn();
    game.app.confirmTravel = jest.fn();
    stop();
    expect(game.app.confirmTravel).toHaveBeenCalledWith('Climb?', expect.any(Function));
    expect(game.travelThroughLocalDoor).not.toHaveBeenCalled();
    game.player.gridX++;
    game.app.confirmTravel.mock.calls[0][1]();
    expect(game.travelThroughLocalDoor).not.toHaveBeenCalled();
    game.player.gridX--;
    stop();
    game.app.confirmTravel.mock.calls[1][1]();
    expect(game.travelThroughLocalDoor).toHaveBeenCalledTimes(1);
});

test('closed hours block cross-map travel and other gate requests with a custom message', () => {
    const {game, axios, stop} = entrance({map: 'main', nft: 'token', timeRange: '22:00-06:00', time_message: 'Closed.'});
    stop();
    expect(axios.get).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
    expect(game.showNotification).toHaveBeenCalledWith('Closed.');
});

test.each([undefined, '08:00-18:00'])('open or unrestricted hours preserve NFT and trigger checks (%s)', async timeRange => {
    const {game, axios, window, stop} = entrance({map: 'main', nft: 'token', triggerId: 'switch', timeRange});
    stop();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(game.travelToMap).toHaveBeenCalledTimes(1);
    expect(axios.post).not.toHaveBeenCalled();
    expect(window.location.href).toBeUndefined();
});

test('cross-map travel hands the destination to the running client without writing browser storage', () => {
    const destination = {map: 'main', x: 12, y: 25};
    const {game, window, stop} = entrance(destination);
    stop();
    expect(game.travelToMap).toHaveBeenCalledWith(destination);
    expect(window.sessionStorage.setItem).not.toHaveBeenCalled();
    expect(window.location.href).toBeUndefined();
});

test('cross-map travel does not depend on browser storage', () => {
    const {game, window, stop} = entrance({map: 'main'});
    window.sessionStorage.setItem.mockImplementation(() => {throw new Error('Storage disabled');});
    stop();
    expect(game.travelToMap).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBeUndefined();
});

test('hours are checked again if an ownership request finishes after closing', async () => {
    const {game, axios, stop} = entrance({map: 'main', nft: 'token', timeRange: '08:00-18:00'});
    stop();
    game.getLiveWorldTime = () => at(18);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(axios.post).not.toHaveBeenCalled();
    expect(game.showNotification).toHaveBeenCalledWith('This entrance is closed at this time of day.');
});

test('closed hours prevent HTTP redirects and fall back to the general gate message', () => {
    const {game, window, stop} = entrance({http_redirect: 'https://example.com', timeRange: '22:00-06:00', message: 'Come back tonight.'});
    stop();
    expect(window.open).not.toHaveBeenCalled();
    expect(game.showNotification).toHaveBeenCalledWith('Come back tonight.');
});

test.each([true, false])('local door travel moves the player under cover and waits for a drawn frame (portal=%s)', async portal => {
    const {game, stop} = entrance({x: 30, y: 40, portal, timeRange: '08:00-18:00'});
    Object.assign(game.player, {cancelPath: jest.fn(), checkAreaExit: jest.fn(), turnTo: jest.fn(),
        setGridPosition(x, y) {this.gridX = x; this.gridY = y;}});
    let cover, draw;
    const covered = new Promise(resolve => {cover = resolve;});
    const drawn = new Promise(resolve => {draw = resolve;});
    const setOverlay = game.app.setMapTransition.getMockImplementation();
    game.app.setMapTransition.mockImplementation(active => {setOverlay(active); return active ? covered : undefined;});
    Object.assign(game, {
        client: {sendTeleport: jest.fn()}, renderer: {whenNextFrameDrawn: () => drawn}, assignBubbleTo: jest.fn(),
        registerEntityPosition: jest.fn(), unregisterEntityPosition: jest.fn(), handleTrigger: jest.fn(),
        canUseCenteredCamera: () => true, focusPlayer: jest.fn(), resetZone: jest.fn(),
        updatePlateauMode: jest.fn(), audioManager: {playSound: jest.fn(), updateMusic: jest.fn()},
    });
    game.map.getCurrentTrigger = player => player.gridX === 10 ? {id: 'source'} : {id: 'arrival'};
    game.map.getCurrentCheckpoint = player => player.gridX === 30 ? {id: 8} : undefined;
    const travel = jest.spyOn(game, 'travelThroughLocalDoor');
    stop();
    stop();
    expect(travel).toHaveBeenCalledTimes(1);
    expect(game.client.sendTeleport).not.toHaveBeenCalled();
    expect(game.handleTrigger).not.toHaveBeenCalled();
    cover();
    await new Promise(setImmediate);
    expect(game.client.sendTeleport).toHaveBeenCalledWith(30, 40);
    expect(game.player.lastCheckpoint).toEqual({id: 8});
    expect(game.handleTrigger).toHaveBeenCalledWith({id: 'arrival'}, game.player);
    expect(game.app.isMapTransitionVisible()).toBe(true);
    expect(game.audioManager.playSound.mock.calls).toEqual(portal ? [['teleport']] : []);
    expect(game.resetZone).toHaveBeenCalledTimes(portal ? 0 : 1);
    draw();
    await travel.mock.results[0].value;
    expect(game.app.isMapTransitionVisible()).toBe(false);
    game.player.setGridPosition(10, 20);
    game.getLiveWorldTime = () => at(18);
    stop();
    expect(travel).toHaveBeenCalledTimes(1);
    expect(game.client.sendTeleport).toHaveBeenCalledTimes(1);
});

test('a server correction during a local wipe keeps the new position and releases the overlay', async () => {
    const {game, stop} = entrance({x: 30, y: 40, portal: true});
    game.player.cancelPath = jest.fn();
    game.client = {sendTeleport: jest.fn()};
    const travel = jest.spyOn(game, 'travelThroughLocalDoor');
    stop();
    game.player.gridX = 11;
    await travel.mock.results[0].value;
    expect(game.client.sendTeleport).not.toHaveBeenCalled();
    expect(game.app.isMapTransitionVisible()).toBe(false);
});

test('opening hours do not bypass a failed level gate', () => {
    const {game, axios, stop} = entrance({map: 'main', level: 10, timeRange: '08:00-18:00'});
    game.player.level = 5;
    stop();
    expect(axios.post).not.toHaveBeenCalled();
    expect(game.showNotification).toHaveBeenCalledWith('You need to be level 10 to enter.');
});

test.each([{nft: 'token'}, {collection: 'collection'}, {item: 'wood'}, {quest: 'intro'}, {level: 9999}, {weaponLevel: 9999}])('allow-all bypasses door requirements %j, time and triggers', gate => {
    const destination = {...gate, map: 'main', timeRange: '22:00-06:00', triggerId: 'switch'};
    const {game, axios, stop} = entrance(destination);
    game.storage = {data: {localAllowAllDoors: true}};
    stop();
    expect(game.travelToMap).toHaveBeenCalledWith(destination);
    expect(axios.get).not.toHaveBeenCalled();
    expect(game.showNotification).not.toHaveBeenCalled();
});
