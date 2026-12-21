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
    for (const name of ['lib/class', 'area', 'camera', 'tile', 'map', 'renderer', 'scriptedsequenceplayer', 'taiko-band', 'game']) {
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

test('direct camera moves refresh cached terrain while sub-tile movement reuses it', () => {
    const h = setup();
    h.camera.setGridPosition(70, 65);
    const first = h.frame(1100);
    expectTerrainAt(first, h.map, 85, 72);
    h.camera.setPosition(h.camera.x + 0.5, h.camera.y + 0.5);
    const fractional = h.frame(1200);
    expect(fractional.ground.tiles).toBe(first.ground.tiles);
    expect(fractional.high.tiles).toBe(first.high.tiles);
    h.camera.setPosition(h.camera.x + 16, h.camera.y);
    const next = h.frame(1300);
    expect(next.ground.tiles).not.toBe(first.ground.tiles);
    expectTerrainAt(next, h.map, 86, 72);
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
    game.player.x += 16;
    game.player.gridX++;
    const after = frame(1200);
    expect(refresh).toHaveBeenCalledTimes(centered ? 1 : 0);
    if (centered) expectTerrainAt(after, map, 34, 7);
    else {
        expect(after.ground.tiles).toBe(before.ground.tiles);
        expect(after.high.tiles).toBe(before.high.tiles);
    }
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
