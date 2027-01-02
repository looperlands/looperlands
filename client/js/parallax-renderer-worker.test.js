const createParallax = require('./parallax-renderer-worker');
const flush = () => new Promise(resolve => setImmediate(resolve));
const source = '/img/parallax/clouds.png';
function mockContext(canvas) {
    const ctx = {canvas, globalAlpha: 1, filter: 'none'};
    for (const method of ['beginPath', 'rect', 'clip', 'drawImage', 'translate', 'rotate', 'setTransform', 'scale', 'fillRect', 'clearRect']) ctx[method] = jest.fn();
    ctx.createRadialGradient = jest.fn(() => ({addColorStop: jest.fn()}));
    const stack = [];
    ctx.save = jest.fn(() => stack.push({globalAlpha:ctx.globalAlpha, filter:ctx.filter}));
    ctx.restore = jest.fn(() => Object.assign(ctx, stack.pop()));
    return ctx;
}
function setup(options = {}) {
    let time = 0;
    const image = {close: jest.fn()}, loadImage = jest.fn().mockResolvedValue(image);
    const canvases = [];
    const createCanvas = (width, height) => {
        const canvas = {width, height}, ctx = mockContext(canvas);
        canvas.getContext = () => ctx;
        canvases.push(canvas); return canvas;
    };
    const renderer = createParallax({loadImage, createCanvas, now: () => time, fadeDuration: 0, ...options});
    const ctx = mockContext({width: 320, height: 240});
    const view = {cameraX: 100, cameraY: 200, scale: 1};
    const layer = {image: source, width: 400, height: 400, factorX: 0.5, factorY: 1.5};
    const state = {scenes: [{x: 0, y: 0, w: 100, h: 100, layers: [layer]}]};
    return {renderer, ctx, view, layer, state, image, loadImage, canvases, time: value => {time = value;}};
}
async function ready(s) {s.renderer.foreground(s.ctx, s.state, s.view); await flush(); s.ctx.drawImage.mockClear();}

test('moves in both axes at independent depths, anchored to the scene origin', async () => {
    const s = setup(); await ready(s);
    s.renderer.foreground(s.ctx, s.state, s.view);
    const before = s.ctx.drawImage.mock.calls[0];
    s.ctx.drawImage.mockClear();
    s.renderer.foreground(s.ctx, s.state, {...s.view, cameraX: 120, cameraY: 210});
    const after = s.ctx.drawImage.mock.calls[0];
    expect(after[1] - before[1]).toBe(-10);
    expect(after[2] - before[2]).toBe(-15);
    s.state.scenes[0].x = 5; s.state.scenes[0].y = 10;
    s.ctx.drawImage.mockClear();
    s.renderer.foreground(s.ctx, s.state, s.view);
    expect(s.ctx.drawImage.mock.calls[0].slice(1, 3)).toEqual([-10, -60]);
});

test.each([1, 2, 3, 1.5])('scales the same native-pixel layout at zoom %s without repeat gaps', async scale => {
    const s = setup(); await ready(s);
    Object.assign(s.ctx.canvas, {width: 320 * scale, height: 240 * scale});
    s.renderer.foreground(s.ctx, s.state, {...s.view, scale});
    const calls = s.ctx.drawImage.mock.calls;
    expect(calls[0].slice(1)).toEqual([-50 * scale, -300 * scale, 400 * scale, 400 * scale]);
    expect(calls[1][2]).toBe(calls[0][2] + calls[0][4]);
});

test('clips to scene edges and never loads offscreen scenes', async () => {
    const s = setup(); s.state.scenes[0] = {x: 10, y: 15, w: 5, h: 4, layers: [s.layer]};
    s.state.scenes.push({x: 1000, y: 1000, w: 5, h: 5, layers: [{image: '/img/parallax/mist.png'}]});
    await ready(s); s.ctx.rect.mockClear(); s.renderer.foreground(s.ctx, s.state, s.view);
    expect(s.ctx.rect).toHaveBeenCalledWith(60, 40, 80, 64);
    expect(s.loadImage).toHaveBeenCalledTimes(1);
    expect(s.loadImage).toHaveBeenCalledWith(source);
});

test('keeps ground and foreground separate and reuses the decoded image across planes', async () => {
    const s = setup(); s.state.scenes[0].layers.push({...s.layer, plane: 'ground'}); await ready(s);
    s.renderer.ground(s.ctx, s.state, s.view);
    const count = s.ctx.drawImage.mock.calls.length;
    s.ctx.drawImage.mockClear(); s.renderer.foreground(s.ctx, s.state, s.view);
    expect(s.ctx.drawImage).toHaveBeenCalledTimes(count);
    expect(s.loadImage).toHaveBeenCalledTimes(1);
});

test('ground lighting keeps its map clip when the native renderer replaces the overlay', async () => {
    const registry = require('./render-extensions-worker')();
    const s = setup();
    const clipGroundLight = jest.fn();
    const image = '/img/parallax/burrwood-dapple.png';
    Object.assign(s.layer, {image, plane: 'ground'});
    registry.register('sunlight', {layer: 'foreground', mapId: 'burrwood', clipGroundLight, draw() {}});
    registry.register('parallax-ground', {layer: 'ground', subpixel: true, draw: s.renderer.ground});
    const paint = mapId => registry.draw('ground', s.ctx, {'parallax-ground': s.state}, {...s.view, mapId});
    paint('burrwood');
    await flush();
    clipGroundLight.mockClear();
    paint('burrwood');
    expect(s.ctx.drawImage).toHaveBeenCalled();
    expect(clipGroundLight).toHaveBeenCalledWith(s.ctx, expect.objectContaining({mapId: 'burrwood'}), image);
    paint('main');
    expect(clipGroundLight).toHaveBeenCalledTimes(1);
});

test('reduced motion fixes planes to world coordinates and disables ambient drift', async () => {
    const s = setup(); Object.assign(s.layer, {driftX: 3, driftY: -2}); await ready(s);
    const view = {...s.view, reducedMotion: true};
    s.renderer.foreground(s.ctx, s.state, view);
    const before = s.ctx.drawImage.mock.calls;
    s.time(10000); s.ctx.drawImage.mockClear(); s.renderer.foreground(s.ctx, s.state, view);
    expect(s.ctx.drawImage.mock.calls).toEqual(before);
    s.ctx.drawImage.mockClear(); s.renderer.foreground(s.ctx, s.state, {...view, cameraX: 120, cameraY: 210});
    expect(s.ctx.drawImage.mock.calls[0].slice(1, 3)).toEqual([-120, -210]);
});

