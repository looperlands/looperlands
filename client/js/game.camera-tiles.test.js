const fs = require('fs');
const vm = require('vm');
const _ = require('underscore');

function setup(centered = false, {sceneBounded = false} = {}) {
    const modules = {npc: class {}, '../../shared/js/taiko-stage': require('../../shared/js/taiko-stage')};
    const element = () => ({style: {}, append() {}, setAttribute() {}, remove() {}});
    const sandbox = {
        _, Date, console: {debug() {}},
        document: {createElement: element, body: element(), addEventListener() {}, removeEventListener() {}},
        window: {matchMedia: () => ({matches: false})},
        Detect: {isWindows: () => false},
        define(dependencies, factory) {
            modules.current = typeof dependencies === 'function' ? dependencies()
                : factory(...dependencies.map(name => modules[name]));
        },
    };
    modules.sequencecaptions = class {clear() {} tick() {} destroy() {}};
    vm.createContext(sandbox);
    for (const name of ['lib/class', 'area', 'camera', 'motioncamera', 'tile', 'map', 'renderer', 'scriptedsequenceplayer', 'taiko-band', 'game']) {
        vm.runInContext(fs.readFileSync(require.resolve(`./${name}`), 'utf8'), sandbox);
        modules[name] = modules.current;
    }
    const scenes = sceneBounded ? [new modules.area(0, 0, 40, 30), new modules.area(70, 60, 50, 45)] : [];
    const map = {
        width: 140, height: 120, tilesize: 16, isLoaded: true,
        data: Array.from({length: 140 * 120}, () => [1, 2]),
        isLightTile: () => false,
        isHighTile: id => id === 1 || id === 3,
        isAnimatedTile: id => id === 2 || id === 3,
        isOutOfBounds(x, y) { return x < 0 || y < 0 || x >= this.width || y >= this.height; },
        GridPositionToTileIndex(x, y) { return y * this.width + x + 1; },
        getCurrentScene: entity => scenes.find(scene => scene.contains(entity)),
        forEachPosition(callback) { for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) callback(x, y); },
        tileIndexToGridPosition: modules.map.prototype.tileIndexToGridPosition,
        getTileAnimationProps: () => ({length: 2}),
    };
    const terrain = new Map();
    const renderer = Object.assign(Object.create(modules.renderer.prototype), {
        mobile: false, tilesize: 16, scale: 1, tileset: {width: 256, height: 256},
        worker: {postMessage: message => {if (message.type === 'setTerrain') terrain.set(message.id, message);}},
    });
    const camera = renderer.camera = new modules.camera(renderer);
    const game = Object.assign(Object.create(modules.game.prototype), {
        started: true, map, renderer, camera, tileStages: {},
        player: {x: 240, y: 112, gridX: 15, gridY: 7, getScene: () => scenes[0], stop() {}, disengage() {}},
        animatedTiles: [{id: 2, x: 15, y: 7}, {id: 2, x: 90, y: 80}],
        highAnimatedTiles: [{id: 3, x: 15, y: 7}, {id: 3, x: 90, y: 80}],
        canUseCenteredCamera: () => centered,
        updater: {update() {}}, updateCursorLogic() {},
        toolImpactFeedback: {render() {}}, gamepadListener: {update() {}},
    });
    game.entities = {};
    game.getEntityById = id => game.entities[id];
    if (sceneBounded) camera.setBoundingBox(0, 0, 40, 30);
    renderer.game = game;
    const frames = [];
    const resolveTerrain = command => {
        const definition = terrain.get(command.id);
        expect(definition.revision).toBe(command.revision);
        return {...command, tiles: definition.tiles};
    };
    renderer.renderFrame = () => frames.push({
        ground: resolveTerrain(renderer.drawTerrain()), high: resolveTerrain(renderer.drawHighTiles()),
        animated: game.visibleAnimatedTiles, animatedHigh: game.visibleAnimatedHighTiles,
    });
    const sequence = game.scriptedSequence = new modules.scriptedsequenceplayer(game);
    sequence.packet({type: 'start', runId: 'one', name: 'Camera tour', cinematic: true});
    game.findVisibleTiles();
    game.tick();
    function frame(time) { jest.setSystemTime(time); game.tick(); return frames.at(-1); }
    function pan() {
        sequence.packet({type: 'step', runId: 'one', step: {type: 'camera', x: 90, y: 80, seconds: 2}});
    }
    return {game, camera, sequence, map, scenes, frame, pan, Band: modules['taiko-band'], viewport: sandbox.window};
}

