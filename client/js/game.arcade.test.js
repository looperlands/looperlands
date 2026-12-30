const fs = require('fs');
const vm = require('vm');
global.Types = {};
let methods;
function fixture() {
    const prompt = {active: false, click: null, style: {},
        hasClass() { return this.active; },
        removeAttr() { this.style = {}; return this; }, off() { this.click = null; return this; },
        css(arg, value) {
            if (typeof arg === 'string' && value === undefined) return this.style[arg] || '50%';
            Object.assign(this.style, typeof arg === 'string' ? {[arg]: value} : arg);
            return this;
        },
        width() { return 1000; }, height() { return 700; },
        attr() { return this; }, addClass() { this.active = true; return this; },
        removeClass() { this.active = false; return this; },
        one(event, callback) { this.click = callback; return this; }
    };
    const sandbox = {console, window: {}, Class: {extend: value => { methods = value; return value; }},
        define: (deps, factory) => factory(...deps.map(() => function () {})), $: () => prompt};
    vm.runInNewContext(fs.readFileSync(require.resolve('./game'), 'utf8'), sandbox);
    const player = {id: 1, onLeave: jest.fn()};
    const game = {player, renderer: {tilesize: 16, scale: 2}, client: {sendTrigger: jest.fn()}, showNotification: jest.fn()};
    sandbox.self = game;
    let close;
    sandbox.loadMinigame = jest.fn(async (name, game, options) => {
        prompt.active = false; prompt.click = null; close = options.onClose;
    });
    const trigger = {id: 2071, minigame: 'spaceowls'};
    return {prompt, player, game, sandbox, trigger, close: () => close()};
}
test('cabinet opens once and rearms at the same tile after returning', async () => {
    const f = fixture();
    methods.handleTrigger.call(f.game, f.trigger, f.player);
    expect(f.game.client.sendTrigger).toHaveBeenCalledWith(2071, true);
    await f.prompt.click();
    expect(f.prompt.active).toBe(false);
    f.close();
    expect(f.prompt.active).toBe(true);
    await f.prompt.click();
    expect(f.sandbox.loadMinigame).toHaveBeenCalledTimes(2);
    f.player.triggerArea = null;
    f.close();
    expect(f.prompt.active).toBe(false);
});
test.each(['spaceowls', 'JackAce', 'luckyfunkz', 'penguinglide', 'pinball.dragonforge', 'piano', 'band', 'darts', 'bowling'])('E activates the armed %s cabinet once and leaves ordinary interaction available off the trigger', async minigame => {
    const f = fixture();
    f.game.started = true;
    f.game.interact = jest.fn();
    f.sandbox.$ = selector => selector === '#minigameprompt' ? f.prompt : {hasClass: () => false};
    f.prompt.triggerHandler = () => {
        const launch = f.prompt.click;
        f.prompt.click = null; // jQuery one() consumes the handler before invoking it.
        return launch?.();
    };
    f.sandbox.document = {addEventListener() {}};
    f.sandbox.window.addEventListener = () => {};
    f.player.onPathContinuation = () => {};
    const Keyboard = vm.runInNewContext(fs.readFileSync(require.resolve('./keyboardhandler'), 'utf8') + '\nKeyBoardHandler', f.sandbox);
    const handler = new Keyboard(f.game, {settings: {getRenderText: () => true}});
    const press = overrides => handler.handleKeyDown({key: 'e', code: 'KeyE', ...overrides});
    f.trigger.minigame = minigame;
    f.trigger.promptAnchor = {x: 1, y: 1};
    f.game.positionMinigamePrompt = jest.fn();
    methods.handleTrigger.call(f.game, f.trigger, f.player);
    press({repeat: true});
    f.sandbox.document.activeElement = {tagName: 'INPUT'};
    press();
    expect(f.sandbox.loadMinigame).not.toHaveBeenCalled();
    f.sandbox.document.activeElement = null;
    press(); press({repeat: true});
    expect(f.sandbox.loadMinigame).toHaveBeenCalledTimes(1);
    expect(f.game.interact).not.toHaveBeenCalled();
    f.player.onLeave.mock.calls[0][1]();
    press();
    expect(f.game.interact).toHaveBeenCalledTimes(1);
});