test('drift uses pixels per second and non-repeating layers are drawn only once', async () => {
    const s = setup(); Object.assign(s.layer, {driftX: 3, driftY: -2, repeatX: false, repeatY: false}); await ready(s);
    s.time(2000); s.renderer.foreground(s.ctx, s.state, s.view);
    expect(s.ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(s.ctx.drawImage.mock.calls[0].slice(1, 3)).toEqual([-44, -304]);
});

test('slow drift advances every frame at fractional display pixels with crisp cached artwork', async () => {
    const s = setup(), scale = 3;
    Object.assign(s.layer, {driftX: 0.55, driftY: -0.12, repeatX: false, repeatY: false});
    Object.assign(s.ctx.canvas, {width: 960, height: 720});
    await ready(s);
    const positions = [];
    for (let frame = 0; frame < 60; frame++) {
        s.time(frame * 1000 / 60);
        s.renderer.foreground(s.ctx, s.state, {...s.view, scale});
        positions.push(s.ctx.drawImage.mock.calls.at(-1).slice(1, 3));
    }
    for (let frame = 1; frame < 60; frame++) {
        expect(positions[frame][0] - positions[frame - 1][0]).toBeCloseTo(0.55 * scale / 60, 8);
        expect(positions[frame][1] - positions[frame - 1][1]).toBeCloseTo(-0.12 * scale / 60, 8);
    }
    expect(s.canvases).toHaveLength(2); // One native sample and one nearest-neighbor enlargement, reused for all frames.
    expect(s.canvases.every(canvas => canvas.getContext().imageSmoothingEnabled === false)).toBe(true);
    expect(s.ctx.imageSmoothingEnabled).toBe(true);
    expect(s.ctx.drawImage.mock.calls[0][0]).toBe(s.canvases[1]);
});

test('fractional camera motion moves opaque canopy and roots continuously on both axes', async () => {
    const s = setup();
    Object.assign(s.layer, {placed: true, width: 80, height: 100, factorX: 1.24, factorY: 1.13, opacity: 1});
    s.state.scenes[0].placements = [{x: 250, y: 350}];
    await ready(s);
    for (const factor of [1, 1.24]) {
        s.layer.factorX = factor;
        s.renderer.foreground(s.ctx, s.state, {...s.view, playerX: 200, playerY: 300});
        const before = s.ctx.drawImage.mock.calls.at(-1);
        s.renderer.foreground(s.ctx, s.state, {...s.view, cameraX: 100.1, cameraY: 200.2, playerX: 250, playerY: 350});
        const after = s.ctx.drawImage.mock.calls.at(-1);
        expect(after[1] - before[1]).toBeCloseTo(-0.1 * factor, 8);
        expect(after[2] - before[2]).toBeCloseTo(-0.2 * 1.13, 8);
        expect(s.ctx.globalAlpha).toBe(1);
    }
});

test.each([1, 2, 3])('Burrwood roots and trunks stay on the terrain grid while both crowns sway smoothly at %dx', async scale => {
    const s = setup();
    const {parallax} = require('../../tools/worlds/burrwood.json').atmosphere.find(row => row.parallax?.placements?.length);
    const layers = parallax.layers.filter(layer => layer.placed);
    const tree = {x: 250, y: 350};
    Object.assign(s.state.scenes[0], {layers, placements: [tree], id: 1});
    Object.assign(s.ctx.canvas, {width: 320 * scale, height: 240 * scale});
    const view = {...s.view, sceneId: 1, scale, viewportWidth: 320, viewportHeight: 240,
        casterClip: {left: 0, top: 0, right: 320, bottom: 240}};
    s.renderer.shadowBodies(s.state, view);
    await flush();
    for (const flipX of [false, true]) for (const time of [0, 1700, 3600, 5200]) {
        tree.flipX = flipX;
        view.parallaxTime = time;
        view.cameraX = 100.5 + time / 1000;
        view.cameraY = 200.25 + time / 2000;
        const bodies = s.renderer.shadowBodies(s.state, view);
        const draws = [];
        s.ctx.translate.mockClear();
        s.ctx.drawImage.mockImplementation((image, x, y, w, h) => {
            if (flipX) {
                [x, y] = s.ctx.translate.mock.calls.at(-1);
                x -= w;
            }
            draws.push({x, y, w, h, smoothing: s.ctx.imageSmoothingEnabled});
        });
        s.renderer.ground(s.ctx, s.state, view);
        s.renderer.entries(s.state, view).forEach(entry => entry.draw(s.ctx));
        expect(draws).toEqual(bodies.slice(0, 2).map(body => ({
            x: (body.x + Math.round(-view.cameraX)) * scale, y: (body.y + Math.round(-view.cameraY)) * scale,
            w: body.width * scale, h: body.height * scale, smoothing: false
        })));
        // Hold the camera still to isolate sway from scrolling.
        const crownsAt = parallaxTime => {
            draws.length = 0;
            s.renderer.foreground(s.ctx, s.state, {...view, parallaxTime});
            expect(draws).toHaveLength(2);
            return draws.slice();
        };
        const before = crownsAt(time), after = crownsAt(time + 1000 / 60);
        for (const [i, crown] of before.entries()) {
            expect(crown.smoothing).toBe(true);
            const movement = Math.hypot(after[i].x - crown.x, after[i].y - crown.y);
            expect(movement).toBeGreaterThan(0);
            expect(movement).toBeLessThan(1);
        }
    }
});

test('overlapping crowns draw the same opaque foreground when a player walks underneath', async () => {
    const s = setup(), scene = s.state.scenes[0];
    const crown = {...s.layer, placed: true, shadowPart: 'crown', width: 96, height: 88, factorX: 1, factorY: 1};
    scene.layers = [crown, {...crown, offsetY: -10}, {...s.layer, repeatX: false, repeatY: false}];
    scene.placements = [{x: 215, y: 295}];
    await ready(s);
    const draw = player => {
        const layers = [];
        s.ctx.drawImage.mockImplementation((...args) => layers.push({args, opacity: s.ctx.globalAlpha}));
        s.renderer.foreground(s.ctx, s.state, {...s.view, player});
        return layers;
    };
    const clear = draw({x: 390, y: 350});
    expect(clear).toHaveLength(3);
    expect(clear.slice(0, 2).map(layer => layer.opacity)).toEqual([1, 1]);
    expect(draw({x: 192, y: 288})).toEqual(clear);
    expect(s.ctx.createRadialGradient).not.toHaveBeenCalled();
});

test('placed foliage uses the enhanced surface when available and the original group after context loss', async () => {
    const s = setup();
    Object.assign(s.layer, {placed:true, factorX:1, factorY:1, width:64, height:64});
    s.state.scenes[0].placements = [{x:245, y:300}];
    await ready(s);
    const shaded = {};
    const shadePlacedForeground = jest.fn().mockReturnValueOnce(shaded);
    const draw = () => s.renderer.foreground(s.ctx, s.state, {...s.view, shadePlacedForeground});
    draw();
    expect(s.ctx.drawImage).toHaveBeenLastCalledWith(shaded, 0, 0);
    draw();
    expect(s.ctx.drawImage).toHaveBeenLastCalledWith(shadePlacedForeground.mock.lastCall[0].canvas, 0, 0);
});

test.each(['shadeForegroundSprites', 'shadePlacedForeground'])('%s copies the native WebGL viewport without scaling or stale borders', async method => {
    const s = setup();
    Object.assign(s.layer, {placed:true, factorX:1, factorY:1, width:64, height:64});
    s.state.scenes[0].placements = [{x:245, y:300}];
    await ready(s);
    const display = {width:960, height:720};
    const view = {...s.view, [method]: () => display};
    s.renderer.foreground(s.ctx, s.state, view);
    expect(s.ctx.drawImage).toHaveBeenLastCalledWith(display, 0, 480, 320, 240, 0, 0, 320, 240);
    Object.assign(s.ctx.canvas, {width:480, height:360});
    s.renderer.foreground(s.ctx, s.state, view);
    expect(s.ctx.drawImage).toHaveBeenLastCalledWith(display, 0, 360, 480, 360, 0, 0, 480, 360);
});

test('foreground sprite batches reuse the same displayed crowns and preserve intervening mist', async () => {
    const s = setup(), scene = s.state.scenes[0];
    const crown = {...s.layer, placed:true, width:53, height:41, factorX:1.02, factorY:1,
        opacity:.8, nightOpacity:.4, nightBrightness:.6, swayX:.75};
    scene.layers = [crown, {...crown, width:48, pixelSnap:true},
        {...s.layer, repeatX:false, repeatY:false}, {...crown, offsetY:17}];
    scene.placements = [{x:245, y:300, scale:1.25, flipX:true}];
    const view = {...s.view, scale:1.5, cameraX:100.25, lightIntensity:.25, parallaxTime:360};
    Object.assign(s.ctx.canvas, {width:480, height:360});
    await ready(s);
    const direct = [];
    s.ctx.drawImage.mockImplementation((image, x, y, width, height) => {
        if (x !== 0 || y !== 0) return; // Mist does not use a flipped transform.
        const [right, top] = s.ctx.translate.mock.lastCall;
        direct.push({image, x:right - width, y:top, width, height, opacity:s.ctx.globalAlpha,
            flipX:true, smooth:s.ctx.imageSmoothingEnabled});
    });
    s.renderer.foreground(s.ctx, s.state, view);
    const mist = s.ctx.drawImage.mock.calls[2], allocations = s.canvases.length;
    expect(direct).toHaveLength(3);
    expect(direct[0].opacity).toBeCloseTo(.44);
    expect(Number.isInteger(direct[0].x)).toBe(false);
    expect(direct[1].smooth).toBe(false);
    s.ctx.drawImage.mockReset();
    const first = {}, last = {};
    const shadeForegroundSprites = jest.fn().mockReturnValueOnce(first).mockReturnValueOnce(last);
    const shadePlacedForeground = jest.fn();
    s.renderer.foreground(s.ctx, s.state, {...view, shadeForegroundSprites, shadePlacedForeground});
    expect(shadeForegroundSprites.mock.calls.map(([batch]) => batch)).toEqual([direct.slice(0, 2), direct.slice(2)]);
    expect(s.ctx.drawImage.mock.calls).toEqual([[first,0,0], mist, [last,0,0]]);
    expect(shadePlacedForeground).not.toHaveBeenCalled();
    expect(s.canvases).toHaveLength(allocations);
});

test('failed sprite shading still draws the group through the existing lighting callback or directly', async () => {
    const s = setup();
    Object.assign(s.layer, {placed:true, width:64, height:64, factorX:1, factorY:1});
    s.state.scenes[0].placements = [{x:245, y:300}];
    await ready(s);
    const shadeForegroundSprites = jest.fn(() => null);
    const shadePlacedForeground = jest.fn();
    s.renderer.foreground(s.ctx, s.state, {...s.view, shadeForegroundSprites, shadePlacedForeground});
    const [group] = shadePlacedForeground.mock.lastCall;
    const [{image}] = shadeForegroundSprites.mock.lastCall[0];
    expect(group.drawImage.mock.calls).toEqual([[image,113,68,64,64]]);
    expect(s.ctx.drawImage.mock.calls).toEqual([[group.canvas,0,0]]);
    s.ctx.drawImage.mockClear();
    s.renderer.foreground(s.ctx, s.state, {...s.view, shadeForegroundSprites});
    expect(s.ctx.drawImage.mock.calls).toEqual(group.drawImage.mock.calls);
});

test('groups exceeding the raster budget paint in order without submitting evicted images', async () => {
    const s = setup(), scene = s.state.scenes[0];
    scene.placements = [{x:245, y:300, scale:2}];
    scene.layers = Array.from({length:5}, (_, i) => ({...s.layer, placed:true, width:512-i, height:512}));
    await ready(s);
    const widths = [], shadeForegroundSprites = jest.fn();
    s.ctx.drawImage.mockImplementation(image => widths.push(image.width));
    s.renderer.foreground(s.ctx, s.state, {...s.view, shadeForegroundSprites});
    expect(shadeForegroundSprites).not.toHaveBeenCalled();
    expect(widths).toEqual([1024,1022,1020,1018,1016]);
});

test('cloud light shades adjacent overhead crowns once and keeps distant effects in their original order', async () => {
    const s = setup(), scene = s.state.scenes[0];
    const crown = {...s.layer, placed:true, factorX:1, factorY:1, swayX:.75, width:52, height:40};
    const sky = {...s.layer, width:68, repeatX:false, repeatY:false};
    scene.placements = [{x:245, y:300}];
    scene.layers = [crown, {...crown, width:53}, sky, {...crown, width:64}];
    s.view.scale = 2;
    Object.assign(s.ctx.canvas, {width:640, height:480});
    await ready(s);
    s.time(360);
    const view = {...s.view, cameraX:100.25};
    s.renderer.foreground(s.ctx, s.state, view);
    const baseline = s.ctx.drawImage.mock.calls.slice();
    expect(baseline).toHaveLength(4);
    expect(Number.isInteger(baseline[0][1])).toBe(false);
    const batches = [];
    const shadePlacedForeground = jest.fn(group => {
        batches.push(group.drawImage.mock.calls.slice());
        group.drawImage.mockClear();
    });
    s.ctx.drawImage.mockClear();
    s.renderer.foreground(s.ctx, s.state, {...view, shadePlacedForeground});
    expect(batches).toEqual([baseline.slice(0,2),baseline.slice(3)]);
    const [group] = shadePlacedForeground.mock.calls[0];
    expect(group.canvas).toMatchObject({width:640, height:480});
    expect(group.clearRect).toHaveBeenCalledTimes(2);
    expect(s.ctx.drawImage.mock.calls).toEqual([[group.canvas,0,0],baseline[2],[group.canvas,0,0]]);
    const count = s.canvases.length;
    s.renderer.foreground(s.ctx, s.state, {...view, shadePlacedForeground});
    expect(s.canvases).toHaveLength(count);
    scene.placements[0].x = 9999;
    shadePlacedForeground.mockClear();
    s.renderer.foreground(s.ctx, s.state, {...view, shadePlacedForeground});
    expect(shadePlacedForeground).not.toHaveBeenCalled();
});

test('pixel art drift snaps shared repeat edges without filtering at fractional zoom', async () => {
    const s = setup();
    Object.assign(s.layer, {pixelSnap: true, width: 85, height: 65, driftX: 5, driftY: 7});
    await ready(s);
    s.time(525);
    s.renderer.foreground(s.ctx, s.state, {...s.view, cameraX: 100.1, cameraY: 200.2, scale: 1.5});
    expect(s.ctx.imageSmoothingEnabled).toBe(false);
    const tiles = s.ctx.drawImage.mock.calls;
    for (const tile of tiles) expect(tile.slice(1).every(Number.isInteger)).toBe(true);
    const [, x, y, w, h] = tiles[0];
    expect(tiles[1][1]).toBe(x + w);
    expect(tiles.find(tile => tile[2] > y)[2]).toBe(y + h);
});

test('fractional repeated images meet at identical edges at non-integer zoom', async () => {
    const s = setup(); await ready(s);
    s.time(31); s.layer.driftY = 0.12;
    s.renderer.foreground(s.ctx, s.state, {...s.view, cameraX: 100.1, cameraY: 200.2, scale: 1.5});
    const [first, next] = s.ctx.drawImage.mock.calls;
    expect(next[2]).toBeCloseTo(first[2] + first[4], 10);
});

test('raster variants reuse warm sizes and release buffers within their memory budget', async () => {
    const s = setup(); await ready(s);
    for (let width = 256; width < 296; width++) {
        s.layer.width = width;
        s.renderer.foreground(s.ctx, s.state, {...s.view, scale: 3});
    }
    expect(s.canvases.filter(canvas => canvas.width > 0).length).toBeLessThanOrEqual(32);
    expect(s.canvases.reduce((bytes, canvas) => bytes + canvas.width * canvas.height * 4, 0)).toBeLessThanOrEqual(16 * 1024 * 1024);
    const warm = s.canvases.length;
    s.renderer.foreground(s.ctx, s.state, {...s.view, scale: 3});
    expect(s.canvases).toHaveLength(warm);
});

test('parallax images load from the same client release as the renderer', async () => {
    const request = jest.spyOn(global, 'fetch').mockResolvedValue({ok: false, status: 404});
    try {
        await ready(setup({loadImage: undefined}));
        const [url] = request.mock.calls[0];
        const pathFrom = base => new URL(url, 'https://game.test' + base).pathname;
        expect(pathFrom('/_client/revision/js/renderer-webworker.js')).toBe('/_client/revision' + source);
        expect(pathFrom('/js/renderer-webworker.js')).toBe(source);
        expect(pathFrom('/local/')).toBe(source);
    } finally {
        request.mockRestore();
    }
});

test('missing and malformed assets cannot flood requests or stop rendering', async () => {
    const s = setup(); s.loadImage.mockRejectedValue(new Error('404'));
    s.state.scenes[0].layers.push(null, {image: 'https://example.org/image.png'}, {image: '/img/parallax/../secret.png'});
    await ready(s);
    for (let frame = 0; frame < 20; frame++) s.renderer.foreground(s.ctx, s.state, s.view);
    expect(s.loadImage).toHaveBeenCalledTimes(1);
    expect(s.ctx.drawImage).not.toHaveBeenCalled();
    expect(() => s.renderer.foreground(s.ctx, {scenes: [null, {}, {x: 0, y: 0, w: 2, h: 2, layers: {}}]}, s.view)).not.toThrow();
});

test('bounded image cache closes evicted bitmaps and stale asynchronous loads', async () => {
    const s = setup(); let resolve;
    s.loadImage.mockImplementationOnce(() => new Promise(done => {resolve = done;}));
    await ready(s);
    for (let i = 0; i < 17; i++) {
        s.layer.image = '/img/parallax/layer-' + i + '.png';
        s.renderer.foreground(s.ctx, s.state, s.view); await flush();
    }
    const stale = {close: jest.fn()}; resolve(stale); await flush();
    expect(stale.close).toHaveBeenCalledTimes(1);
    expect(s.image.close).toHaveBeenCalled();
});

test('clearing extension data leaves no scenery after a map transition', async () => {
    const s = setup(); await ready(s);
    s.renderer.foreground(s.ctx, null, s.view);
    s.renderer.ground(s.ctx, {scenes: []}, s.view);
    expect(s.ctx.drawImage).not.toHaveBeenCalled();
});

test('recessed surfaces scroll slower than terrain and preserve the map until their image is ready', async () => {
    const s = setup();
    Object.assign(s.layer, {plane: 'background', factorX: .62, factorY: .62});
    Object.assign(s.state.scenes[0], {cutoutColors: [[254,173,2], [999,0,0]], backgroundColor: '#fead02'});
    const view = {...s.view, viewportWidth: 320, viewportHeight: 240};
    expect(s.renderer.terrainCutouts(s.state, view)).toEqual([]);
    await flush();
    expect(s.renderer.terrainCutouts(s.state, view)).toEqual([{x: 0, y: 0, w: 1600, h: 1600, colors: [[254,173,2]]}]);
    s.renderer.background(s.ctx, s.state, view);
    const before = s.ctx.drawImage.mock.calls.at(-1);
    s.renderer.background(s.ctx, s.state, {...view, cameraX: 110, cameraY: 210});
    const after = s.ctx.drawImage.mock.calls.at(-1);
    expect(after[1] - before[1]).toBeCloseTo(-6.2);
    expect(after[2] - before[2]).toBeCloseTo(-6.2);
    expect(s.ctx.fillRect).toHaveBeenCalled();
    expect(s.renderer.terrainCutouts(null, view)).toEqual([]);
    expect(s.renderer.terrainCutouts(s.state, {...view, cameraX: 2000})).toEqual([]);
});

test('failed recessed image loads leave original terrain opaque', async () => {
    const s = setup(); s.loadImage.mockRejectedValue(new Error('404'));
    s.layer.plane = 'background'; s.state.scenes[0].cutoutColors = [[72,196,248]];
    const view = {...s.view, viewportWidth: 320, viewportHeight: 240};
    s.renderer.terrainCutouts(s.state, view); await flush();
    expect(s.renderer.terrainCutouts(s.state, view)).toEqual([]);
    expect(s.loadImage).toHaveBeenCalledTimes(1);
});

test('placed trees stay anchored over a long walk, while their crown projects around the viewport center', async () => {
    const s = setup();
    Object.assign(s.layer, {placed: true, width: 80, height: 100, factorX: 1.2, factorY: 1.2});
    s.state.scenes[0].placements = [{x: 250, y: 350}, {x: 1250, y: 1350}];
    await ready(s); s.renderer.foreground(s.ctx, s.state, s.view);
    const first = s.ctx.drawImage.mock.calls[0].slice(1);
    s.ctx.drawImage.mockClear();
    s.renderer.foreground(s.ctx, s.state, {...s.view, cameraX: 1100, cameraY: 1200});
    expect(s.ctx.drawImage.mock.calls[0].slice(1)).toEqual(first);
    s.ctx.drawImage.mockClear();
    s.renderer.foreground(s.ctx, s.state, {...s.view, cameraX: 120, cameraY: 210});
    expect(s.ctx.drawImage.mock.calls[0][1]).toBe(first[0] - 24);
    expect(s.ctx.drawImage.mock.calls[0][2]).toBe(first[1] - 12);
});

test('placed roots stay on the collision footprint; reduced motion aligns upper tree heights to the same anchor', async () => {
    const s = setup();
    Object.assign(s.layer, {placed: true, width: 80, height: 100, factorX: 1.2, factorY: 1.2, anchorY: 0.9});
    s.state.scenes[0].placements = [{x: 250, y: 350}]; await ready(s);
    s.renderer.foreground(s.ctx, s.state, {...s.view, reducedMotion: true});
    expect(s.ctx.drawImage.mock.calls[0].slice(1)).toEqual([110, 60, 80, 100]);
});

test('placed trunks expose world depth and use display scale for actor interleaving', async () => {
    const s = setup();
    Object.assign(s.layer, {placed: true, plane: 'entities', width: 80, height: 100, factorX: 1, factorY: 1});
    s.state.scenes[0].placements = [{x: 250, y: 350}, {x: 10000, y: 10000}, null];
    const view = {...s.view, scale: 3, viewportWidth: 320, viewportHeight: 240};
    expect(s.renderer.entries(s.state, view)).toEqual([]); await flush();
    const entries = s.renderer.entries(s.state, view);
    expect(entries).toHaveLength(1); expect(entries[0].y).toBe(350);
    entries[0].draw(s.ctx);
    expect(s.ctx.drawImage.mock.calls[0].slice(1)).toEqual([330, 300, 240, 300]);
});

test('custom tree artwork casts from the shared placement and leaves unrelated layers clear', async () => {
    const s = setup();
    const layer = {placed: true, image: '/img/parallax/custom-oak.png', width: 80, height: 100, plane: 'foreground'};
    Object.assign(s.state.scenes[0], {
        id: 1, x: 2, y: 3, placements: [{x: 176, y: 300, scale: 1.5, flipX: true}],
        layers: [
            {...layer, plane: 'ground', shadowPart: 'roots'},
            {...layer, plane: 'entities', shadowPart: 'trunk'},
            {...layer, shadowPart: 'crown', offsetY: -64},
            layer,
            {...layer, shadowPart: 'roots', placed: false},
            {...layer, shadowPart: 'unknown'}
        ]
    });
    const view = {...s.view, sceneId: 1, viewportWidth: 320, viewportHeight: 240,
        casterClip: {left: 0, top: 0, right: 320, bottom: 240}};
    s.renderer.shadowBodies(s.state, view);
    await flush();
    const bodies = s.renderer.shadowBodies(s.state, view);
    expect(bodies).toHaveLength(3);
    expect(bodies[0]).toMatchObject({receivesOnGround: true, body: {depth: 1, slope: 0}});
    expect(bodies[1]).toMatchObject({rootX: 208, rootY: 348, body: {slope: 1}});
    expect(bodies[2]).toMatchObject({y: bodies[1].y - 96, width: 120, height: 150, flipX: true, body: {raised: true}});
    delete s.state.scenes[0].layers[2].shadowPart;
    expect(s.renderer.shadowBodies(s.state, view)).toHaveLength(2);
});

test.each([false, true])('forest roots, trunk and all crowns share their drawn pose (flipped %s)', async flipX => {
    const s = setup(), {bodyHeight, casterClip} = require('./height-shadows-worker');
    const forest = require('../../tools/worlds/main.json').atmosphere.find(scene => scene.sceneId === '628').parallax;
    const tree = forest.placements.find(p => p.y > 200 && p.flipX === flipX);
    const layers = forest.layers.filter(layer => layer.placed);
    const scene = {id: '628', x: 0, y: 0, w: 120, h: 120, placements: [tree], layers};
    s.state.scenes = [scene];
    const view = {viewportWidth: 320, viewportHeight: 240, scale: 2, sceneId: '628', casterClip: casterClip(320, 240)};
    Object.assign(s.ctx.canvas, {width: 640, height: 480});
    const frame = (offset, time) => {
        Object.assign(view, {cameraX: tree.x - 150 + offset, cameraY: tree.y - 150 + offset, parallaxTime: time});
        s.ctx.drawImage.mockClear(); s.ctx.translate.mockClear();
        const bodies = s.renderer.shadowBodies(s.state, view);
        s.renderer.ground(s.ctx, s.state, view);
        s.renderer.entries(s.state, view).forEach(entry => entry.draw(s.ctx));
        s.renderer.foreground(s.ctx, s.state, view);
        expect(bodies.map(body => body.receivesOnGround)).toEqual([true, false, false, false, false]);
        expect(s.ctx.drawImage).toHaveBeenCalledTimes(5);
        bodies.forEach((sprite, i) => {
            const [, drawX, drawY, drawW, drawH] = s.ctx.drawImage.mock.calls[i];
            const [x, y] = flipX ? s.ctx.translate.mock.calls[i] : [drawX, drawY];
            expect(sprite.flipX).toBe(flipX);
            expect(sprite.width).toBe(drawW / view.scale);
            expect(sprite.height).toBe(drawH / view.scale);
            expect(sprite.x).toBe(Math.round(view.cameraX + (x - (flipX ? drawW : 0)) / view.scale));
            expect(sprite.y).toBe(Math.round(view.cameraY + y / view.scale));
        });
        return bodies;
    };
    Object.assign(view, {cameraX: tree.x - 150, cameraY: tree.y - 150});
    s.renderer.shadowBodies(s.state, view); await flush();
    const [roots, trunk, ...crowns] = frame(0, 0);
    expect(trunk).toMatchObject({rootX: tree.x, rootY: tree.y});
    expect([roots, ...crowns].every(sprite => sprite.rootX === undefined)).toBe(true);
    expect(roots.body.raised).toBeUndefined();
    expect(roots.body.front).toBeLessThan(5);
    const trunkFoot = trunk.y + trunk.body.base;
    expect(trunkFoot - trunk.body.depth).toBeLessThanOrEqual(tree.y);
    expect(trunkFoot).toBeGreaterThanOrEqual(tree.y);
    for (const crown of crowns) {
        const {base, front, slope, depth, raised} = crown.body;
        expect(raised).toBe(true);
        const middle = crown.height / 2;
        const midFoot = crown.y + middle + bodyHeight(base - middle, front, slope);
        expect(Math.abs(midFoot - depth / 2 - tree.y)).toBeLessThanOrEqual(1);
    }
    const moved = frame(61.5, 1800);
    expect([moved[0].x, moved[0].y]).toEqual([roots.x, roots.y]);
    expect(moved.at(-1).x).not.toBe(crowns.at(-1).x);
    expect(s.renderer.shadowBodies(s.state, {...view, sceneId: 'other'})).toEqual([]);
});

test.each(['upper', 'lower'])('snow accumulates on exposed %s foliage and moves with mirrored crowns', async part => {
    const width = 16, height = 16;
    const leaves = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) for (let x = 1; x < width; x++) {
        leaves.set([40, y < 4 ? 190 : y < 10 ? 140 : 45, 54, 255], (y * width + x) * 4);
    }
    const read = jest.fn(() => ({data: leaves.slice()})), write = jest.fn();
    const s = setup({createCanvas(w, h) {
        const canvas = {width: w, height: h}, ctx = mockContext(canvas);
        canvas.getContext = () => ctx;
        ctx.getImageData = read;
        ctx.putImageData = write;
        return canvas;
    }});
    Object.assign(s.layer, {image: '/img/parallax/forest-canopy-' + part + '.png',
        placed: true, width, height, swayX: 2, swayY: .5});
    s.state.scenes[0].placements = [{x: 250, y: 350}, {x: 310, y: 350, flipX: true}];
    await ready(s);
    const frame = options => {
        s.ctx.drawImage.mockClear();
        s.renderer.foreground(s.ctx, s.state, {...s.view, ...options});
        return s.ctx.drawImage.mock.calls[0];
    };
    const [dry] = frame();
    expect(read).not.toHaveBeenCalled();
    const [dusting, x] = frame({snowDepth: .25});
    expect(read).toHaveBeenCalledTimes(1);
    expect(s.ctx.drawImage.mock.calls[1][0]).toBe(dusting);
    expect(s.ctx.scale).toHaveBeenCalledWith(-1, 1);
    const moved = frame({snowDepth: .251, parallaxTime: 1500});
    expect(moved[1]).not.toBe(x);
    expect(moved[0]).toBe(dusting);
    expect(read).toHaveBeenCalledTimes(1);

    const [deep] = frame({snowDepth: 1, reducedMotion: true});
    expect(deep).not.toBe(dusting);
    const [light, full] = write.mock.calls.map(([image]) => image.data);
    const snowPixels = data => data.filter((blue, i) => i % 4 === 2 && blue > 180).length;
    expect(snowPixels(light)).toBeGreaterThan(0);
    expect(snowPixels(full)).toBeGreaterThan(snowPixels(light));
    expect(full.every((value, i) => i % 4 !== 3 || value === leaves[i])).toBe(true);
    expect(full.slice(-width * 4)).toEqual(leaves.slice(-width * 4)); // Shaded underside.
    expect(frame({snowDepth: 0})[0]).toBe(dry);
    const [night] = frame({snowDepth: 1, lightIntensity: 0});
    expect(night.getContext().fillRect.mock.invocationCallOrder[0]).toBeGreaterThan(write.mock.invocationCallOrder.at(-1));
});

