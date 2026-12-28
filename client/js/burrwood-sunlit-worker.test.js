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
function frame(layer, overrides) {
    const scale = layer === 'ground' ? 1 : 3;
    const ctx = {
        canvas: {width: 320 * scale, height: 224 * scale},
        drawImage: jest.fn(), fillRect: jest.fn(), rect: jest.fn(), translate: jest.fn(), clip() {},
        beginPath() {}, scale() {}, transform() {}, save() {}, restore() {},
        createLinearGradient: () => ({addColorStop() {}})
    };
    registry.draw(layer, ctx, {'burrwood-sunlit': {}}, {
        scale, cameraX: 120.3, cameraY: 72, parallaxTime: 0,
        sunlight: 1, clearSky: 1, sunlit: {light: true, split: .375}, ...overrides
    });
    return ctx;
}

test.each(['ground', 'foreground'])('%s keeps the divider aligned at native and display resolution', layer => {
    const ctx = frame(layer);
    expect(ctx.rect).toHaveBeenCalledWith(120, 0, 200, 224);
    expect(ctx.translate).toHaveBeenCalledWith(-120, -72);
    for (const off of [{sunlight: 0}, {clearSky: 0}, {sunlit: {light: false}}, {sunlit: undefined}]) {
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