function expectTerrainAt(frame, map, x, y) {
    const cellid = map.GridPositionToTileIndex(x, y) - 1;
    expect(frame.ground.tiles).toContainEqual(expect.objectContaining({cellid, tileid: 0}));
    expect(frame.high.tiles).toContainEqual(expect.objectContaining({cellid, tileid: 1}));
}

beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(1000); });
afterEach(() => jest.useRealTimers());

test.each([
    [1280, 720, 1, 60, 28],
    [1920, 1080, 2, 45, 21],
])('the saved wide camera shows clickable distant terrain on the same canvas at %i px', (width, height, scale, columns, rows) => {
    const {game, camera, map, frame, viewport} = setup(true);
    const {renderer} = game;
    Object.assign(viewport, {innerWidth: width, innerHeight: height});
    Object.assign(renderer, {canvas: {}, forecanvas: {}, backcanvas: {}, context: {}, foreground: {}, background: {}, upscaledRendering: true});
    Object.assign(game.player, {x: 60 * 16, y: 50 * 16, gridX: 60, gridY: 50});
    renderer.rescale();
    frame(1100);
    const size = {...renderer.canvas};
    expect(camera.isVisiblePosition(80, 50)).toBe(false);

    game.app = {settings: {getCameraMode: () => 'wide'}};
    renderer.rescale();
    const wide = frame(1200);
    expect(renderer.scale).toBe(scale);
    expect(renderer.canvas).toEqual(size);
    expect(camera).toMatchObject({gridW: columns, gridH: rows});
    expect(camera.isVisiblePosition(80, 50)).toBe(true);
    expectTerrainAt(wide, map, 80, 50);
    game.mouse = renderer.getCanvasPosition(80 * 16 + 8, 50 * 16 + 8);
    expect(game.getMouseGridPosition()).toEqual({x: 80, y: 50});

    game.app.settings.getCameraMode = () => 'standard';
    renderer.rescale();
    frame(1300);
    expect(renderer.canvas).toEqual(size);
    expect(camera).toMatchObject({gridW: 30, gridH: 14});
    expect(camera.isVisiblePosition(80, 50)).toBe(false);
});

test.each([
    ['burrwood', undefined], ['main', 'smooth'], ['duckville', 'ahead'], ['taikotown', 'smooth']
])('%s camera mode %s keeps normal scale, respects bounds and picks the right tile while panning', (mapId, mode) => {
    const {game, camera, map, frame, viewport} = setup(true);
    const {renderer, player} = game;
    Object.assign(viewport, {innerWidth: 1200, innerHeight: 720});
    Object.assign(renderer, {canvas: {}, forecanvas: {}, backcanvas: {}, background: {},
        upscaledRendering: true});
    map.mapId = mapId;
    game.app = {settings: {getCameraMode: () => mode, getReducedMotion: () => false}};
    game.mouse = {x: 720, y: 224};
    game.movecursor = jest.fn();
    player.isAttacking = () => false;
    renderer.rescale();
    camera.setBoundingBox(0, 0, map.width, map.height);
    const move = (time, x, y) => {
        Object.assign(player, {x, y, gridX: Math.floor(x / 16), gridY: Math.floor(y / 16)});
        return frame(time);
    };
    move(1100, 480, 480);
    for (let i = 1; i <= 80; i++) move(1100 + i * 16, 480 + i * 2, 480);
    expect(camera).toMatchObject({gridW: 30, gridH: 14});
    expect(renderer.canvas).toMatchObject({width: 960, height: 448});
    if (mode === 'ahead') expect(camera.x).toBeGreaterThan(400);
    else expect(camera.x).toBeLessThan(400);
    expect(game.movecursor).toHaveBeenCalled();
    game.mouse = renderer.getCanvasPosition(45 * 16 + 8, 30 * 16 + 8);
    expect(game.getMouseGridPosition()).toEqual({x: 45, y: 30});
    expectTerrainAt(move(2396, 642, 480), map, 45, 30);
    move(2600, 0, 0);
    expect(camera).toMatchObject({x: 0, y: 0});
    move(2900, 139 * 16, 119 * 16);
    expect(camera).toMatchObject({x: 110 * 16, y: 106 * 16});
});