test.each(['burrwood','main'])('%s foliage uses a thin crown-edge snow cap instead of broad white coverage', async mapId => {
    const width = 16, height = 16;
    const leaves = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) leaves.set([40, 160, 54, 255], i * 4);
    const write = jest.fn();
    const s = setup({createCanvas(w, h) {
        const canvas = {width: w, height: h}, ctx = mockContext(canvas);
        canvas.getContext = () => ctx;
        ctx.getImageData = () => ({data: leaves.slice()});
        ctx.putImageData = write;
        return canvas;
    }});
    Object.assign(s.layer, {image: '/img/parallax/forest-canopy-upper.png', placed: true, width, height});
    s.state.scenes[0].placements = [{x: 250, y: 350}];
    await ready(s);
    s.renderer.foreground(s.ctx, s.state, {...s.view, mapId, snowDepth: 1});
    const ridge = write.mock.calls.at(-1)[0].data;
    expect(ridge[2]).toBeGreaterThan(leaves[2]);
    expect(ridge.slice(7 * width * 4)).toEqual(leaves.slice(7 * width * 4));
    expect(ridge.every((value, i) => i % 4 !== 3 || value === leaves[i])).toBe(true);
    s.renderer.foreground(s.ctx, s.state, {...s.view, mapId: 'other', snowDepth: 1});
    expect(write.mock.calls.length).toBe(2);
});

