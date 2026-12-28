const sunlit = require('./burrwood-sunlit-worker');
const createRegistry = require('./render-extensions-worker');

const originalCanvas = global.OffscreenCanvas;
beforeAll(() => {
    global.OffscreenCanvas = class {
        getContext() {
            return {
                createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
                putImageData() {}
            };
        }
    };
});
afterAll(() => {
    if (originalCanvas) global.OffscreenCanvas = originalCanvas;
    else delete global.OffscreenCanvas;
});

const registry = createRegistry();
registry.register('burrwood-sunlit', sunlit());
function frame(layer, overrides, translation = {e: 0, f: 0}) {
    const scale = layer === 'ground' ? 1 : 3;
    const ctx = {
        canvas: {width: 320 * scale, height: 224 * scale},
        drawImage: jest.fn(), fillRect: jest.fn(), rect: jest.fn(), translate: jest.fn(), clip() {},
        beginPath() {}, scale() {}, transform: jest.fn(), getTransform: () => translation, save() {}, restore() {},
        createLinearGradient: () => ({addColorStop() {}})
    };
    ctx.strips = [];
    ctx.fillRect.mockImplementation((_, row, w, h) => {
        if (h === 1) return; // Pollen
        const [x, y] = ctx.translate.mock.calls.at(-1);
        const shear = ctx.transform.mock.calls.at(-1)[2];
        ctx.strips.push({left: x + shear * (row + h), right: x + w + shear * row, top: y + row, bottom: y + row + h});
    });
    registry.draw(layer, ctx, {'burrwood-sunlit': {mapId: 'burrwood', sceneIds: [4]}}, {
        scale, cameraX: 120.3, cameraY: 72, parallaxTime: 0,
        mapId: 'burrwood', sceneId: '4', daylight: 1, sunlight: 1, clearSky: 1, ...overrides
    });
    return ctx;
}

test('zooming in draws only the original sunlight strips crossing the rounded viewport', () => {
    const wide = frame('foreground').strips;
    const crop = frame('foreground', {scale: 6, cameraX: 232.51, cameraY: 164.49});
    const visible = wide.filter(s => s.right > 233 && s.left < 393 && s.bottom > 164 && s.top < 276);
    expect(visible.some(s => s.top < 164)).toBe(true);
    expect(visible.some(s => s.left < 233)).toBe(true);
    expect(crop.strips).toEqual(visible);
    const shake = frame('foreground', {scale: 6, cameraX: 235, cameraY: 163}, {e: 12, f: -6});
    expect(shake.strips).toEqual(visible);
});

test.each(['ground', 'foreground'])('%s follows outdoor sunlight at native and display resolution', layer => {
    const ctx = frame(layer, {scene: {x: 8, y: 5, width: 20, height: 14}});
    expect(ctx.rect).toHaveBeenCalledWith(8, 8, 320, 224);
    expect(ctx.translate).toHaveBeenCalledWith(-120, -72);
    expect(frame(layer, {daylight: .5}).globalAlpha).toBeCloseTo(ctx.globalAlpha / 2);
    for (const off of [{daylight: .45}, {sunlight: 0}, {clearSky: 0}, {sceneId: 975}, {mapId: 'main'}, {ambienceEnabled: false}]) {
        const dark = frame(layer, off);
        expect(dark.drawImage).not.toHaveBeenCalled();
        expect(dark.fillRect).not.toHaveBeenCalled();
    }
});

test('the canopy is reused and reduced motion freezes both sunlight and pollen', () => {
    const still = time => ({reducedMotion: true, parallaxTime: time});
    const ground = frame('ground', still(0)).drawImage.mock.calls[0];
    expect(ground[0]).toBe(frame('ground', still(2200)).drawImage.mock.calls[0][0]);
    expect(frame('ground', still(2200)).drawImage.mock.calls[0]).toEqual(ground);
    const rays = frame('foreground', still(0)).fillRect.mock.calls;
    expect(rays.length).toBeGreaterThan(0);
    expect(frame('foreground', still(2200)).fillRect.mock.calls).toEqual(rays);
    expect(frame('foreground', {parallaxTime: 2200}).fillRect.mock.calls).not.toEqual(rays);
});
