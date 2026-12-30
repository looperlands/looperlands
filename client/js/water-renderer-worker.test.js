const fs = require('fs');
const vm = require('vm');
const WaterSurfaces = require('./watersurfaces');

const ocean = {id:'sea', kind:'ocean', x:0, y:0, width:64, height:64,
    rows:Array.from({length:64}, (_, y) => y < 8 ? [] : [0,64])};

function scene(wet = [ocean], dry = [], sources = []) {
    let time = 0, cost = 2;
    const self = {WaterSurfaces, performance:{now: () => (time += cost)}};
    class Path2D { rect() {} }
    class Canvas {
        constructor(width, height) { this.width = width; this.height = height; this.paints = 0; }
        getContext() { return this; }
        save() {}
        restore() {}
        translate() {}
        scale() {}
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
    const painter = new self.WaterPainter({wet, dry, sources});
    const ctx = {canvas:{width:400,height:120}, save() {}, restore() {}, translate() {}, clip() {}, fillRect() {}};
    const sheet = {width:64};
    function draw(ms, options = {}, work = 2, atlas = sheet) {
        const images = [];
        ctx.drawImage = (...args) => images.push(args);
        cost = work;
        painter.ground(ctx, {cameraX:0, cameraY:128, healthTime:ms, parallaxTime:ms, entityData:[], ...options}, atlas);
        return images;
    }
    return {painter, ctx, draw};
}

const pond = {kind:'pond', x:0, y:8, width:64, height:20};

test.each([
    [100.49, 129.51, -100, -130],
    [100.5, 129.5, -100, -129],
    [100.51, 129.49, -101, -129],
    [-1.5, 129.5, 2, -129]
])('water follows the bank and the reflection follows the swimmer at camera (%f, %f)', (cameraX, cameraY, dx, dy) => {
    const {draw, ctx, painter} = scene([{...pond, id:'pool'}]);
    ctx.scale = jest.fn();
    ctx.translate = jest.fn();
    const actor = {waterX:cameraX + 80, waterY:cameraY + 36, waterArea:'pool', immersion:.4,
        translateX:(cameraX + 72) * 3, translateY:(cameraY + 21) * 3, waterMirror:true, drawData:[]};
    const view = {cameraX, cameraY, scale:3, entityData:[actor]};
    const mirror = draw(500, view).find(([image]) => image === painter.actorMirror);
    ctx.fillRect = jest.fn();
    painter.contact(ctx, actor, view);
    // Both water clips follow the terrain. The first reflection band and
    // contact line stay attached to the actor's screen anchor at (80, 36).
    expect(ctx.translate.mock.calls).toEqual([[dx, dy], [dx, dy]]);
    expect([mirror[5] + 32 + dx, mirror[6] + dy]).toEqual([80, 36]);
    const [left, top, width] = ctx.fillRect.mock.calls[0];
    expect([left + width / 2 + dx, top + dy]).toEqual([80, 36]);
});

test('sky glints follow world pixels, freeze with reduced motion and respect sky and effect settings', () => {
    const {draw} = scene([pond]);
    const noon = {sunlight:1, daylight:1, reducedMotion:true};
    const sun = draw(0, noon);
    expect(sun.length).toBeGreaterThan(0);
    expect(draw(700, noon)).toEqual(sun);
    const inside = images => images.filter(([,x,,width]) => x >= 50 && x + width <= 400);
    expect(inside(draw(700, {...noon, cameraX:50}))).toEqual(inside(sun));
    expect(draw(700, {...noon, sunlight:0})).toEqual([]);
    expect(draw(700, {...noon, ambienceEnabled:false})).toEqual([]);
    expect(draw(700, {...noon, waterEffects:{reflections:false}})).toEqual([]);
    const night = {sunlight:0, daylight:0, clearSky:1, reducedMotion:true};
    expect(draw(700, night)).toHaveLength(sun.length);
    expect(draw(700, {...night, clearSky:0})).toEqual([]);
    expect(draw(700, {...noon, reducedMotion:false})).not.toEqual(sun);
});

test('actors and scenery share the surface displacement, stay anchored and lose clarity in rain', () => {
    const source = {area:{x:1,y:6,width:4,height:2},cells:[{x:0,y:0,layers:[1]}]};
    const {ctx, painter} = scene([pond], [], [source]);
    const actor = {waterX:48, waterY:128, translateX:40, translateY:113, waterMirror:true, drawData:[]};
    function projection(rain) {
        const bands = [];
        ctx.drawImage = (image, sx, sy, sw, sh, x, y) => bands.push({image,x,y,alpha:ctx.globalAlpha});
        painter.ground(ctx, {cameraX:0, cameraY:128, scale:1, entityData:[actor], rain, healthTime:500}, {});
        const scenery = bands.filter(b => b.image === painter.sources[0].image);
        const body = bands.filter(b => b.image === painter.actorMirror);
        expect(body[0]).toMatchObject({x:16, y:128});
        expect(scenery[0]).toMatchObject({x:16, y:128});
        const shared = scenery.filter(b => body.some(row => row.y === b.y));
        expect(shared.some(b => b.x !== 16)).toBe(true);
        for (const band of shared) expect(body.find(b => b.y === band.y).x).toBe(band.x);
        return {actor:body[0].alpha, scenery:scenery[0].alpha};
    }
    const calm = projection(0), rain = projection(1);
    expect(rain.actor).toBeLessThan(calm.actor);
    expect(rain.scenery).toBeLessThan(calm.scenery);
});

test('external ocean keeps reflections and pond details, then restores the standard ocean on toggle', () => {
    const pool = {...pond, id:'pool', x:14, width:5};
    const {draw, ctx, painter} = scene([ocean, pool]);
    draw(0); // Start with the standard ocean already cached.
    const sea = jest.spyOn(painter.ocean, 'draw');
    const details = jest.spyOn(painter, 'surfaceDetails');
    const actor = {waterX:48, waterY:128, translateX:40, translateY:113, waterMirror:true, drawData:[]};
    const view = {cameraX:0, cameraY:128, scale:1, healthTime:500, parallaxTime:500, entityData:[actor]};
    ctx.drawImage = jest.fn();
    painter.ground(ctx, view, {}, undefined, true);
    expect(sea).not.toHaveBeenCalled();
    expect(details.mock.calls.map(([,area]) => area.id)).toEqual(['pool']);
    expect(ctx.drawImage.mock.calls.some(([image]) => image === painter.actorMirror)).toBe(true);

    details.mockClear();
    draw(550);
    expect(sea).toHaveBeenCalledTimes(1);
    expect(details.mock.calls.map(([,area]) => area.id)).toEqual(['sea', 'pool']);
});

test('only the current draws a covered reflection and a ripple can cross a dry bank', () => {
    const source = {area:{x:1,y:6,width:1,height:2}, cells:[{x:0,y:0,layers:[1]}]};
    const current = {...ocean, id:'brook', flow:'east', y:8, height:1, rows:[[0,3]]};
    const bank = {...ocean, y:8, height:1, rows:[[2,3]]};
    function bands(wet) {
        const {draw, painter} = scene(wet, [], [source]);
        return draw(500).filter(([image]) => image === painter.sources[0].image);
    }
    const shared = bands([ocean, current]);
    expect(shared.length).toBeGreaterThan(0);
    expect(shared).toEqual(bands([current]));
    // The source ends at x=32, exactly where the water begins.
    const edge = bands([bank]);
    expect(edge.length).toBeGreaterThan(0);
    expect(edge.every(([, , , , , x]) => x + 16 > 32)).toBe(true);
});

const mill = {area:{x:1, y:4, width:4, height:4}, cells:[{x:0, y:0, layers:[1]}]};

test('a reflected building stays anchored while scrolling and refreshes with the wave, rain and tilesheet', () => {
    const {draw, ctx, painter} = scene([pond], [], [mill]);
    const [[layer, x, y]] = draw(500);
    const image = painter.sources[0].image;
    expect(layer.paints).toBe(1);
    expect(draw(520, {cameraX:22, cameraY:133})).toEqual([[layer,x,y]]);
    expect(layer.paints).toBe(1);
    const shifted = draw(530, {cameraX:40});
    expect(shifted).toEqual([[layer,x+40,y]]);
    expect(layer.paints).toBe(2);
    draw(535, {cameraX:40, rain:.4});
    expect(layer.paints).toBe(3);
    draw(625, {cameraX:40, rain:.4});
    expect(layer.paints).toBe(4);
    ctx.canvas.width += 10;
    draw(635, {cameraX:40, rain:.4});
    expect(layer.paints).toBe(5);
    expect(painter.sources[0].image).toBe(image);
    draw(645, {cameraX:40, rain:.4}, 2, {width:128});
    expect(layer.paints).toBe(6);
    expect(painter.sources[0].image).not.toBe(image);
    expect(draw(650, {waterEffects:{reflections:false}})).toEqual([]);
    expect(layer.width).toBe(0);
});

test('padding never admits an offscreen reflection early or retains it as the bank leaves', () => {
    const edge = {...mill, area:{...mill.area, x:25}};
    const {draw, painter} = scene([pond], [], [mill, edge]);
    const [[layer]] = draw(500);
    expect(painter.sources[1].image).toBeNull();
    layer.drawImage = jest.fn();
    draw(510, {cameraX:1});
    const entering = painter.sources[1].image;
    expect(entering).toBeTruthy();
    expect(layer.drawImage.mock.calls.some(([image]) => image === entering)).toBe(true);
    layer.drawImage.mockClear();
    draw(520);
    expect(layer.drawImage.mock.calls.length).toBeGreaterThan(0);
    expect(layer.drawImage.mock.calls.some(([image]) => image === entering)).toBe(false);
});

test('a wake changes the reflected rows immediately within the same ripple tick', () => {
    const {draw, painter} = scene([pond], [], [mill]);
    const [[layer]] = draw(375);
    layer.drawImage = jest.fn();
    draw(500);
    const calm = layer.drawImage.mock.calls;
    painter.mark('idle', 40, 140, 510);
    expect(draw(510)[0][0]).toBe(layer);
    expect(layer.paints).toBe(2);
    painter.mark('wake', 40, 140, 520);
    const moving = draw(520).filter(([image]) => image === painter.sources[0].image);
    const at = (bands, y) => bands.find(band => band[6] === y)[5];
    expect(at(moving, 140)).not.toBe(at(calm, 140));
    expect(at(moving, 148)).toBe(at(calm, 148));
});

test('a current covering every reflected band leaves no duplicate cached image beneath it', () => {
    const brook = {...ocean, id:'brook', flow:'east', y:8, height:2, rows:[[0,6],[0,6]]};
    const {draw} = scene([ocean, brook], [], [mill]);
    const still = {waterEffects:{fish:false, refraction:false}};
    const first = draw(500, still);
    expect(first).toHaveLength(1);
    expect(draw(520, still)).toEqual(first);
});

test('a fourth reflective surface draws directly and moving to dry land releases the cached layers', () => {
    const pools = Array.from({length:4}, (_, i) => ({...pond, id:String(i), x:i+1, width:1}));
    const {draw, painter} = scene(pools, [], [mill]);
    const calls = draw(500);
    const layers = calls.filter(args => args.length === 3).map(([image]) => image);
    expect(new Set(layers).size).toBe(3);
    expect(calls.some(([image]) => image === painter.sources[0].image)).toBe(true);
    expect(draw(510, {cameraY:900})).toEqual([]);
    expect(layers.every(layer => layer.width === 0)).toBe(true);
});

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