test.each(['forest-trunk', 'forest-roots', 'mist'])('snow does not alter placed %s artwork', async image => {
    const s = setup();
    Object.assign(s.layer, {image: '/img/parallax/' + image + '.png', placed: true});
    s.state.scenes[0].placements = [{x: 250, y: 350}];
    await ready(s);
    s.renderer.foreground(s.ctx, s.state, s.view);
    s.renderer.foreground(s.ctx, s.state, {...s.view, snowDepth: 1});
    expect(s.ctx.drawImage.mock.calls[1][0]).toBe(s.ctx.drawImage.mock.calls[0][0]);
});

test('overhead trees follow ambient darkness and exclude higher-priority regions', async () => {
    const s = setup();
    Object.assign(s.layer, {placed: true, plane: 'foreground', width: 80, height: 100});
    s.state.scenes[0].placements = [{x: 250, y: 350}];
    s.state.scenes[0].exclude = [{x: 200, y: 250, w: 32, h: 32}];
    await ready(s);
    const filters=[];s.ctx.drawImage.mockImplementation(()=>filters.push(s.ctx.filter));
    s.renderer.foreground(s.ctx,s.state,{...s.view,lightIntensity:.18});
    expect(filters).toContain('none');
    expect(s.canvases.some(c=>c.getContext().fillRect.mock.calls.length>0)).toBe(true);expect(s.ctx.clip).toHaveBeenCalledWith('evenodd');
});