test('a pinball overlay can suspend world gamepad input without sharing the render loop', () => {
    const game = {app: {isMapTransitionVisible: () => false}, arcadeSession: {blocksWorldGamepad: true}};
    const getGamepads = jest.fn(() => []);
    const sandbox = {window: {addEventListener() {}}, navigator: {getGamepads}, console: {log() {}}};
    const GamePad = vm.runInNewContext(fs.readFileSync(require.resolve('./gamepad'), 'utf8') + '\nGamePadListener', sandbox);
    const listener = new GamePad(game);
    listener.update();
    expect(getGamepads).not.toHaveBeenCalled();
    game.arcadeSession = null;
    listener.update();
    expect(getGamepads).toHaveBeenCalledTimes(1);
});

test('failed load displays a notification and allows another attempt', async () => {
    const f = fixture();
    f.sandbox.loadMinigame.mockRejectedValueOnce(new Error('Avatar still loading'));
    methods.handleTrigger.call(f.game, f.trigger, f.player);
    await f.prompt.click();
    expect(f.game.showNotification).toHaveBeenCalledWith('Avatar still loading');
    expect(f.prompt.active).toBe(true);
    await f.prompt.click();
    expect(f.sandbox.loadMinigame).toHaveBeenCalledTimes(2);
});
test('Duckville prompt tracks the cabinet as the camera moves and the render scale changes', () => {
    const f = fixture();
    const renderer = f.game.renderer;
    const camera = renderer.camera = {x: 1440, y: 2112};
    const frame = {offsetLeft: 10, offsetTop: 10};
    renderer.canvas = {offsetLeft: 0, offsetTop: 0, parentElement: frame};
    renderer.getCanvasPosition = (x, y) => ({x: (x - camera.x) * renderer.scale, y: (y - camera.y) * renderer.scale});
    renderer.renderFrame = jest.fn();
    Object.assign(f.game, {
        started: true,
        updateCursorLogic: jest.fn(),
        updateCamera: methods.updateCamera,
        updater: {update: jest.fn()},
        canUseCenteredCamera: () => true,
        visibleTileArea: {map: undefined},
        toolImpactFeedback: {render: jest.fn()},
        growthWorldReported: true,
        gamepadListener: {update: jest.fn()},
        positionMinigamePrompt: methods.positionMinigamePrompt
    });
    const trigger = {id: 1190, minigame: 'spaceowls', promptAnchor: {x: 99.5, y: 137}};
    methods.handleTrigger.call(f.game, trigger, f.player);
    expect(f.prompt.style).toEqual({left: 314, top: 170, translate: '-50% calc(-100% - 4px)'});

    renderer.scale = 3;
    frame.offsetLeft = frame.offsetTop = 15;
    camera.follow = () => { camera.x = 1456; camera.y = 2128; };
    methods.tick.call(f.game);
    expect(f.prompt.style).toMatchObject({left: 423, top: 207});

    frame.offsetLeft = frame.offsetTop = 0;
    methods.tick.call(f.game);
    expect(f.prompt.style).toMatchObject({left: 408, top: 192});

    f.player.onLeave.mock.calls[0][1]();
    expect(f.prompt.active).toBe(false);
    expect(f.prompt.style).toEqual({});
});

const midwayStations = [
    ['duckville', 'skeeball.nexus', 1358, {x: 142, y: 137, w: 1, h: 1, promptAnchor: '142.5,135.5'}],
    ['duckville', 'crossing.nexus', 1359, {x: 144, y: 137, w: 1, h: 1, promptAnchor: '144.5,135.5'}],
    ['duckville', 'duckshot.nexus', 1361, {x: 146, y: 137, w: 1, h: 1, promptAnchor: '146.5,135.5'}],
    ['duckville', 'duckshot.nexus', 910078, {x: 26, y: 192, w: 1, h: 1, promptAnchor: '26.5,190.5'}]
];

