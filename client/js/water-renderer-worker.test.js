const fs = require('fs');
const vm = require('vm');
const WaterSurfaces = require('./watersurfaces');

const ocean = {id:'sea', kind:'ocean', x:0, y:0, width:64, height:64,
    rows:Array.from({length:64}, (_, y) => y < 8 ? [] : [0,64])};

function scene(wet = [ocean], dry = []) {
    let time = 0, cost = 2;
    const self = {WaterSurfaces, performance:{now: () => (time += cost)}};
    class Path2D { rect() {} }
    class Canvas {
        constructor(width, height) { this.width = width; this.height = height; this.paints = 0; }
        getContext() { return this; }
        clearRect() { this.paints++; }
        createImageData(w,h) { return {data:new Uint8ClampedArray(w*h*4)}; }
        putImageData() {}
        createPattern() { return {}; }
        resetTransform() {}
        setTransform() {}
        fillRect() {}
        drawImage() {}
    }
    for (const file of ['./ocean-worker', './water-renderer-worker']) {
        vm.runInNewContext(fs.readFileSync(require.resolve(file),'utf8'), {self, Path2D, OffscreenCanvas:Canvas});
    }
    const painter = new self.WaterPainter({wet, dry, sources:[]});
    const ctx = {canvas:{width:400,height:120}, save() {}, restore() {}, translate() {}, clip() {}, fillRect() {}};
    function draw(ms, options = {}, work = 2) {
        const images = [];
        ctx.drawImage = (...args) => images.push(args);
        cost = work;
        painter.ground(ctx, {cameraX:0, cameraY:128, healthTime:ms, parallaxTime:ms, entityData:[], ...options}, {});
        return images;
    }
    return {painter, ctx, draw};
}

test('overlapping currents cut only the paint mask, including runs starting outside the lower area', () => {
    const base = {...ocean, x:3, y:2, width:6, height:2, rows:[[0,6],[1,5]]};
    const current = {...ocean, id:'brook', flow:'east', y:2, height:2, rows:[[1,4,6,8],[0,2,7,10]]};
    const deck = {kind:'dry', x:4,y:2,width:1,height:1};
    const {painter} = scene([base, current], [deck]);
    const [sea, brook] = painter.surfaces;
    expect(sea.mask.rows).toEqual([[1,3,5,6],[1,4]]);
    expect(sea.area.rows).toEqual([[0,6],[1,5]]);
    expect(sea.holes).toHaveLength(1); // The deck remains a separate exclusion.
    expect(brook.mask).toBe(current);
    expect(sea.wetPixels(54,24,10,8)).toBe(false);
    expect(sea.wetPixels(55,25,10,8)).toBe(true); // Only a corner of the fish crosses the bank.
    expect(sea.wetPixels(96,32,5,2)).toBe(false);
});

test('one light strip follows the camera across seams and updates only on a new tick or cache miss', () => {
    const {draw, ctx} = scene();
    const bands = (ms, options) => draw(ms, options).filter(([image]) => image.width === 192);
    const first = bands(0, {cameraX:190, cameraY:129});
    expect(first.map(([,sx,,w,,x]) => [sx,w,x])).toEqual([[190,2,190],[0,192,192],[0,192,384],[0,14,576]]);
    const image = first[0][0];
    expect(bands(49, {cameraX:195,cameraY:131})[0][0]).toBe(image);
    expect(image.paints).toBe(1);
    bands(50);
    expect(image.paints).toBe(2);
    bands(51, {cameraY:400});
    expect(image.paints).toBe(3);
    ctx.canvas.height = 400;
    expect(bands(52)[0][0].height).toBeGreaterThanOrEqual(400);
    expect(bands(500,{reducedMotion:true})[0][0]).toBe(bands(900,{reducedMotion:true})[0][0]);
    expect(draw(1000,{waterEffects:{fish:false, refraction:false}})).toEqual([]);
});

test('night light tracks each wet fish through wakes and freezes with reduced motion', () => {
    const {draw, ctx, painter} = scene();
    ctx.globalAlpha = .8;
    ctx.globalCompositeOperation = 'source-over';
    const night = {fishGlow: 1, waterEffects: {refraction: false, reflections: false}};
    const still = {...night, reducedMotion: true};
    const pairs = draw(0, still);
    const fish = pairs[0][0], halo = pairs[1][0];
    expect(halo).not.toBe(fish);
    expect(draw(1200, still)).toEqual(pairs);
    expect(draw(1200, {waterEffects: night.waterEffects}).every(([sprite]) => sprite === fish)).toBe(true);
    expect(draw(1200, {fishGlow: 1, waterEffects: {...night.waterEffects, fish: false}})).toEqual([]);

    const calm = draw(2000, night);
    const [, , , , , x, y] = calm[0];
    const swim = waterX => ({waterActor: 1, waterArea: 'sea', waterX, waterY: y});
    draw(1500, {...night, entityData: [swim(x - 16)]});
    draw(1550, {...night, entityData: [swim(x - 8)]});
    const scattered = draw(2000, night);
    expect(scattered).not.toEqual(calm);
    for (let i = 0; i < scattered.length; i += 2) {
        const [sprite,,,,,fx,fy,w,h] = scattered[i], [light, left, top] = scattered[i + 1];
        expect(light).toBe(halo);
        expect(sprite).toBe(fish);
        expect(painter.surfaces[0].wetPixels(fx, fy, w, h)).toBe(true);
        expect(left + Math.floor(light.width / 2)).toBe(fx + w / 2);
        expect(top + Math.floor(light.height / 2)).toBe(fy + h / 2 - 1);
    }
    expect(ctx.globalAlpha).toBe(.8);
    expect(ctx.globalCompositeOperation).toBe('source-over');
});

test('only sustained slow ocean frames thin decoration and recovery keeps a longer margin', () => {
    const {draw, painter} = scene();
    const light = images => images.some(([image]) => image.width === 192);
    for (let t=0; t<=1000; t+=40) expect(light(draw(t))).toBe(true);
    for (let t=1040; t<=2000; t+=40) draw(t);
    const swimmer = {waterActor:4, waterArea:'sea', waterX:50, waterY:180};
    const images = draw(2040, {entityData:[swimmer], stones:[['skip',[{start:1900,end:2040,endX:32,endY:182}]]]});
    expect(light(images)).toBe(false);
    expect(images.some(([canvas]) => canvas === painter.ring)).toBe(true);
    draw(2080, {entityData:[{...swimmer, waterX:58}]});
    expect(painter.marks.map(m => m.type)).toEqual(['splash','wake']);
    for (let t=2096; t<=10064; t+=16) expect(light(draw(t))).toBe(false);
    expect(light(draw(10080))).toBe(true);
});

test('a pause, dry view, cheap water and explicit preview controls do not trigger the fallback', () => {
    const {draw} = scene();
    const full = images => expect(images.some(([image]) => image.width === 192)).toBe(true);
    for (let t=0; t<=1000; t+=40) full(draw(t));
    for (let t=2000; t<=3000; t+=40) full(draw(t));
    expect(draw(3040, {cameraY:0})).toEqual([]);
    for (let t=3080; t<=4120; t+=40) full(draw(t));
    for (let t=4160; t<=6800; t+=40) full(draw(t,{},.1));
    for (let t=6840; t<=9200; t+=40) full(draw(t,{waterEffects:{fish:false}}));
});