test('sway is bounded, gradual, anchored per tree and disabled by reduced motion', async () => {
    const s=setup();Object.assign(s.layer,{placed:true,width:80,height:100,factorX:1,factorY:1,swayX:2,swayY:.5,swayPeriod:6});
    s.state.scenes[0].placements=[{x:250,y:350}];await ready(s);
    const draw=(time,view=s.view)=>{s.time(time);s.ctx.drawImage.mockClear();s.renderer.foreground(s.ctx,s.state,view);return s.ctx.drawImage.mock.calls[0];};
    const first=draw(1000),next=draw(1000+1000/60),later=draw(2200);
    expect(next[1]).not.toBe(first[1]);expect(Math.abs(next[1]-first[1])).toBeLessThan(.1);
    expect(Math.abs(later[1]-first[1])).toBeLessThanOrEqual(4);
    const moved=draw(1000,{...s.view,cameraX:s.view.cameraX+10});expect(moved[1]).toBeCloseTo(first[1]-10);
    expect(draw(1000,{...s.view,reducedMotion:true})).toEqual(draw(4000,{...s.view,reducedMotion:true}));
    delete s.layer.swayX;delete s.layer.swayY;expect(draw(1000)).toEqual(draw(4000));
});

test('overhead mist dims at night with configurable opacity and brightness', async () => {
    const s=setup();s.layer.opacity=.4;await ready(s);
    const draws=[];s.ctx.drawImage.mockImplementation(()=>draws.push({alpha:s.ctx.globalAlpha,filter:s.ctx.filter}));
    s.renderer.foreground(s.ctx,s.state,{...s.view,lightIntensity:0});
    expect(draws[0].alpha).toBeCloseTo(.18);expect(draws[0].filter).toBe('none');
    expect(s.canvases.some(c=>c.getContext().fillStyle==='rgba(0,0,0,0.453125)')).toBe(true);
    draws.length=0;Object.assign(s.layer,{nightOpacity:1,nightBrightness:1});
    s.renderer.foreground(s.ctx,s.state,{...s.view,lightIntensity:0});
    expect(draws[0]).toEqual({alpha:.4,filter:'none'});
    expect(s.ctx.globalAlpha).toBe(1);expect(s.ctx.filter).toBe('none');
});


