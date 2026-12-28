const fs = require('fs');
const vm = require('vm');
const WaterSurfaces = require('./watersurfaces');

function brook() {
    class Canvas {
        constructor(width, height) { this.width = width; this.height = height; }
        getContext() { return this; }
        createImageData(w, h) { return {data: new Uint8ClampedArray(w * h * 4)}; }
        putImageData(image) { this.image = image; }
        createPattern() { return {}; }
        resetTransform() {}
        setTransform() {}
        clearRect() {}
        fillRect() {}
    }
    const self = {WaterSurfaces};
    function load(file) {
        vm.runInNewContext(fs.readFileSync(require.resolve('./' + file), 'utf8'),
            {self, OffscreenCanvas: Canvas, importScripts: load});
    }
    load('ocean-worker.js');
    const ocean = new self.Ocean();
    const area = {x: 0, y: 0, width: 32, height: 20, rows: Array.from({length: 20}, () => [2, 24])};
    const surface = {area, box: {x: 0, y: 0, w: 512, h: 320}};
    const screen = {x: 34, y: 32, w: 240, h: 128};
    function draw(props = {}, low = false) {
        const view = {waterEffects: {fish: false}, daylight: 1, sunlight: 1, parallaxTime: 50, ...props};
        const bed = [], crests = [], base = [];
        let overlay = false, clip;
        const ctx = {
            save() { overlay = true; }, restore() { overlay = false; },
            beginPath() {}, rect(...args) { clip = args; }, clip() {},
            drawImage(...args) {
                if (overlay) bed.push([...args, this.globalAlpha]);
                else base.push(args);
            },
            fillRect(...args) { crests.push([...args, this.globalAlpha]); }
        };
        ocean.draw(ctx, surface, screen, view, [], false, low);
        return {bed, crests, base, clip};
    }
    return {draw, self, screen};
}

test('only an enabled playtest loads the water layer and its split leaves ordinary caustics intact', () => {
    const {draw, self, screen} = brook();
    const original = draw();
    expect(self.drawBurrwoodWater).toBeUndefined();
    expect(draw({sunlit: {water: 0}})).toEqual(original);
    expect(self.drawBurrwoodWater).toBeUndefined();
    const split = draw({sunlit: {water: 1, split: .25}});
    expect(split.clip).toEqual([94, 32, 180, 128]);
    expect(split.base).toEqual(original.base);
    const [image, x, y, w, h] = split.bed[0];
    const opacity = px => image.image.data[(Math.floor((50 - y) * image.height / h) * image.width +
        Math.floor((px - x) * image.width / w)) * 4 + 3];
    expect(opacity(16)).toBe(0);
    expect(opacity(40)).toBeGreaterThan(0);
    expect(opacity(33)).toBeLessThan(opacity(40));
    expect(opacity(40)).toBeLessThan(opacity(55));
    screen.x += 32;
    expect(draw({sunlit: {water: 1}}).bed[0][0]).toBe(image);
});

test('water tint fades the extra colour, caustics and glints together without changing the base water', () => {
    const {draw} = brook();
    const full = draw({sunlit: {water: 1}});
    const soft = draw({sunlit: {water: .2}});
    expect(soft.base).toEqual(draw().base);
    expect(full.bed.length).toBeGreaterThan(1);
    expect(full.crests.length).toBeGreaterThan(0);
    for (const layer of ['bed', 'crests']) {
        expect(soft[layer]).toHaveLength(full[layer].length);
        soft[layer].forEach((stroke, i) => expect(stroke.at(-1)).toBeCloseTo(full[layer][i].at(-1) * .2));
    }
});

test('the water layer freezes with reduced motion and omits direct highlights in rain or low quality', () => {
    const {draw} = brook();
    const view = {sunlit: {water: 1}, reducedMotion: true};
    const noon = draw(view);
    expect(noon.crests.length).toBeGreaterThan(0);
    expect(draw({...view, parallaxTime: 3100}).crests).toEqual(noon.crests);
    expect(draw({...view, reducedMotion: false, parallaxTime: 3100}).crests).not.toEqual(noon.crests);
    expect(draw({...view, rain: 1}).crests).toEqual([]);
    expect(draw(view, true).crests).toEqual([]);
    expect(draw({...view, daylight: 0, sunlight: 0}).bed).toEqual([]);
});