test.each([
    ['reduced motion', g => {g.app.settings.getReducedMotion = () => true;}],
    ['mobile', g => {g.renderer.mobile = true;}],
    ['standard preference', g => {g.app.settings.getCameraMode = () => 'standard';}],
    ['death', g => {g.player.isDead = true;}],
    ['standard preview', g => {g.renderer.cameraMode = 'standard';}],
    ['wide preview', g => {g.renderer.cameraMode = 'wide';}]
])('%s restores immediate tracking after a smooth Burrwood walk', (_, change) => {
    const {game, camera, map, frame} = setup(true);
    map.mapId = 'burrwood';
    game.app = {settings: {getReducedMotion: () => false}};
    frame(1100);
    game.player.x += 3;
    frame(1116);
    expect(camera.x).toBeGreaterThan(0);
    expect(camera.x).toBeLessThan(3);
    change(game);
    game.player.x += 3;
    frame(1132);
    expect(camera.x).toBe(6);
});

test('switching off centered tracking stops the glide and resuming it starts from the player', () => {
    const {game, camera, map, frame} = setup(true);
    map.mapId = 'burrwood';
    game.app = {settings: {getReducedMotion: () => false}};
    frame(1100);
    game.player.x += 3;
    frame(1116);
    const x = camera.x;
    game.canUseCenteredCamera = () => false;
    game.player.x += 3;
    frame(1132);
    expect(camera.x).toBe(x);
    game.canUseCenteredCamera = () => true;
    frame(1148);
    expect(camera.x).toBe(6);
});

test.each([1162, 840])('the Taiko runway keeps performers and spectator in frame at %i px, then releases the camera', width => {
    const {game, camera, map, frame, pan, Band, viewport} = setup(true);
    const {renderer, player} = game;
    Object.assign(viewport, {innerWidth: width, innerHeight: 630});
    Object.assign(renderer, {canvas: {}, forecanvas: {}, backcanvas: {}, context: {}, foreground: {}, background: {}, upscaledRendering: true});
    renderer.rescale();
    const initial = [camera.gridW, camera.gridH, renderer.scale];
    const size = [renderer.canvas.width, renderer.canvas.height];
    Object.assign(map, require('../maps/world_client_taikotown.json'));
    game.band = Object.assign(Object.create(Band.prototype), {game});
    function walk(x, y) {
        Object.assign(player, {x: x * 16, y: y * 16, gridX: Math.floor(x), gridY: Math.floor(y)});
        frame(Date.now() + 16);
    }

    walk(82, 316);
    const shot = [camera.x, camera.y];
    expect([renderer.canvas.width, renderer.canvas.height]).toEqual(size);
    expect(camera.y).toBeLessThanOrEqual(309 * 16 - 79); // overhead marquee
    for (const stand of require('../../shared/js/taiko-stage').instruments) {
        expect(camera.isVisiblePosition(stand.x, stand.y - 2)).toBe(true);
        const pixel = renderer.getCanvasPosition(stand.x * 16 + 8, stand.y * 16 + 8);
        game.mouse = pixel;
        expect(game.getMouseGridPosition()).toEqual({x: stand.x, y: stand.y});
    }
    expect(camera.isVisiblePosition(82, 317)).toBe(true);
    for (const [x, y] of [[74, 313], [80, 311.5], [84, 309], [80, 316]]) {
        walk(x, y);
        expect([camera.x, camera.y]).toEqual(shot);
    }
    pan();
    frame(Date.now() + 2000);
    expect(camera.isVisiblePosition(90, 80)).toBe(true);
    game.scriptedSequence.reset();
    walk(80, 316);
    expect([camera.x, camera.y]).toEqual(shot);
    let previous = camera.y;
    for (let y = 316.5; y <= 325; y += .5) {
        walk(80, y);
        expect(camera.isVisible(player)).toBe(true);
        if (renderer.wideView) expect(Math.abs(camera.y - previous)).toBeLessThan(20);
        previous = camera.y;
    }
    expect([camera.gridW, camera.gridH, renderer.scale]).toEqual(initial);
    expect(camera.y).toBe(player.y - Math.floor(camera.gridH / 2) * 16);
});

test.each([false, true])('a cutscene pan refreshes terrain and animated tiles before rendering (centered=%s)', centered => {
    const h = setup(centered);
    const distantAnimation = h.game.animatedTiles[1];
    h.pan();
    for (const time of [1500, 2000, 3000]) {
        const frame = h.frame(time);
        expectTerrainAt(frame, h.map, h.camera.gridX + 15, h.camera.gridY + 7);
    }
    const frame = h.frame(3100);
    expectTerrainAt(frame, h.map, 90, 80);
    expect(frame.animated).toEqual([distantAnimation]);
    expect(frame.animatedHigh).toEqual([h.game.highAnimatedTiles[1]]);
    expect(h.game.animatedTiles[1]).toBe(distantAnimation);
});