test('newly decoded atmospheric layers fade smoothly without changing their configured opacity', async () => {
    const s = setup({fadeDuration: 800});
    Object.assign(s.layer, {opacity: .8});
    s.state.scenes[0].placements = [{x: 250, y: 350}];
    await ready(s);
    const alphas = [];
    s.ctx.drawImage.mockImplementation(() => alphas.push(s.ctx.globalAlpha));
    const draw = (time, view = s.view) => {
        s.time(time); alphas.length = 0;
        s.renderer.foreground(s.ctx, s.state, view);
        return alphas[0];
    };
    expect(draw(0)).toBe(0);
    expect(draw(400)).toBeCloseTo(.4);
    expect(draw(800)).toBeCloseTo(.8);
    expect(draw(1600)).toBeCloseTo(.8);
    expect(draw(0, {...s.view, reducedMotion: true})).toBeCloseTo(.8);
    expect(s.loadImage).toHaveBeenCalledTimes(1);
    expect(s.layer.opacity).toBe(.8);
});

test('recessed terrain is opaque when its cutout first becomes ready', async () => {
    const s = setup({fadeDuration: 800}); s.layer.plane = 'background';
    s.state.scenes[0].cutoutColors = [[0, 0, 0]];
    s.renderer.background(s.ctx, s.state, s.view); await flush();
    const alpha = []; s.ctx.drawImage.mockImplementation(() => alpha.push(s.ctx.globalAlpha));
    s.renderer.background(s.ctx, s.state, s.view);
    expect(alpha[0]).toBe(1);
    expect(s.renderer.terrainCutouts(s.state, {...s.view, viewportWidth:320, viewportHeight:240})).toHaveLength(1);
});


test('placed trees appear fully opaque immediately after decoding', async () => {
    const s = setup({fadeDuration: 800});
    Object.assign(s.layer, {placed:true, opacity:1});
    s.state.scenes[0].placements = [{x:250,y:350}]; await ready(s);
    const alpha = []; s.ctx.drawImage.mockImplementation(()=>alpha.push(s.ctx.globalAlpha));
    s.renderer.foreground(s.ctx,s.state,s.view);
    expect(alpha[0]).toBe(1);
});


test('visible trees gate frame readiness until decoded, with a bounded wait for stalled loads', async () => {
    let resolve;
    const s = setup({loadImage:()=>new Promise(r=>{resolve=r;})}); s.layer.placed=true;
    const view={...s.view,viewportWidth:320,viewportHeight:240};
    expect(s.renderer.ready(s.state,view)).toBe(false); await flush();
    expect(s.renderer.ready(s.state,view)).toBe(false);
    s.time(3000); expect(s.renderer.ready(s.state,view)).toBe(true);
    resolve(s.image); await flush(); s.time(0);
    expect(s.renderer.ready(s.state,view)).toBe(true);
});

