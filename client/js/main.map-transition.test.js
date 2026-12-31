const fs = require('fs');
const path = require('path');
const vm = require('vm');

let mapNames, mapSplash;
vm.runInNewContext(fs.readFileSync(require.resolve('./mapnames'), 'utf8'), {
    define: factory => {mapNames = factory();},
});
vm.runInNewContext(fs.readFileSync(require.resolve('./map-splash'), 'utf8'), {
    define: (names, factory) => {mapSplash = factory(mapNames);},
});

async function setup(mapId = 'first', location = {search: ''}) {
    let started, clickWorld, clickBody;
    const game = {
        renderer: {tablet: false}, client: {connection: {map: 'first'}},
        setup: jest.fn(), setStorage: jest.fn(),
        onGameStart(callback) {started = callback;},
    };
    const gameEvents = ['Disconnect', 'PlayerDeath', 'PlayerEquipmentChange', 'PlayerInvincible', 'NbPlayersChange',
        'AchievementUnlock', 'QuestHandout', 'PlayerChoice', 'Notification'];
    gameEvents.forEach(name => {game['on' + name] = jest.fn();});
    const app = new Proxy({
        isDesktop: false,
        storage: {data: {player: {name: 'Player'}, mapId}},
        settings: {getFullscreen: () => false},
        initEquipmentIcons: jest.fn(),
    }, {
        get(target, key) {
            if (!(key in target)) target[key] = jest.fn();
            return target[key];
        },
    });
    const chain = new Proxy({}, {get: () => () => chain});
    const welcome = {text: jest.fn()};
    const resizeBindings = new Map();
    const $ = selector => selector === document ? {ready: callback => callback(),
        mousemove: () => chain, keydown: () => chain, bind: () => chain}
        : selector === 'body' ? {click(callback) {clickBody = callback;}, unbind: jest.fn(), addClass: jest.fn(),
            hasClass: name => name === 'started'}
        : selector === '#parchment' ? {hasClass: () => false}
        : selector === '#welcomeMessage' ? welcome
        : selector === '#foreground' ? {click(callback) {clickWorld = callback;}}
        : selector === '#resize-check' ? {bind(type, callback) {resizeBindings.set(type, callback);}} : chain;
    const splash = {setAttribute: jest.fn()};
    const document = {getElementById: id => id === 'welcome' ? splash : null, addEventListener: jest.fn()};
    const window = {addEventListener: jest.fn(), location,
        visualViewport: {addEventListener: jest.fn()}};
    const startUpdates = jest.fn();
    const FieldMenu = jest.fn();
    const MenuNavigation = jest.fn();
    const ObjectiveGuide = jest.fn();
    const NowPlaying = jest.fn();
    const KeyBoardHandler = jest.fn();
    const TouchListener = jest.fn();
    const GamePadListener = jest.fn();
    const sessionHistory = {bindMobileBack: jest.fn()};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8'), {
        document, window, URLSearchParams, console: {log: jest.fn()},
        KeyBoardHandler, TouchListener, GamePadListener, TRANSITIONEND: 'transitionend',
        Detect: {isWindows: () => false, isOpera: () => false}, Types: {MAX_CHAT_LENGTH: 300, emotions: {}},
        require: (names, callback) => callback(function Game() {return game;}),
        define: (names, factory) => factory($, function App() {return app;}, function ClientUpdates() {
            return {loadSession: () => Promise.resolve(), start: startUpdates};
        }, FieldMenu, MenuNavigation, ObjectiveGuide, {}, NowPlaying, mapSplash, function SessionHistory() {return sessionHistory;}),
    });
    await Promise.resolve();
    return {started, clickWorld, clickBody, game, app, window, resizeBindings, KeyBoardHandler, TouchListener, GamePadListener, startUpdates, welcome, splash, sessionHistory};
}

test('a local Canvas comparison pins the original path without changing ordinary play', async () => {
    const search = '?sessionId=one&renderer=canvas';
    const local = await setup('main', {search, hostname: '127.0.0.1'});
    expect(local.game.forceOriginalRenderer).toBe(true);
    expect(local.game.renderer.previewEnhancedLighting).toBe(false);
    const ordinary = await setup('main', {search, hostname: 'game.example'});
    expect(ordinary.game.forceOriginalRenderer).toBe(false);
    expect(ordinary.game.renderer.previewEnhancedLighting).toBeUndefined();
});

test.each([
    ['burrwood', 'Traveling to Burrwood…', 'burrwood'],
    ['main', 'Traveling to Looperlands…', 'town'],
    ['m88n2', 'Traveling to The Nexus…', 'nexus'],
    ['oainteriors', 'Loading map…', 'looporia'],
    ['MRMlabs', 'Loading map…', 'metro'],
    ['unknown', 'Loading map…', null],
    ['__proto__', 'Loading map…', null],
    ['constructor', 'Loading map…', null],
    [['main'], 'Loading map…', null],
    ['../img/common/splash-town.webp', 'Loading map…', null],
])('the splash selects art and a public label for %s without exposing map IDs', async (mapId, label, theme) => {
    const {welcome, splash} = await setup(mapId);
    expect(welcome.text).toHaveBeenCalledWith(label);
    if (theme) expect(splash.setAttribute).toHaveBeenCalledWith('data-splash', theme);
    else expect(splash.setAttribute).not.toHaveBeenCalled();
});

