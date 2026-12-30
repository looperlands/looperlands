const fs = require('fs'), vm = require('vm');
const map = require('../maps/world_client_burrwood.json');
const {placements} = require('../../tools/tiles/burrwood.json');
const self = {};
const worker = vm.createContext({self, GPUTextureUsage: {TEXTURE_BINDING: 1, COPY_DST: 2}});
for (const name of ['gpu-actors-batch', 'burrwood-woodland-worker']) {
    vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), worker);
}

function fixture(x = 87, y = 99) {
    const gpu = {
        device: {
            createTexture: ({size}) => ({width:size[0], height:size[1], destroy:jest.fn()}),
            queue: {writeTexture:jest.fn()}
        },
        width:320, height:224, draw:jest.fn()
    };
    const woodland = new self.BurrwoodWoodland(gpu);
    const view = {cameraX:(x-10)*16, cameraY:(y-7)*16, daylight:1, parallaxTime:1100};
    const frame = {mapId:'burrwood', view, scene:{weatherExposure:'outdoor'}};
    function draw(options) {
        gpu.draw.mockClear();
        woodland.draw(frame, options);
        return gpu.draw.mock.calls.map(([layer,texture,sx,sy,w,h,x,y,dw,dh,{alpha}]) => {
            const left = Math.min(x, x+dw);
            return {layer,texture,sx,sy,w,h,left,y,alpha};
        });
    }
    return {woodland,draw,gpu,view,frame};
}

const tileAt = (x,y) => [map.data[Math.floor(y)*map.width + Math.floor(x)]].flat();
const water = gid => gid >= 36 && gid <= 42;
const grass = gid => gid >= 1 && gid <= 21 || gid >= 113 && gid <= 119;

test('all decorated trunks have painted roots, the span crosses real water and the clearings spare interaction tiles', () => {
    const {draw,gpu,view} = fixture(10,7);
    gpu.width = map.width * 16;
    gpu.height = map.height * 16;
    view.rain = 1;
    const painted = draw();
    const rootTiles = new Set([121,449,454,459,464,469,474,479,484,489,494,499].map(gid => gid + 5*64 + 2));
    const woodedScenes = new Set();
    let crossings = 0, banks = 0;
    for (const {layer,texture,left,y,sx,sy,w,h,alpha} of painted) {
        expect(layer).toBe('actors');
        expect([left,y,w,h].every(Number.isInteger)).toBe(true);
        expect(alpha > 0 && alpha <= 1).toBe(true);
        expect(sx+w).toBeLessThanOrEqual(texture.width);
        expect(sy+h).toBeLessThanOrEqual(texture.height);
        const x = (left + w/2)/16;
        const row = (y + h/2)/16;
        if (h === 56) {
            const scene = map.scenes.find(s => x >= s.x && x < s.x + s.w && row >= s.y && row < s.y + s.h);
            expect(scene?.weatherExposure).toBe('outdoor');
            woodedScenes.add(scene.id);
            expect(tileAt(x, (y+47)/16).some(gid => rootTiles.has(gid))).toBe(true);
        } else if (w > 80) {
            crossings++;
            const line = Array.from({length:6}, (_, i) => tileAt(left/16 + i, row));
            expect(line.map(cell => cell.some(water))).toEqual([false,true,true,true,true,false]);
            expect(line[0].some(grass) && line[5].some(grass)).toBe(true);
        } else {
            expect(tileAt(x,row).some(grass)).toBe(true);
            if (h === 28) {
                banks++;
                const neighbours = [[x-1,row],[x+1,row],[x,row-1],[x,row+1]];
                expect(neighbours.some(([u,v]) => tileAt(u,v).some(water))).toBe(true);
            }
        }
        const covered = placements.filter(p => left < (p.x+p.width)*16 && left+w > p.x*16 &&
            y < (p.y+p.height)*16 && y+h > p.y*16);
        expect(covered).toEqual([]);
    }
    expect(woodedScenes).toEqual(new Set([1,2,3,4,5,6,7,8,12,204,205,206,207]));
    expect(banks).toBeGreaterThan(0);
    expect(crossings).toBe(1);
});

test('soil retains shaded colonies after rain, but only a wet night lights the ring', () => {
    const {view,draw,gpu} = fixture(88,509);
    gpu.width = 224;
    const emissions = calls => calls.filter(c => c.layer === 'surfaceLights');
    const dry = draw();
    expect(emissions(dry)).toHaveLength(0);
    view.daylight = .05;
    expect(emissions(draw())).toHaveLength(0);
    view.groundWeather = {wet:.86};
    const wet = draw();
    const ring = emissions(wet);
    expect(ring.length).toBeGreaterThan(5);
    expect(wet.length - ring.length).toBeGreaterThan(dry.length);
    view.daylight = 1;
    expect(emissions(draw())).toHaveLength(0);
    view.groundWeather.wet = 0;
    expect(draw({clearing:true}).length).toBeGreaterThan(dry.length);
    view.rain = 1;
    view.daylight = .05;
    const raining = emissions(draw());
    expect(raining.map(c => [c.left,c.y])).toEqual(ring.map(c => [c.left,c.y]));
    expect(raining.every((c,i) => c.alpha >= ring[i].alpha)).toBe(true);
    view.snowDepth = 1;
    expect(draw()).toEqual(dry);
});

test('the hollow has moving fireflies on a dry night and still points in reduced motion', () => {
    const {draw,view} = fixture(39,16);
    const lights = () => draw().filter(c => c.layer === 'surfaceLights');
    expect(lights()).toHaveLength(0);
    view.daylight = 0;
    const first = lights();
    expect(first.length).toBeGreaterThan(0);
    view.parallaxTime += 900;
    expect(lights()).not.toEqual(first);
    view.reducedMotion = true;
    const still = lights();
    view.parallaxTime += 900;
    expect(lights()).toEqual(still);
    view.cameraX += 5.2;
    expect(lights()).toEqual(still.map(c => ({...c,left:c.left-5})));
});

test('the worker culls empty views, respects scene settings and releases its single atlas', () => {
    const {gpu,view,frame,draw,woodland} = fixture();
    frame.scene.weatherExposure = 'indoor';
    expect(draw()).toEqual([]);
    frame.scene.weatherExposure = 'outdoor';
    frame.mapId = 'main';
    expect(draw()).toEqual([]);
    frame.mapId = 'burrwood';
    view.ambienceEnabled = false;
    expect(draw()).toEqual([]);
    view.ambienceEnabled = true;
    frame.lightOptions = {ambience:false};
    expect(draw()).toEqual([]);
    frame.lightOptions.ambience = true;
    view.cameraX += 10000;
    expect(draw()).toEqual([]);
    expect(gpu.device.queue.writeTexture).not.toHaveBeenCalled();
    view.cameraX -= 10000;
    const calls = draw();
    expect(calls.length).toBeGreaterThan(0);
    for (const {left,y,w,h} of calls) {
        expect(left < gpu.width && left+w > 0 && y < gpu.height && y+h > 0).toBe(true);
    }
    draw();
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    woodland.destroy();
    woodland.destroy();
    expect(calls[0].texture.destroy).toHaveBeenCalledTimes(1);
});