test('failed tree images and offscreen scenes never prevent frame readiness', async () => {
    const s=setup({loadImage:()=>Promise.reject(new Error('missing'))}); s.layer.placed=true;
    const view={...s.view,viewportWidth:320,viewportHeight:240};
    expect(s.renderer.ready(s.state,view)).toBe(false); await flush();
    expect(s.renderer.ready(s.state,view)).toBe(true);
    expect(s.renderer.ready(s.state,{...view,cameraX:10000})).toBe(true);
});

test('spaced shadows leave quiet gaps, move continuously, and follow ground camera motion', async () => {
    const s = setup();
    Object.assign(s.view, {cameraX: 0, cameraY: 0});
    Object.assign(s.layer, {plane: 'ground', width: 64, height: 64, factorX: 1, factorY: 1,
        spacingX: 256, spacingY: 512, driftY: -30, opacity: .27});
    s.renderer.ground(s.ctx, s.state, s.view); await flush(); s.ctx.drawImage.mockClear();
    s.renderer.ground(s.ctx, s.state, s.view);
    expect(s.ctx.drawImage.mock.calls.map(call => call.slice(1))).toEqual([[0, 0, 64, 64], [256, 0, 64, 64]]);
    s.time(1000 / 60); s.ctx.drawImage.mockClear(); s.renderer.ground(s.ctx, s.state, s.view);
    expect(s.ctx.drawImage.mock.calls[0][2]).toBeCloseTo(-.5);
    s.ctx.drawImage.mockClear(); s.renderer.ground(s.ctx, s.state, {...s.view, cameraX: 10, cameraY: 12});
    expect(s.ctx.drawImage.mock.calls[0].slice(1, 3)).toEqual([-10, -12.5]);
    s.ctx.drawImage.mockClear(); s.time(6000); s.renderer.ground(s.ctx, s.state, s.view);
    expect(s.ctx.drawImage).not.toHaveBeenCalled(); // Entire viewport lies in the gap between flyovers.
    s.renderer.ground(s.ctx, s.state, {...s.view, reducedMotion: true});
    expect(s.ctx.drawImage.mock.calls[0].slice(1, 3)).toEqual([0, 0]);
});


test('current-scene-only layers disappear inside caves even when the outdoor scene remains in view', async () => {
    const s = setup(); s.state.scenes[0].id = 'outside';
    Object.assign(s.layer, {plane: 'ground', activeSceneOnly: true});
    s.renderer.ground(s.ctx, s.state, {...s.view, sceneId: 'cave'}); await flush();
    expect(s.loadImage).not.toHaveBeenCalled();
    s.renderer.ground(s.ctx, s.state, {...s.view, sceneId: 'outside'}); await flush();
    s.renderer.ground(s.ctx, s.state, {...s.view, sceneId: 'outside'});
    expect(s.ctx.drawImage).toHaveBeenCalled();
    s.ctx.drawImage.mockClear();
    s.renderer.ground(s.ctx, s.state, {...s.view, sceneId: 'cave'});
    expect(s.ctx.drawImage).not.toHaveBeenCalled();
});

test('curved flight follows an ellipse, turns along its tangent, and freezes under reduced motion', async () => {
    const s = setup(); Object.assign(s.view, {cameraX: 0, cameraY: 0});
    Object.assign(s.layer, {width: 40, height: 40, factorX: 1, factorY: 1, offsetX: 100, offsetY: 80,
        repeatX: false, repeatY: false, orbitRadius: 60, orbitPeriod: 4, rotateToPath: true});
    await ready(s); s.renderer.foreground(s.ctx, s.state, s.view);
    expect(s.ctx.translate).toHaveBeenLastCalledWith(180, 100);
    expect(s.ctx.rotate).toHaveBeenLastCalledWith(Math.PI);
    s.time(1000); s.renderer.foreground(s.ctx, s.state, s.view);
    const [x,y] = s.ctx.translate.mock.calls.at(-1);
    expect(x).toBeCloseTo(120); expect(y).toBeCloseTo(139);
    expect(s.ctx.rotate).toHaveBeenLastCalledWith(Math.PI * 1.5);
    s.renderer.foreground(s.ctx, s.state, {...s.view, reducedMotion: true});
    expect(s.ctx.translate).toHaveBeenLastCalledWith(180, 100);
    s.time(2000); s.renderer.foreground(s.ctx, s.state, {...s.view, reducedMotion: true});
    expect(s.ctx.translate).toHaveBeenLastCalledWith(180, 100);
});

test('repeated curved sprites have different headings rather than rotating as one flock', async () => {
    const s = setup(); Object.assign(s.view, {cameraX: 0, cameraY: 0});
    Object.assign(s.layer, {width: 40, height: 40, factorX: 1, factorY: 1,
        spacingX: 160, spacingY: 400, orbitRadius: 24, orbitPeriod: 7, rotateToPath: true});
    await ready(s); s.ctx.rotate.mockClear(); s.renderer.foreground(s.ctx, s.state, s.view);
    expect(new Set(s.ctx.rotate.mock.calls.map(([angle]) => angle)).size).toBeGreaterThan(1);
});

test.each(['bird', 'dragon'])('%s strokes preserve the spine and glide on a stable camera-independent phase', async kind => {
    const s = setup();
    Object.assign(s.layer, {image: '/img/parallax/' + kind + '-shadow.png', width: 48, height: 48,
        repeatX: false, repeatY: false, factorX: 1, factorY: 1, offsetX: 200, offsetY: 260,
        orbitRadius: 16, orbitPeriod: 7, rotateToPath: true, activeSceneOnly: true});
    s.state.scenes[0].id = s.view.sceneId = 'outdoor';
    await ready(s);
    const frame = (time, view = s.view) => {
        s.ctx.drawImage.mockClear();
        s.renderer.foreground(s.ctx, s.state, {...view, parallaxTime: time});
        return s.ctx.drawImage.mock.calls[0];
    };
    const glide = frame(0, {...s.view, reducedMotion: true});
    expect(glide).toEqual([s.canvases[0], -24, -24, 48, 48]);
    expect(s.canvases).toHaveLength(1);
    let beats = 0;
    for (let ms = 0; ms < 5200; ms += 50) {
        const pose = frame(ms);
        if (pose[0] === glide[0]) continue;
        beats++;
        const ctx = pose[0].getContext('2d');
        const [left, right] = ctx.setTransform.mock.calls.slice(-2);
        expect(left[1]).toBe(-right[1]);
        expect(ctx.drawImage.mock.calls.at(-3)).toEqual([glide[0], 19, 0, 10, 48, 19, 0, 10, 48]);
        expect(frame(ms, {...s.view, cameraX: 102.5})).toEqual(pose);
        expect(ctx.setTransform.mock.calls.at(-1)).toEqual(right);
        expect(frame(ms, {...s.view, reducedMotion: true})).toEqual(glide);
    }
    expect(beats).toBeGreaterThan(0);
    expect(beats).toBeLessThan(52);
    expect(s.canvases).toHaveLength(2);
    expect(frame(300, {...s.view, sceneId: 'cave'})).toBeUndefined();
});