const cabinets = [
    ['duckville', 'darts', 1393, {x: 137, y: 136, w: 2, h: 3, promptAnchor: '138,135.5'}],
    ['duckville', 'piano', 1394, {x: 145, y: 147, w: 1, h: 1, promptAnchor: '145.5,145.5'}],
    ['duckville', 'pinball.dragonforge', 1336, {x: 115, y: 138, w: 1, h: 1, promptAnchor: '115.5,136.5'}],
    ['duckville', 'pinball.lunaria-orbit', 1337, {x: 117, y: 138, w: 1, h: 1, promptAnchor: '117.5,136.5'}],
    ['duckville', 'pinball.nexus-undertow', 1338, {x: 119, y: 138, w: 1, h: 1, promptAnchor: '119.5,136.5'}],
    ['duckville', 'luckyfunkz', 1334, {x: 120, y: 140, w: 1, h: 1, promptAnchor: '121.5,139'}],
    ['duckville', 'luckyfunkz', 1335, {x: 120, y: 141, w: 1, h: 1, promptAnchor: '121.5,140'}],
    ['m88n2', 'spaceowls', 2071, {x: 91, y: 30, w: 1, h: 2}],
    ['duckville', 'pocketpool', 1333, {x: 111, y: 142, w: 3, h: 1, promptAnchor: '112.5,140.5'}],
    ['duckville', 'penguinglide', 1332, {x: 95, y: 138, w: 1, h: 1, promptAnchor: '95.5,137'}],
    ['duckville', 'ufochase', 1331, {x: 97, y: 138, w: 1, h: 1, promptAnchor: '97.5,137'}],
    ['duckville', 'spaceowls', 1190, {x: 99, y: 138, w: 1, h: 1, promptAnchor: '99.5,137'}]
];