test.each(['camera_reset', 'end', 'timeout', 'disconnect'])('%s restores the player terrain without requiring movement', reason => {
    const h = setup();
    h.pan();
    expectTerrainAt(h.frame(3000), h.map, 90, 80);
    if (reason === 'camera_reset') h.sequence.packet({type: 'step', runId: 'one', step: {type: reason}});
    else if (reason === 'end') h.sequence.packet({type: reason, runId: 'one'});
    else if (reason === 'disconnect') h.sequence.reset();
    const frame = h.frame(reason === 'timeout' ? 17001 : 3100);
    expect(h.sequence.cameraActive).toBe(false);
    expect([h.camera.x, h.camera.y]).toEqual([0, 0]);
    expectTerrainAt(frame, h.map, 15, 7);
    expect(frame.animated).toEqual([h.game.animatedTiles[0]]);
    expect(frame.animatedHigh).toEqual([h.game.highAnimatedTiles[0]]);
});

test('a fishing prompt follows the player while a tile prompt tracks the final camera position', () => {
    const {game, frame} = setup(true);
    function bubble() {
        const style = {};
        return {style, element: {outerWidth: () => 40, outerHeight: () => 20,
            css(key, value) {style[key] = parseFloat(value);}}};
    }
    const fish = bubble(), tile = bubble();
    game.bubbleManager = {
        getBubbleById: id => id === 'tile' ? tile : fish,
        forEachBubble: callback => [fish, tile].forEach(callback),
    };
    game.assignBubbleTo(game.player, 0, 'fish');
    game.assignBubbleTo({id: 'tile', x: 256, y: 112}, -24);
    const start = {...fish.style}, sign = {...tile.style};
    game.player.x += 6.5;
    game.player.y += 3;
    frame(1100);
    expect(fish.style).toEqual(start);
    expect(tile.style).toEqual({left: sign.left - 6.5, top: sign.top - 3});

    game.canUseCenteredCamera = () => false;
    game.player.x += 4;
    game.worldFx = {lift: actor => actor === game.player ? 2 : 0};
    frame(1200);
    expect(fish.style).toEqual({left: start.left + 4, top: start.top - 2});
    game.worldFx = null;
    frame(1300);
    expect(fish.style.top).toBe(start.top);
});

test.each([[48, 0], [-32.5, 0], [0, 48], [0, -32.5]])('the first grid beyond the retained view refreshes both layers at offset (%s, %s)', (dx, dy) => {
    const {game, camera, map, frame} = setup();
    camera.setGridPosition(70, 65);
    const first = frame(1100), origin = game.visibleTileArea;
    for (const [x, y] of [[.5, .5], [16, -16], [47.5, 47.5], [-32, -32]]) {
        camera.setPosition(70 * 16 + x, 65 * 16 + y);
        const current = frame(Date.now() + 16);
        expect(game.visibleTileArea).toBe(origin);
        expect(current.ground.tiles).toBe(first.ground.tiles);
        expect(current.high.tiles).toBe(first.high.tiles);
        expect(current.animated).toBe(first.animated);
        expect(current.animatedHigh).toBe(first.animatedHigh);
        expect([current.ground.cameraX, current.ground.cameraY]).toEqual([camera.x, camera.y]);
    }
    camera.setPosition(70 * 16 + dx, 65 * 16 + dy);
    const next = frame(1300);
    expect(game.visibleTileArea).toMatchObject({x: camera.gridX, y: camera.gridY});
    expect(next.ground.tiles).not.toBe(first.ground.tiles);
    expect(next.high.tiles).not.toBe(first.high.tiles);
    expectTerrainAt(next, map, camera.gridX + 15, camera.gridY + 7);
});