test('individual flight varies speed, turn direction and scale smoothly without changing identities on camera motion', async () => {
    const s = setup(); Object.assign(s.ctx.canvas, {width: 1200, height: 1200});
    Object.assign(s.view, {cameraX: 0, cameraY: 0});
    Object.assign(s.layer, {width: 40, height: 40, factorX: 1, factorY: 1, offsetX: 140, offsetY: 140,
        spacingX: 300, spacingY: 300, orbitRadius: 50, orbitPeriod: 7, orbitVariation: 1,
        scaleVariation: .5, rotateToPath: true});
    await ready(s);
    const frame = (time, view = s.view) => {
        s.time(time); s.ctx.translate.mockClear(); s.ctx.rotate.mockClear(); s.ctx.drawImage.mockClear();
        s.renderer.foreground(s.ctx, s.state, view);
        return s.ctx.translate.mock.calls.map(([x,y], index) => ({x,y,
            angle: s.ctx.rotate.mock.calls[index][0], size: s.ctx.drawImage.mock.calls[index][3]}));
    };
    const first = frame(0), next = frame(16);
    expect(first.length).toBe(next.length);
    const velocities = first.map((entry, index) => Math.hypot(next[index].x - entry.x, next[index].y - entry.y) / .016);
    expect(Math.max(...velocities) / Math.min(...velocities)).toBeGreaterThan(1.5);
    const turns = first.map((entry, index) => Math.atan2(Math.sin(next[index].angle - entry.angle), Math.cos(next[index].angle - entry.angle)));
    expect(turns.some(turn => turn > 0)).toBe(true);
    expect(turns.some(turn => turn < 0)).toBe(true);
    expect(new Set(first.map(entry => entry.size)).size).toBeGreaterThan(2);
    const later = frame(5000);
    expect(later.some((entry, index) => Math.abs(entry.size - first[index].size) > 1)).toBe(true);
    expect(later.every(entry => entry.size >= 20 && entry.size <= 60)).toBe(true);
    first.forEach((entry, index) => {
        const dx = next[index].x - entry.x, dy = next[index].y - entry.y;
        const alignment = (Math.sin(entry.angle) * dx - Math.cos(entry.angle) * dy) / Math.hypot(dx, dy);
        expect(alignment).toBeGreaterThan(.99);
    });
    expect(first.every((entry, index) => Math.abs(next[index].size - entry.size) < .1)).toBe(true);
    const moved = frame(16, {...s.view, cameraX: 2, cameraY: 3});
    first.forEach((entry, index) => {
        expect(moved[index].x).toBeCloseTo(next[index].x - 2);
        expect(moved[index].y).toBeCloseTo(next[index].y - 3);
        expect(moved[index].size).toBe(next[index].size);
        expect(moved[index].angle).toBe(next[index].angle);
    });
    const reduced = {...s.view, reducedMotion: true};
    expect(frame(1000, reduced)).toEqual(frame(10000, reduced));
    const buffers = s.canvases.length;
    for (let time = 0; time < 1000; time += 16) frame(time);
    expect(s.canvases).toHaveLength(buffers); // Height changes reuse the original raster.
});

test('recessed lava emission follows its original drift and only activates at night', async () => {
    const s = setup();
    Object.assign(s.layer, {plane: 'background', factorX: .62, factorY: .62, emissionIntensity: .65});
    const view = {...s.view, viewportWidth: 320, viewportHeight: 240, lightIntensity: .2};
    expect(typeof s.renderer.backgroundEmission(s.state, view)).toBe('function');
    s.renderer.background(s.ctx, s.state, view); await flush();
    const paint = s.renderer.backgroundEmission(s.state, view);
    s.ctx.drawImage.mockClear();
    paint(s.ctx);
    const first = s.ctx.drawImage.mock.calls.at(-1);
    expect(first).toBeDefined();
    s.renderer.backgroundEmission(s.state, {...view, cameraX: view.cameraX + 10})(s.ctx);
    const next = s.ctx.drawImage.mock.calls.at(-1);
    expect(next[1] - first[1]).toBeCloseTo(-6.2);
    expect(s.renderer.backgroundEmission(s.state, {...view, lightIntensity: 1})).toBeNull();
    expect(s.renderer.backgroundEmission(s.state, {...view, cameraX: 9000})).toBeNull();
    delete s.layer.emissionIntensity;
    expect(s.renderer.backgroundEmission(s.state, view)).toBeNull();
});

test('lava light spill is opt-in, tied to the exposed shoreline and bounded by scene', async () => {
    const s = setup();
    Object.assign(s.state.scenes[0], {id: 631, cutoutColors: [[254, 173, 2]]});
    Object.assign(s.layer, {plane: 'background', emissionIntensity: .65,
        illuminationIntensity: .7, illuminationRadius: 40});
    const view = {...s.view, viewportWidth: 320, viewportHeight: 240, sceneId: 631};
    expect(s.renderer.terrainIllumination(s.state, view)).toEqual([
        {x: 0, y: 0, w: 1600, h: 1600, intensity: .7, radius: 40}
    ]);
    expect(s.renderer.terrainIllumination(s.state, {...view, cameraX: 9000})).toEqual([]);
    expect(s.renderer.terrainIllumination(s.state, {...view, sceneId: 628})).toEqual([]);
    s.layer.illuminationIntensity = 0;
    expect(s.renderer.terrainIllumination(s.state, view)).toEqual([]);
    s.layer.illuminationIntensity = .7;
    s.state.scenes[0].cutoutColors = [];
    expect(s.renderer.terrainIllumination(s.state, view)).toEqual([]);
});

describe('Burrwood procedural atmosphere', () => {
    function cave(backend) {
        const tile = {width:512, height:384};
        const paintCave = jest.fn(() => tile);
        const s = setup({paintCave});
        Object.assign(s.view, {mapId:'burrwood', graphics:{backend}, parallaxTime:7500});
        if (backend === 'webgpu') s.ctx.gpu = {};
        Object.assign(s.layer, {image:'/img/parallax/burrwood-spores.png', plane:'foreground',
            width:320, height:192, pixelSnap:true, driftY:-4});
        return {...s, paintCave, tile};
    }

    test.each(['webgl2', 'webgpu'])('%s keeps animated tiles in the authored planes at native size', async backend => {
        const s = cave(backend);
        await ready(s);
        for (const scale of [1, 2, 3]) {
            s.ctx.drawImage.mockClear();
            const view = {...s.view, scale};
            s.renderer.foreground(s.ctx, s.state, view);
            expect(s.paintCave).toHaveBeenLastCalledWith(s.ctx.gpu, expect.objectContaining({width:320,height:192}), 7.5, 1);
            expect(s.ctx.drawImage.mock.calls[0]).toEqual([s.tile,0,0,320,192,-50*scale,-138*scale,320*scale,192*scale]);
        }
        Object.assign(s.layer, {plane:'ground', image:'/img/parallax/mist.png', width:512, height:384});
        s.renderer.ground(s.ctx, s.state, s.view);
        await flush();
        s.renderer.ground(s.ctx, s.state, s.view);
        expect(s.paintCave).toHaveBeenLastCalledWith(s.ctx.gpu, expect.objectContaining({width:512,height:384}), 7.5, 1);
    });

    test.each([{mapId:'main'}, {reducedMotion:true}, {graphics:{backend:'canvas'}},
        {graphics:{backend:'webgl2',lowGraphics:true}}])('keeps the baked fallback for %j', async override => {
        const s = cave('webgl2');
        Object.assign(s.view, override);
        await ready(s);
        s.renderer.foreground(s.ctx, s.state, s.view);
        expect(s.paintCave).not.toHaveBeenCalled();
        expect(s.ctx.drawImage).toHaveBeenCalled();
    });

    test('renders baked spores while the native pipeline starts, then uses its texture', async () => {
        const s = cave('webgpu');
        await ready(s);
        s.paintCave.mockReturnValueOnce(null);
        s.renderer.foreground(s.ctx, s.state, s.view);
        expect(s.ctx.drawImage.mock.calls[0][0]).toBe(s.image);
        s.ctx.drawImage.mockClear();
        s.renderer.foreground(s.ctx, s.state, s.view);
        expect(s.ctx.drawImage.mock.calls[0][0]).toBe(s.tile);
    });
});