test.each(cabinets)('%s %s cabinet %i source and all three exports agree on a walkable entrance', (mapId, minigame, triggerId, placement) => {
    const path = require('path');
    const root = path.resolve(__dirname, '../..');
    const xml = fs.readFileSync(path.join(root, `tools/maps/tmx/${mapId}.tmx`), 'utf8');
    const object = xml.match(new RegExp(`<object id="${triggerId}"[^>]*>[\\s\\S]*?</object>`))[0];
    const attrs = Object.fromEntries([...object.split('>')[0].matchAll(/(\w+)="([^"]*)"/g)].map(m => [m[1], /^\d+$/.test(m[2]) ? Number(m[2]) : m[2]]));
    const props = [...object.matchAll(/<property name="([^"]*)" value="([^"]*)"/g)].map(m => ({name:m[1],value:m[2]}));
    const input = {map: {width:172,height:500,tilewidth:16,tileset:[],layer:[],objectgroup:[{name:'triggers',object:{...attrs, properties:{property:props}}}]}};
    const exporter = {module: {exports: {}}, Array, console, require: name =>
        name === 'underscore' ? require('underscore') : name.includes('gametypes') ? {} :
        require(path.resolve(root, 'tools/maps', name))};
    vm.runInNewContext(fs.readFileSync(require.resolve('../../tools/maps/processmap'), 'utf8'), exporter);
    const processMap = exporter.module.exports;
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    try {
        for (const mode of ['client','server']) {
            // Older exports omit editor metadata; compare the runtime contract in both formats.
            const {objectId, name, ...expected} = processMap(input, {mode}).triggers.find(t => t.minigame === minigame);
            const map = JSON.parse(fs.readFileSync(path.join(root, `${mode}/maps/world_${mode}_${mapId}.json`), 'utf8'));
            const cabinetIds = [...cabinets, ...midwayStations].filter(([world, game]) => world === mapId && game === minigame).map(row => row[2]);
            expect(map.triggers.filter(t => t.minigame === minigame).map(t => t.id).sort()).toEqual(cabinetIds.sort());
            const triggers = map.triggers.filter(t => t.id === triggerId)
                .map(({objectId, name, ...trigger}) => trigger);
            expect(expected).toMatchObject({id: triggerId, minigame, ...placement});
            expect(triggers).toEqual([expected]);
            for (let y = expected.y; y < expected.y + expected.h; y++) {
                for (let x = expected.x; x < expected.x + expected.w; x++) {
                    const tile = y * map.width + x;
                    if (minigame.startsWith('pinball.')) {
                        expect(map.triggers.filter(t => t.minigame && x >= t.x && x < t.x + t.w &&
                            y >= t.y && y < t.y + t.h).map(t => t.id)).toEqual([triggerId]);
                    }
                    expect(map.collisions).not.toContain(tile);
                    if (mode === 'client') expect(map.blocking).not.toContain(tile);
                }
            }
            if (mode === 'client') {
                const js = fs.readFileSync(path.join(root,`client/maps/world_client_${mapId}.js`),'utf8');
                expect(JSON.parse(js.replace(/^var mapData = /, ''))).toEqual(map);
            }
        }
    } finally { log.mockRestore(); }
});

test('the bowling placement reproduces the walkable two-seat entrance in all Duckville exports', () => {
    const overlay = require('../../tools/maps/bowlinglanetrigger');
    for (const kind of ['client','server']) {
        const map = require(`../../${kind}/maps/world_${kind}_duckville.json`);
        const base = {...map, triggers:map.triggers.filter(t => t.minigame !== 'bowling')};
        const result = overlay(base);
        expect(result.triggers).toEqual(map.triggers);
        expect(result.triggers[0]).toMatchObject({minigame:'bowling',x:128,y:143,w:2,h:1,promptAnchor:'129,142.5'});
        expect(() => overlay(map)).toThrow('conflicts');
        expect(() => overlay({...base, collisions:[...base.collisions,143*map.width+129]})).toThrow('walkable');
        if (kind === 'client') {
            const worker = fs.readFileSync(require.resolve('../maps/world_client_duckville.js'), 'utf8');
            expect(JSON.parse(worker.replace(/^var mapData = /,''))).toEqual(result);
        }
    }
});

function gameplayMap(map) {
    return {...map, triggers: map.triggers.map(({objectId, name, ...trigger}) => trigger)};
}

test('the three downstairs cabinets and garden dock match both Duckville map exports and the worker', () => {
    const root = require('path').resolve(__dirname, '../..');
    const addMidwayStations = require('../../tools/maps/midwaytriggers');
    const addChessChairs = require('../../tools/maps/chesschairtriggers');
    const expected = midwayStations.map(([, minigame, id, placement]) => ({id, minigame, ...placement}));
    const ids = new Set(expected.map(trigger => trigger.id));
    const games = new Set(expected.map(trigger => trigger.minigame));
    for (const mode of ['client', 'server']) {
        const map = require(`../../${mode}/maps/world_${mode}_duckville.json`);
        const baseline = {...map, triggers: map.triggers.filter(trigger => !ids.has(trigger.id) && trigger.minigame !== 'chess')};
        const rebuilt = addChessChairs(addMidwayStations(baseline, 'duckville'), 'duckville');
        expect(gameplayMap(rebuilt)).toEqual(gameplayMap(map));
        expect(addMidwayStations(baseline, 'm88n2')).toBe(baseline);
        expect(gameplayMap(map).triggers.filter(t => games.has(t.minigame) || ids.has(t.id))).toEqual(expected);
        for (const {x, y} of expected) {
            expect(map.collisions).not.toContain(y * map.width + x);
            if (mode === 'client') expect(map.blocking).not.toContain(y * map.width + x);
        }
        expect(() => addMidwayStations(map, 'duckville')).toThrow('conflicts with another trigger');
        const blocked = {...baseline, collisions: [...baseline.collisions, 137 * map.width + 142]};
        expect(() => addMidwayStations(blocked, 'duckville')).toThrow('must have a walkable entrance');
        const occupied = {...baseline, doors: [...baseline.doors, {x: 26, y: 192}]};
        expect(() => addMidwayStations(occupied, 'duckville')).toThrow('overlaps a door');
        if (mode === 'client') {
            const worker = fs.readFileSync(root + '/client/maps/world_client_duckville.js', 'utf8');
            expect(gameplayMap(JSON.parse(worker.replace(/^var mapData = /, '')))).toEqual(gameplayMap(rebuilt));
        }
    }
});

test('routes spectator chess cues to Sound Effects only, not to the chess iframe', () => {
    const {game} = fixture();
    game.audioManager = {playSound: jest.fn()};
    game.arcadeSession = {receiveChess: jest.fn()};
    for (const captured of [false, true, 'unknown']) methods.handleChess.call(game, {type: 'spectator-cue', captured});
    expect(game.audioManager.playSound.mock.calls).toEqual([['chess-tap', false], ['chess-capture', false]]);
    expect(game.arcadeSession.receiveChess).not.toHaveBeenCalled();
    const board = {fen: 'position', turn: 'w'};
    methods.handleChess.call(game, board);
    expect(game.arcadeSession.receiveChess).toHaveBeenCalledWith(board);
});