test('the retained view includes static and animated terrain and lights at both diagonal extremes', () => {
    const {game, camera, map, frame} = setup();
    camera.setGridPosition(50, 45);
    map.isHighTile = id => id % 2 === 1;
    map.isAnimatedTile = id => id % 4 >= 2;
    map.isLightTile = id => id >= 4;
    map.data = [];
    // At either limit the original camera margins still fit, including
    // the doubled trailing margin of Camera.forEachVisiblePosition.
    const terrain = [[46, 41], [85, 64]], lights = [[28, 23], [121, 100]];
    for (const [x, y] of terrain) map.data[y * map.width + x] = [1, 2, 3, 4];
    for (const [x, y] of lights) map.data[y * map.width + x] = [5, 6, 7, 8];
    game.initAnimatedTiles();
    const origin = game.visibleTileArea;
    for (const i of [0, 1]) {
        camera.setPosition(50 * 16 + [-32, 47][i], 45 * 16 + [-32, 47][i]);
        const current = frame(Date.now() + 16);
        expect(game.visibleTileArea).toBe(origin);
        for (const [x, y] of [terrain[i], lights[i]]) {
            const cell = y * map.width + x;
            for (const layer of [current.ground, current.high]) expect(layer.tiles.map(t => t.cellid)).toContain(cell);
            for (const layer of [current.animated, current.animatedHigh]) expect(layer.map(t => t.index)).toContain(cell);
        }
    }
});

test.each([true, false])('a phone photo leaves the live camera and terrain intact (capture succeeds=%s)', succeeds => {
    const {game, map, camera, viewport} = setup(true);
    const {renderer} = game;
    Object.assign(viewport, {innerWidth: 840, innerHeight: 630});
    Object.assign(renderer, {canvas: {}, forecanvas: {}, backcanvas: {}, context: {}, foreground: {}, background: {}, upscaledRendering: true});
    renderer.rescale();
    camera.lookAt(game.player);
    map.mapId = 'burrwood';
    const original = [camera.x, camera.y, renderer.canvas.width, renderer.canvas.height];
    expect([camera.gridW, camera.gridH]).toEqual([15, 7]);
    renderer.photoView = {mapId: 'burrwood', focus: {x: 40 * 16, y: 30 * 16}};
    const draw = renderer.renderFrame;
    delete renderer.renderFrame;
    renderer.drawWorldFrame = jest.fn(captureOnly => {
        expect([camera.gridW, camera.gridH]).toEqual([30, 14]);
        expect(captureOnly).toBe(true);
        expect(game.visibleTileArea).toMatchObject({x: 25, y: 23, w: 30, h: 14});
        if (!succeeds) throw Error('unavailable');
    });
    if (succeeds) renderer.renderFrame();
    else expect(() => renderer.renderFrame()).toThrow('unavailable');
    expect(renderer.drawWorldFrame).toHaveBeenCalledTimes(1);
    expect([camera.gridW, camera.gridH]).toEqual([15, 7]);
    expect([camera.x, camera.y, renderer.canvas.width, renderer.canvas.height]).toEqual(original);
    renderer.renderFrame = draw;
    game.tick();
    expect(game.visibleTileArea).toMatchObject({x: camera.gridX, y: camera.gridY, w: 15, h: 7});
});

test('resizing the camera refreshes newly visible tiles even without a position change', () => {
    const h = setup();
    h.camera.gridW = 60;
    const frame = h.frame(1100);
    expectTerrainAt(frame, h.map, 50, 7);
});

test.each([false, true])('a player step refreshes only the final camera grid (centered=%s)', centered => {
    const {game, map, frame} = setup(centered);
    const before = frame(1100);
    // Run the real step callback in the updater, before the camera follows the player.
    Object.assign(game.player, {
        onStep(callback) { game.updater.update = () => callback.call(this); },
        hasTarget: () => false, forEachAttacker() {},
    });
    Object.assign(game, {
        registerEntityDualPosition() {}, isZoningTile: () => false, updatePlayerCheckpoint() {},
        audioManager: {updateMusic() {}}, forNearestEntityAround: () => null,
    });
    Object.assign(map, {preloadNearDoors() {}, findNearestActionTileAround: () => null});
    const source = fs.readFileSync(require.resolve('./game'), 'utf8');
    const start = source.indexOf('self.player.onStep(');
    vm.runInNewContext(source.slice(start, source.indexOf('self.player.onStopPathing(', start)), {self: game, WorldScenery: {}});
    const refresh = jest.spyOn(game, 'findVisibleTiles');
    for (let step = 1; step <= 3; step++) {
        game.player.x += 16;
        game.player.gridX++;
        const after = frame(1100 + step * 100);
        if (centered && step === 3) {
            expectTerrainAt(after, map, 36, 7);
            expect(after.ground.tiles).not.toBe(before.ground.tiles);
        } else {
            expect(after.ground.tiles).toBe(before.ground.tiles);
            expect(after.high.tiles).toBe(before.high.tiles);
        }
    }
    expect(refresh).toHaveBeenCalledTimes(centered ? 1 : 0);
});