test('all configured maps have an illustration, including destinations without public names', () => {
    const {maps} = require('../../server/config.json');
    const themes = new Set(maps.map(id => mapSplash(id).theme));
    // The campsite uses its own layered sprites. The remaining themes are
    // paintings loaded by the stylesheet, outside the JS build's asset checks.
    themes.delete('burrwood');
    const stylesheet = fs.readFileSync(path.join(__dirname, '../css/splash.css'), 'utf8');
    const paintings = Array.from(stylesheet.matchAll(/splash-([a-z]+)\.webp/g));
    expect(new Set(paintings.map(match => match[1]))).toEqual(themes);
    for (const [file] of paintings) {
        const bytes = fs.readFileSync(path.join(__dirname, '../img/common', file));
        expect(bytes.toString('ascii', 8, 12)).toBe('WEBP');
    }
    expect(mapSplash('taikotown').theme).toBe('taiko');
    expect(mapSplash('cobsfarm').theme).toBe('farm');
    expect(mapSplash('cobsfarmcity').theme).toBe('farm');
});

test.each([true, false])('only mobile games bind browser Back, once across map changes (mobile %s)', async mobile => {
    const {app, game, started, sessionHistory} = await setup();
    app.usesMobileLayout = () => mobile;
    started();
    started();
    expect(sessionHistory.bindMobileBack).toHaveBeenCalledTimes(mobile ? 1 : 0);
    if (mobile) expect(sessionHistory.bindMobileBack).toHaveBeenCalledWith(game);
});

test('another map welcome updates the socket and icons without duplicating input listeners', async () => {
    const {started, game, app, KeyBoardHandler, TouchListener, GamePadListener, startUpdates} = await setup();
    expect(typeof started).toBe('function');
    started();
    const menu = app.fieldMenu;
    const navigation = app.menuNavigation;
    const keyboard = game.keyboardHandler;
    const guide = game.objectiveGuide;
    const player = game.nowPlaying;
    const touch = game.touchListener;
    const gamepad = game.gamepadListener;
    const nextSocket = {map: 'next'};
    game.client.connection = nextSocket;
    started();

    expect(KeyBoardHandler).toHaveBeenCalledTimes(1);
    expect(TouchListener).toHaveBeenCalledTimes(1);
    expect(GamePadListener).toHaveBeenCalledTimes(1);
    expect(app.fieldMenu).toBe(menu);
    expect(app.menuNavigation).toBe(navigation);
    expect(game.keyboardHandler).toBe(keyboard);
    expect(guide).toBeDefined();
    expect(game.objectiveGuide).toBe(guide);
    expect(player).toBeDefined();
    expect(game.nowPlaying).toBe(player);
    expect(game.touchListener).toBe(touch);
    expect(game.gamepadListener).toBe(gamepad);
    expect(startUpdates).toHaveBeenCalledTimes(2);
    expect(startUpdates).toHaveBeenLastCalledWith(nextSocket);
    expect(app.initEquipmentIcons).toHaveBeenCalledTimes(2);
});


test('startup, rotation, Safari viewport changes, and CSS breakpoints share the scheduled resize', async () => {
    const {app, window, resizeBindings, started} = await setup();
    expect(app.resizeUi).toHaveBeenCalledTimes(1);
    app.scheduleResize.mockClear();

    for (const [target, type] of [
        [window, 'resize'], [window, 'orientationchange'],
        [window.visualViewport, 'resize'], [window.visualViewport, 'scroll'],
    ]) {
        const binding = target.addEventListener.mock.calls.find(([event]) => event === type);
        expect(binding).toBeDefined();
        binding[1]();
    }
    for (const type of ['transitionend', 'webkitTransitionEnd', 'oTransitionEnd']) {
        expect(resizeBindings.has(type)).toBe(true);
        resizeBindings.get(type)();
    }
    expect(app.scheduleResize).toHaveBeenCalledTimes(7);

    app.scheduleResize.mockClear();
    started();
    expect(app.scheduleResize).toHaveBeenCalledTimes(1);
});

test('a map click dismisses the HUD without click-through and the next click reaches the game', async () => {
    const {app, game, started, clickWorld} = await setup();
    started();
    app.menuNavigation.back = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
    game.click = jest.fn();
    const event = {stopPropagation: jest.fn()};
    clickWorld(event);
    expect(app.menuNavigation.back).toHaveBeenCalledWith({toWorld: true});
    expect(game.click).not.toHaveBeenCalled();
    clickWorld(event);
    expect(app.setMouseCoordinates).toHaveBeenCalledWith(event);
    expect(game.click).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(2);
});

test('wide touch layouts ignore body clicks in controls outside the game frame', async () => {
    const {app, game, started, clickBody} = await setup();
    started();
    app.christmasPostcards = null;
    app.menuNavigation.activePanel = () => false;
    game.started = true;
    game.player = {};
    game.renderer.mobile = false;
    game.click = jest.fn();
    const gap = {clientX: 162, clientY: 443};
    game.touchListener.inControlArea = event => event === gap;
    clickBody(gap);
    expect(game.click).not.toHaveBeenCalled();
    clickBody({clientX: 162, clientY: 100});
    expect(game.click).toHaveBeenCalledTimes(1);
});
