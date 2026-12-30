const fs = require('fs'), vm = require('vm');
const map = require('../maps/world_client_burrwood.json');
const self = {};
const worker = vm.createContext({self, GPUTextureUsage: {TEXTURE_BINDING: 1, COPY_DST: 2}});
for (const name of ['gpu-actors-batch', 'burrwood-wildlife-worker', 'burrwood-fauna-worker']) {
    vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), worker);
}

function fixture(x = 146, y = 18) {
    const gpu = {
        device: {
            createTexture: ({size}) => ({width: size[0], height: size[1], destroy: jest.fn()}),
            queue: {writeTexture: jest.fn()}
        },
        width:320, height:224, draw:jest.fn()
    };
    const fauna = new self.BurrwoodFauna(gpu);
    const view = {cameraX:(x-10)*16, cameraY:(y-7)*16, daylight:1};
    const frame = {mapId:'burrwood', view, scene:{weatherExposure:'outdoor'}};
    function draw(ms) {
        view.parallaxTime = ms;
        gpu.draw.mockClear();
        fauna.draw(frame);
        return gpu.draw.mock.calls.filter(call=>call[4]===16).map(([layer,texture,sx,sy,w,h,dx,dy,dw,dh]) => {
            expect(layer).toBe('actors');
            expect([dx,dy].every(Number.isInteger)).toBe(true);
            expect(sx+w).toBeLessThanOrEqual(texture.width);
            expect(sy+h).toBeLessThanOrEqual(texture.height);
            return {kind:sy/16, pose:sx/16, x:dx+dw/2-Math.round(-view.cameraX), y:dy+dh-Math.round(-view.cameraY)};
        });
    }
    return {fauna,draw,gpu,frame,view};
}

const cell = (x,y) => Math.floor(x/16) + Math.floor(y/16)*map.width;
const tile = (x,y) => [map.data[cell(x,y)]].flat();
const water = gid => gid >= 36 && gid <= 42;
const bloom = gid => gid >= 1439 && gid <= 1443 || gid >= 1491 && gid <= 1498 ||
    [1905,1971,1974,1976,1977,5148].includes(gid);

test('visitors travel between real flowers, open banks and water or a tree in the same outdoor scene', () => {
    const {fauna} = fixture();
    const sceneAt = (x,y) => map.scenes.find(s => x>=s.x*16 && x<(s.x+s.w)*16 && y>=s.y*16 && y<(s.y+s.h)*16);
    const trees = [121,449,454,459,464,469,474,479,484,489,494,499].map(gid => gid+5*64+2);
    const blocked = new Set(map.collisions);
    expect(new Set(fauna.paths.map(p=>p.kind)).size).toBe(5);
    for (const {kind,x,y,dx,dy} of fauna.paths) {
        const scene = sceneAt(x,y);
        expect(scene?.weatherExposure).toBe('outdoor');
        expect(sceneAt(x+dx,y+dy)).toBe(scene);
        const end = tile(x+dx,y+dy);
        if (kind<3) {
            expect(tile(x,y).some(bloom)).toBe(true);
            expect(end.some(bloom)).toBe(true);
        } else {
            expect(blocked.has(cell(x,y))).toBe(false);
            expect(end.some(kind===3 ? water : gid=>trees.includes(gid))).toBe(true);
        }
    }
});

test('both pollinators settle, follow wind in flight, lift when disturbed and keep their positions on camera moves', () => {
    const {fauna,draw,frame,gpu,view} = fixture(102,119);
    const path = fauna.paths.find(p=>p.kind===2 && Math.floor(p.x/16)===98);
    const landing = (2.45*6+1.6-path.phase)*1000;
    const bee = ms => draw(ms).find(p=>p.kind===2);
    expect(bee(landing)).toMatchObject({x:path.x+path.dx,y:path.y+path.dy});
    view.player = {x:path.x+path.dx-8,y:path.y+path.dy-15};
    expect(bee(landing).y).toBeLessThan(path.y+path.dy-20);
    view.player = null;
    const t = landing-1040;
    const calm = bee(t);
    frame.breeze = {x:1,y:0,sample:()=>1};
    expect(bee(t).x).toBe(calm.x+2);
    const flying = draw(t);
    expect(flying.some(p=>p.kind===1)).toBe(true);
    view.cameraX += 3.2;
    expect(draw(t)).toEqual(flying);
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    const sheet = gpu.draw.mock.calls[0][1];
    fauna.destroy();
    fauna.destroy();
    expect(sheet.destroy).toHaveBeenCalledTimes(1);
});

test('a startled frog commits to the jump, ripples once on landing, surfaces and waits for a clear bank', () => {
    const {view,frame,draw} = fixture();
    const frog = ms => draw(ms).find(p=>p.kind===3);
    const start = frog(0);
    view.player = {x:start.x-8,y:start.y-15};
    frog(100);
    expect(frog(320)).toMatchObject({pose:1});
    expect(frog(600)).toBeUndefined();
    expect(frame.faunaSplashes).toHaveLength(1);
    const [x,y] = frame.faunaSplashes[0];
    expect(tile(x,y).some(water)).toBe(true);
    for (let t=700; t<=4900; t+=300) {
        frog(t);
        expect(frame.faunaSplashes).toBeUndefined();
    }
    expect(frog(5000)).toMatchObject({pose:2,x,y});
    view.player = undefined;
    expect(frog(5100).pose).toBe(1);
    frog(5400);
    expect(frog(5700)).toEqual(start);
});

test('a squirrel bolts to its tree and stays hidden until the approaching walker leaves', () => {
    const {view,draw} = fixture(87,97);
    const animal = ms => draw(ms).find(p=>p.kind===4);
    const home = animal(0);
    view.players = [{x:home.x-8,y:home.y-15}];
    animal(50);
    expect(animal(400).y).toBeLessThan(home.y-18);
    for (let t=800;t<=5000;t+=300) expect(animal(t)).toBeUndefined();
    view.players = [];
    animal(5100);
    animal(5500);
    expect(animal(5900)).toMatchObject({x:home.x,y:home.y});
});

test('reduced motion is static, visitors shelter in bad weather and comparison keeps legacy moths', () => {
    const {view,frame,draw,gpu} = fixture(102,119);
    view.reducedMotion = true;
    const still = draw(0);
    view.player = {x:97*16,y:124*16};
    expect(draw(7000)).toEqual(still);
    expect(frame.faunaSplashes).toBeUndefined();
    view.reducedMotion = false;
    view.rain = .2;
    expect(draw(7100).map(p=>p.kind)).toEqual([3]);
    view.rain = .9;
    expect(draw(7200)).toEqual([]);
    view.rain = 0;
    view.ambienceEnabled = false;
    expect(draw(7300)).toEqual([]);
    view.ambienceEnabled = true;
    frame.scene.weatherExposure = 'indoor';
    expect(draw(7400)).toEqual([]);
    frame.scene.weatherExposure = 'outdoor';
    const wildlife = new self.BurrwoodWildlife(gpu);
    wildlife.draw(frame,null,true,true);
    expect(gpu.draw).not.toHaveBeenCalled();
    view.daylight = .2;
    expect(draw(7500)).toEqual([]);
    wildlife.draw(frame,null,true,true);
    expect(gpu.draw).toHaveBeenCalled();
    wildlife.destroy();
});