test('walking into a new scene refreshes prompts and terrain once without rescanning the map', () => {
    const {game, map, scenes, camera, frame} = setup(false, {sceneBounded: true});
    let active = scenes[0];
    game.renderer.setExtensionData = jest.fn();
    Object.assign(game.player, {
        gridX: 85, gridY: 72, getScene: () => active, setScene: scene => {active = scene;}
    });
    Object.assign(game, {
        playerPositionReady: true, app: {setBackground() {}}, bubbleManager: {clean: jest.fn(), forEachBubble() {}},
        showArrivalPrompt: jest.fn(), initAnimatedTiles: jest.fn()
    });
    const refresh = jest.spyOn(game, 'findVisibleTiles');
    game.handleScene(game.player);
    camera.setGridPosition(75, 65);
    const after = frame(1100);
    expectTerrainAt(after, map, 85, 72);
    expect(after.animated.map(tile => tile.x)).toEqual([90]);
    game.handleScene(game.player);
    jest.advanceTimersByTime(1100);
    expect(frame(2300).ground.tiles).toBe(after.ground.tiles);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(game.initAnimatedTiles).not.toHaveBeenCalled();
    expect(game.bubbleManager.clean).toHaveBeenCalledTimes(1);
    expect(game.showArrivalPrompt).toHaveBeenCalledTimes(1);
});

test('a scene change clips static and animated layers even if the camera stays still', () => {
    const {game, map, scenes, frame} = setup(false, {sceneBounded: true});
    const before = frame(1100);
    expectTerrainAt(before, map, 15, 7);
    expect(before.animated).toHaveLength(1);
    const scene = Object.assign(scenes[1], {x: 0, y: 0, width: 10, height: 10});
    map.getCurrentScene = game.player.getScene = () => scene;
    const after = frame(1200);
    expectTerrainAt(after, map, 2, 2);
    for (const layer of [after.ground, after.high]) {
        expect(layer.tiles.some(tile => tile.cellid === 7 * map.width + 15)).toBe(false);
    }
    expect(after.animated).toHaveLength(0);
    expect(after.animatedHigh).toHaveLength(0);
});

test('a replacement map and tileset use their own cells and atlas width at the same camera position', () => {
    const {game, map, frame} = setup();
    game.map = {...map, data: [[1, 2]]};
    const changed = frame(1100);
    expect(changed.ground.tiles).toHaveLength(1);
    expect(changed.high.tiles).toHaveLength(1);
    game.renderer.tileset = {width: 512, height: 256};
    const resized = frame(1200);
    expect(resized.ground.tiles[0].setW).toBe(32);
    expect(resized.high.tiles[0].setW).toBe(32);
});

test('a cutscene reaches absolute map coordinates outside the player scene and renders the destination scene', () => {
    const h = setup(true, {sceneBounded: true});
    const playerScene = h.game.player.getScene(), bounds = h.camera.bounds;
    h.pan();
    const frame = h.frame(3000);
    expect([h.camera.x, h.camera.y]).toEqual([75 * 16, 73 * 16]);
    expectTerrainAt(frame, h.map, 90, 80);
    expect(frame.animated).toEqual([h.game.animatedTiles[1]]);
    expect(frame.animatedHigh).toEqual([h.game.highAnimatedTiles[1]]);
    expect(h.game.getViewScene()).toBe(h.scenes[1]);
    expect(h.game.player.getScene()).toBe(playerScene);
    expect(h.camera.bounds).toBe(bounds);
    h.sequence.packet({type: 'step', runId: 'one', step: {type: 'camera_reset'}});
    expectTerrainAt(h.frame(3100), h.map, 15, 7);
    expect([h.camera.x, h.camera.y]).toEqual([0, 0]);
    expect(h.game.getViewScene()).toBe(playerScene);
    h.camera.setGridPosition(70, 65);
    expect([h.camera.gridX, h.camera.gridY]).toEqual([10, 16]);
});

test('animations outside the player scene are available when a cutscene reveals them', () => {
    const h = setup(false, {sceneBounded: true});
    h.map.data[h.map.GridPositionToTileIndex(90, 80) - 1] = [1, 2, 3, 4];
    h.game.initAnimatedTiles();
    expect(h.game.animatedTiles).toHaveLength(1);
    expect(h.game.visibleAnimatedTiles).toHaveLength(0);
    h.pan();
    const frame = h.frame(3000);
    expect(frame.animated).toEqual(h.game.animatedTiles);
    expect(frame.animatedHigh).toEqual(h.game.highAnimatedTiles);
});

