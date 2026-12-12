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
