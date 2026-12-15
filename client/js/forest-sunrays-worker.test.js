const {canMask, heightMask, beam, ribbonPixels, Pass} = require('./forest-sunrays-worker');
const Weather = require('./weather-worker');

function frame(blocker = 0) {
    const width = 560, height = 560;
    const ground = new Uint8Array(width * height), face = new Uint8Array(width * height);
    for (let y = 110; y < 150; y++) for (let x = 225; x < 270; x++) ground[y * width + x] = blocker;
    return {sceneShadows: true, terrain: {x: -200, y: -100, width, height, face, ground, sceneId: 628}};
}

function mockCanvas(width, height) {
    const upload = jest.fn();
    const context = {createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}), putImageData: upload};
    return {width, height, getContext: () => context, upload};
}

test('any matching outdoor height frame can shade Sunrays, irrespective of the map', () => {
    const scene = {id: 628, weatherExposure: 'outdoor'}, pointFrame = frame();
    expect(canMask(scene, pointFrame)).toBe(true);
    expect(canMask({id: 2020, dn_cycle: true}, {...pointFrame, terrain: {...pointFrame.terrain, sceneId: 2020}})).toBe(true);
    expect(canMask({id: 1, weatherExposure: 'outdoor'}, {...pointFrame, terrain: {...pointFrame.terrain, sceneId: 1}})).toBe(true);
    expect(canMask({...scene, weatherExposure: 'indoor'}, pointFrame)).toBe(false);
    expect(canMask(scene, {...pointFrame, sceneShadows: false})).toBe(false);
    expect(canMask(scene, {...pointFrame, terrain: {...pointFrame.terrain, sceneId: 629}})).toBe(false);
    expect(canMask(scene, null)).toBe(false);
});

test('maps without height shadows still draw the warm ribbons without allocating a mask', () => {
    const pass = new Pass(mockCanvas, () => 0);
    pass.drawRibbons = jest.fn();
    const ctx = {}, view = {mapId: 'm88n'};
    pass.draw(ctx, view, null, 2, .5, Math.random);
    expect(pass.drawRibbons).toHaveBeenCalledWith(ctx, view, 2, .5, Math.random);
    expect(pass.mask).toBeNull();
});

test('trace dims sheltered air without dimming a sky with no height blockers', () => {
    const blank = heightMask(frame(), 0, 0, 64, 64);
    const short = heightMask(frame(11), 0, 0, 64, 64);
    const high = heightMask(frame(70), 0, 0, 64, 64);
    expect(blank.some(Boolean)).toBe(false);
    expect(short).toEqual(blank);
    expect(high.some(x => x >= 100)).toBe(true);
    expect(high.filter((value, i) => i % 4 === 3 && value === 0).length).toBeGreaterThan(100);
    expect(Math.max(...high)).toBeLessThan(255);
});

test('ordinary panning reuses the height mask until the viewport leaves its world-space border', () => {
    const pass = new Pass(mockCanvas, () => 0), pointFrame = frame(70);
    const first = pass.maskFor(pointFrame, {cameraX: 24, cameraY: 24}, 180, 130);
    expect(pass.maskFor(pointFrame, {cameraX: 80, cameraY: 78}, 180, 130)).toBe(first);
    expect(pass.mask.upload).toHaveBeenCalledTimes(1);
    expect(pass.maskFor(pointFrame, {cameraX: 224, cameraY: 78}, 180, 130)).not.toBe(first);
    expect(pass.mask.upload).toHaveBeenCalledTimes(2);
    const current = pass.region;
    expect(pass.maskFor(pointFrame, {cameraX: 224, cameraY: 78, mapId: 'm88n'}, 180, 130)).not.toBe(current);
    pass.clear();
    expect(pass.mask).toBeNull();
});

test('budgeted work keeps drawing the last region until the new mask is complete', () => {
    let ticks = 0;
    const pass = new Pass(mockCanvas, () => ticks++);
    const pointFrame = frame(70);
    const fixed = {cameraX: 24, cameraY: 24};
    const pan = {cameraX: 190, cameraY: 24};
    expect(pass.maskFor(pointFrame, fixed, 180, 130)).toBeNull();
    expect(pass.pending).not.toBeNull();
    for (let i = 0; i < 160 && !pass.region; i++) pass.maskFor(pointFrame, fixed, 180, 130);
    const original = pass.region;
    expect(original).toBeTruthy();
    expect(pass.maskFor(pointFrame, pan, 180, 130)).toBe(original);
    expect(pass.mask.upload).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 160 && pass.region === original; i++) pass.maskFor(pointFrame, pan, 180, 130);
    expect(pass.region).not.toBe(original);
    expect(pass.mask.upload).toHaveBeenCalledTimes(2);
});

test('warm ribbon has translucent shoulders and interpolates its origin instead of snapping', () => {
    const rgba = ribbonPixels(64, 128);
    expect(rgba[3]).toBe(0);
    const center = 30 * 4;
    expect([...rgba.slice(center, center + 3)]).toEqual([255, 212, 112]);
    expect(rgba[center + 3]).toBeGreaterThan(70);
    expect(rgba[rgba.length - 4 * (64 - 30) + 3]).toBe(0);
    const hash = () => .3;
    const first = beam(0, 0, 220, 0, hash), next = beam(0, 0, 220, 1 / 60, hash);
    expect(Math.abs(next.x - first.x)).toBeGreaterThan(0);
    expect(Math.abs(next.x - first.x)).toBeLessThan(.05);
});

test('custom draw honors reduced motion and is never called for other weather', () => {
    const drawForestSunrays = jest.fn();
    const ctx = {canvas: {width: 800, height: 600}, save: jest.fn(), restore: jest.fn(), globalAlpha: 1};
    const view = {cameraX: 0, cameraY: 0, scale: 2, reducedMotion: true, drawForestSunrays};
    Weather.draw(ctx, {sunrays: .7}, view, 12000);
    expect(drawForestSunrays).toHaveBeenCalledWith(ctx, view, 0, .7, expect.any(Function));
    drawForestSunrays.mockClear();
    Weather.draw(ctx, {sunrays: 0}, view, 12000);
    expect(drawForestSunrays).not.toHaveBeenCalled();
});
