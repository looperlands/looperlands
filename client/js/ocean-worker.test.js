const fs = require('fs');
const vm = require('vm');
const WaterSurfaces = require('./watersurfaces');
const self = {WaterSurfaces};
vm.runInNewContext(fs.readFileSync(require.resolve('./ocean-worker'), 'utf8'), {self});
const ocean = new self.Ocean();
const sand = {x: 49, y: 298, gid: 1781, sand: true};
const cliff = {x: 51, y: 298, gid: 1060, sand: false};

// Record the actual bottom of the opaque tile and where the foam touches it.
function shoreline(parallaxTime, {scale = 1, reducedMotion = false, cameraX = 720} = {}) {
    const sheet = {width: 320 * scale};
    const screen = {x: cameraX, y: 4700, w: 200, h: 140};
    const land = new Map(), foam = new Set();
    const ctx = {
        drawImage(image, sx, sy, sw, sh, x, y, w, h) {
            expect([sw, sh]).toEqual([w * scale, h * scale]);
            for (let dx = 0; dx < w; dx++) land.set(x + dx, y + h);
        },
        fillRect(x, y, w) {
            for (let dx = 0; dx < w; dx++) if (land.get(x + dx) === y) foam.add(x + dx);
        }
    };
    ocean.drawEdges(ctx, [sand, {...sand, x: 50}, cliff], screen, sheet, 20, {parallaxTime, reducedMotion});
    expect(foam.size).toBe(32);
    for (let x = 51 * 16; x < 52 * 16; x++) expect(land.get(x)).toBe(299 * 16);
    return [...foam].map(x => land.get(x));
}

test('the exposed sand advances and retreats continuously across adjacent tiles while the cliff stays fixed', () => {
    const points = [0, 1000, 2000, 3000, 4000, 5000].map(t => shoreline(t));
    for (const heights of points) {
        for (let i = 1; i < heights.length; i++) expect(Math.abs(heights[i] - heights[i - 1])).toBeLessThanOrEqual(1);
    }
    const tide = points.map(row => row[0]);
    expect(Math.max(...tide) - Math.min(...tide)).toBeGreaterThanOrEqual(4);
});

test('the tide is anchored to the map at different resolutions and freezes with reduced motion', () => {
    expect(shoreline(1720, {scale: 3, cameraX: 754})).toEqual(shoreline(1720));
    expect(shoreline(5000, {reducedMotion: true})).toEqual(shoreline(0));
});

test('moving water samples complete light strips across horizontal and vertical seams', () => {
    class Canvas {
        constructor(width, height) {
            this.width = width;
            this.height = height;
            this.pixels = new Uint32Array(width * height);
        }
        getContext() { return this; }
        createImageData(w, h) { return {width:w, height:h, data:new Uint8ClampedArray(w * h * 4)}; }
        putImageData(image, x, y) {
            const pixels = new Uint32Array(image.data.buffer);
            for (let row = 0; row < image.height && y + row < this.height; row++) {
                this.pixels.set(pixels.subarray(row * image.width, (row + 1) * image.width), (y + row) * this.width + x);
            }
        }
        clearRect() { this.pixels.fill(0); }
        drawImage(source, sx, sy, w, h, dx, dy) {
            for (let row = 0; row < h; row++) {
                const start = (sy + row) * source.width + sx;
                this.pixels.set(source.pixels.subarray(start, start + w), (dy + row) * this.width + dx);
            }
        }
    }
    const root = {WaterSurfaces};
    vm.runInNewContext(fs.readFileSync(require.resolve('./ocean-worker'), 'utf8'), {self:root, OffscreenCanvas:Canvas});
    const sea = new root.Ocean();
    const {canvas} = sea.lightBand('east', 120, 0, 320);
    // Every source pixel has nonzero RGB even in the transparent gaps.
    expect(canvas.pixels.includes(0)).toBe(false);
    const {pixels, width} = sea.net;
    expect(pixels.slice(0, 192)).toEqual(pixels.slice(192, 384));
    expect(pixels.slice(0, width)).toEqual(pixels.slice(96 * width));
});

test('moving along a beach reuses the depth colours until the camera or coast changes', () => {
    class Canvas {
        constructor(width, height) { this.width = width; this.height = height; }
        getContext() { return {translate() {}, fillRect() {}}; }
    }
    const root = {WaterSurfaces};
    vm.runInNewContext(fs.readFileSync(require.resolve('./ocean-worker'), 'utf8'), {self: root, OffscreenCanvas: Canvas});
    const sea = new root.Ocean();
    const coast = {box: {x: 0, y: 0, w: 8000, h: 8000}, banks: []};
    const view = {waterEffects: {fish: false, refraction: false}, parallaxTime: 0};
    function frame(surface, x, width = 400) {
        const ctx = {drawImage: jest.fn()};
        sea.draw(ctx, surface, {x, y: 200, w: width, h: 240}, view, [], true);
        const [canvas, left, top] = ctx.drawImage.mock.calls[0];
        expect(left).toBeLessThanOrEqual(x);
        expect(top).toBeLessThanOrEqual(200);
        expect(left + canvas.width).toBeGreaterThanOrEqual(x + width);
        expect(top + canvas.height).toBeGreaterThanOrEqual(440);
        expect(canvas.width).toBeLessThan(8000);
        return canvas;
    }
    const first = frame(coast, 200);
    expect(frame(coast, 216)).toBe(first);
    const moved = frame(coast, 2000);
    expect(moved).not.toBe(first);
    const resized = frame(coast, 2000, 1000);
    expect(resized).not.toBe(moved);
    expect(frame({...coast}, 2000, 1000)).not.toBe(resized);
});