test.each([
    ['small interior', 70, 60, 10, 9],
    ['garden at the left map edge', 0, 37, 89, 70],
    ['scene at the right map edge', 139, 5, 1, 2],
])('%s clips static and animated layers to the same authored tile columns', (name, x, y, width, height) => {
    const h = setup(false, {sceneBounded: true});
    const scene = h.scenes[0];
    Object.assign(scene, {x, y, width, height});
    Object.assign(h.game.player, {gridX: x, gridY: y});
    h.sequence.cameraActive = false;
    h.camera.bounds = null;
    h.camera.gridW = width + 4; h.camera.gridH = height + 4;
    h.camera.setGridPosition(x - 2, y - 2);
    h.map.data = [];
    const inside = [[x, y], [x + width - 1, y], [x, y + height - 1], [x + width - 1, y + height - 1]];
    const outside = [[x - 1, y], [x + width, y], [x, y - 1], [x, y + height]];
    for (const [tx, ty] of inside.concat(outside)) {
        if (!h.map.isOutOfBounds(tx, ty)) h.map.data[ty * h.map.width + tx] = [1, 2, 3, 4];
    }
    h.game.initAnimatedTiles();
    const expected = [...new Set(inside.map(([tx, ty]) => ty * h.map.width + tx))].sort((a, b) => a - b);
    for (const tiles of [h.game.visibleTerrainTiles, h.game.visibleHighTiles]) {
        expect(tiles.map(tile => tile.cellid).sort((a, b) => a - b)).toEqual(expected);
    }
    for (const tiles of [h.game.visibleAnimatedTiles, h.game.visibleAnimatedHighTiles]) {
        expect(tiles.map(tile => tile.index).sort((a, b) => a - b)).toEqual(expected);
        for (const tile of tiles) expect([tile.x, tile.y]).toEqual([tile.index % h.map.width, Math.floor(tile.index / h.map.width)]);
    }
});

test('a cutscene renders received entities beyond the player scene without changing the player scene', () => {
    const h = setup(false, {sceneBounded: true}), npc = {id: 9};
    h.game.renderingGrid = [];
    h.game.renderingGrid[80] = [];
    h.game.renderingGrid[80][90] = {9: npc};
    h.pan(); h.frame(3000);
    const visible = [];
    h.game.forEachVisibleEntityByDepth(entity => visible.push(entity));
    expect(visible).toEqual([npc]);
});

test('Move NPC follows rendered actor positions across scenes and yields to the next camera step', () => {
    const h = setup(true, {sceneBounded: true});
    const npc = h.game.entities[9] = {x: 85 * 16, y: 70 * 16};
    h.sequence.packet({type: 'step', runId: 'one', step: {type: 'move', actorId: 9, actorX: 85, actorY: 70, x: 90, y: 80, seconds: 10}});
    h.frame(1100);
    expect([h.camera.x, h.camera.y]).toEqual([70 * 16, 63 * 16]);
    npc.x += 8; npc.y += 12;
    h.frame(1200);
    expect([h.camera.x, h.camera.y]).toEqual([70 * 16 + 8, 63 * 16 + 12]);
    h.sequence.packet({type: 'move_complete', runId: 'one', actorId: 9, x: 90, y: 80});
    h.frame(1300);
    expect([h.camera.x, h.camera.y]).toEqual([75 * 16, 73 * 16]);
    h.sequence.packet({type: 'step', runId: 'one', step: {type: 'camera', x: 40, y: 35, seconds: 0}});
    h.frame(1400);
    expect([h.camera.x, h.camera.y]).toEqual([25 * 16, 28 * 16]);
});

test('Move NPC can follow server positions while the actor is outside normal entity visibility', () => {
    const h = setup(false, {sceneBounded: true});
    h.sequence.packet({type: 'step', runId: 'one', step: {type: 'move', actorId: 9, actorX: 85, actorY: 70, x: 90, y: 80, seconds: 10}});
    h.frame(1100);
    expect([h.camera.x, h.camera.y]).toEqual([70 * 16, 63 * 16]);
    h.sequence.packet({type: 'actor_move', runId: 'one', actorId: 9, x: 86, y: 70, durationMs: 400});
    h.frame(1300);
    expect([h.camera.x, h.camera.y]).toEqual([70 * 16 + 8, 63 * 16]);
    h.frame(1500);
    expect([h.camera.x, h.camera.y]).toEqual([71 * 16, 63 * 16]);
    h.sequence.packet({type: 'end', runId: 'one'});
    h.frame(1600);
    expect([h.camera.x, h.camera.y]).toEqual([0, 0]);
});

test.each(['camera_reset', 'end', 'timeout', 'disconnect'])('%s releases the cutscene map bounds and restores scene clipping', reason => {
    const h = setup(false, {sceneBounded: true});
    h.pan(); h.frame(3000);
    if (reason === 'camera_reset') h.sequence.packet({type: 'step', runId: 'one', step: {type: reason}});
    else if (reason === 'end') h.sequence.packet({type: reason, runId: 'one'});
    else if (reason === 'disconnect') h.sequence.reset();
    const frame = h.frame(reason === 'timeout' ? 17001 : 3100);
    expect(h.camera.boundsOverride).toBeNull();
    expect(h.sequence.followActor).toBeNull();
    expectTerrainAt(frame, h.map, 15, 7);
    expect(h.game.getViewScene()).toBe(h.scenes[0]);
    h.camera.setGridPosition(75, 73);
    expect([h.camera.gridX, h.camera.gridY]).toEqual([10, 16]);
});

test('idle cutscene actors remain in the render grid throughout a long camera shot', () => {
    const h = setup(), actor = {id: 9, lastUpdate: 0}, stale = {id: 10, lastUpdate: 0};
    h.game.renderingGrid = Array.from({length: h.map.height}, () => []);
    h.game.renderingGrid[80][90] = {9: actor, 10: stale};
    h.sequence.actors.set(9, []);
    h.pan(); h.frame(8000);
    h.game.garbageCollectEntities();
    expect(h.game.renderingGrid[80][90][9]).toBe(actor);
    expect(h.game.renderingGrid[80][90][10]).toBeUndefined();
});

test('a nearby return pan keeps control until the last frame and distant reveals bypass intervening rooms', () => {
    const h = setup(true, {sceneBounded: true});
    h.sequence.packet({type: 'step', runId: 'one', step: {type: 'camera', x: 25, y: 17, seconds: 0}});
    h.sequence.packet({type: 'step', runId: 'one', step: {type: 'camera_reset', seconds: .6}});
    h.frame(1300);
    expect([h.camera.x, h.camera.y]).toEqual([80, 80]);
    expect(h.sequence.cameraActive).toBe(true);
    h.frame(1600);
    expect([h.camera.x, h.camera.y]).toEqual([0, 0]);
    expect(h.sequence.cameraActive).toBe(false);
    h.pan();
    expectTerrainAt(h.frame(1650), h.map, 90, 80);
    expect(h.game.getViewScene()).toBe(h.scenes[1]);
});

test('rotating to landscape keeps the player on screen with camera following off', () => {
    const {game, camera, viewport} = setup(false);
    game.app = {initEquipmentIcons: jest.fn()};
    const renderer = game.renderer;
    Object.assign(renderer, {canvas: {}, backcanvas: {}, forecanvas: {}, context: {}, foreground: {}, background: {},
        upscaledRendering: true, viewportHeight: 1005, renderStaticCanvases: jest.fn()});
    Object.assign(viewport, {innerWidth: 390, innerHeight: 844});
    Object.assign(game.player, {x: 160, y: 352, gridX: 10, gridY: 22});
    game.resize();
    expect(camera.isVisible(game.player)).toBe(true);
    Object.assign(viewport, {innerWidth: 844, innerHeight: 390});
    renderer.viewportHeight = 188;
    game.resize();
    expect(camera.isVisible(game.player)).toBe(true);
});

test('screen jumps reuse map animations, refresh both visible layers and rebuild on new map data', () => {
    const {game, map, camera} = setup();
    game.refreshScenePrompts = jest.fn();
    map.data[80 * map.width + 90] = [3, 4];
    const scan = jest.spyOn(map, 'forEachPosition');
    game.resetZone();
    expect(game.visibleAnimatedTiles).toHaveLength(0);
    const animation = game.animatedTiles[0];
    camera.setGridPosition(75, 70);
    game.resetZone();
    expect(scan).toHaveBeenCalledTimes(1);
    expect(game.visibleAnimatedTiles[0]).toBe(animation);
    expect(game.visibleAnimatedHighTiles[0]).toBe(game.highAnimatedTiles[0]);
    map.data = Array(map.width * map.height).fill(1);
    game.resetZone();
    expect(scan).toHaveBeenCalledTimes(2);
    expect(game.visibleAnimatedTiles).toHaveLength(0);
    expect(game.visibleAnimatedHighTiles).toHaveLength(0);
});
