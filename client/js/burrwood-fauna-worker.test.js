const fs = require('fs'), vm = require('vm');
const map = require('../maps/world_client_burrwood.json');
const self = {};
const worker = vm.createContext({self, GPUTextureUsage: {TEXTURE_BINDING: 1, COPY_DST: 2}});
for (const name of ['gpu-actors-batch', 'worldtime-worker', 'sceneenvironment', 'burrwood-wildlife-worker',
    'burrwood-fauna-worker', 'burrwood-encounters-worker']) {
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
            if (kind===4) {
                const feedX = x+(dx>0 ? 16 : -16);
                expect(blocked.has(cell(feedX,y-16))).toBe(false);
                expect(tile(feedX,y-16).some(water)).toBe(false);
            }
        }
    }
});

test('a squirrel visits leaf litter unprompted, returns with food and can bolt from its feeding patch', () => {
    const {view,gpu,draw} = fixture(87,97);
    const animal = ms => draw(ms).find(p=>p.kind===4);
    const home = animal(0);
    let digging, carrying, diggingAt;
    for (let t=100;t<13000;t+=100) {
        const visitor = animal(t);
        if (gpu.draw.mock.calls.some(call=>call[4]===3)) {
            digging = visitor;
            diggingAt = t;
        }
        if (gpu.draw.mock.calls.some(call=>call[4]===5)) carrying = visitor;
    }
    expect(digging).toMatchObject({pose:1,x:home.x-16,y:home.y-16});
    expect(carrying).toMatchObject({x:home.x,y:home.y});
    view.player = {x:digging.x-8,y:digging.y-15};
    const approach = animal(diggingAt);
    expect(approach).toMatchObject({x:digging.x,y:digging.y});
});

test('storm warning sends squirrels to shelter and daylight visitors return in stages', () => {
    const {draw,frame} = fixture(87,97);
    frame.wildlifeActivity = 1;
    const visible = draw(0);
    frame.wildlifeActivity = .8;
    draw(80);
    expect(draw(350).find(p=>p.kind===4).pose).toBe(2);
    frame.wildlifeActivity = 0;
    expect(draw(840)).toEqual([]);
    frame.wildlifeActivity = .01;
    expect(draw(1000).length).toBeLessThan(visible.length);
    frame.wildlifeActivity = 1;
    expect(draw(8000)).toHaveLength(visible.length);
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

function encounters(x,y) {
    const {frame,view,gpu} = fixture(x,y);
    frame.scene.id = map.scenes.find(s=>x>=s.x && x<s.x+s.w && y>=s.y && y<s.y+s.h).id;
    const visitors = new self.BurrwoodEncounters(gpu);
    function draw(hour,time) {
        frame.clock = self.WorldTime.previewTime(null,0,hour);
        view.parallaxTime = time*1000;
        // The renderer supplies a fresh view for each exposure.
        delete view.momentSubject;
        frame.faunaSplashes = undefined;
        gpu.draw.mockClear();
        visitors.draw(frame);
        return gpu.draw.mock.calls.filter(call=>call[5]!==4).map(([layer,sheet,u,v,w,h,x,y,dw,,{alpha}])=>{
            expect(layer).toBe('actors');
            expect(u+w).toBeLessThanOrEqual(sheet.width);
            expect(v+h).toBeLessThanOrEqual(sheet.height);
            return {x:x+view.cameraX+dw/2,y:y+view.cameraY+h,width:w,height:h,alpha};
        });
    }
    return {frame,view,draw,gpu,visitors};
}

test('white stag visits the woodland opening at twilight with room for a photograph', () => {
    const {frame,view,draw,gpu,visitors} = encounters(88,103);
    expect(draw(12,1)).toEqual([]);
    expect(gpu.device.queue.writeTexture).not.toHaveBeenCalled();
    const [visitor] = draw(6.5,2);
    expect(visitor.width).toBe(32);
    expect(map.collisions).not.toContain(cell(visitor.x,visitor.y));
    view.cameraX -= 3;
    expect(draw(17.5,3)).toEqual([visitor]);
    view.players = [{x:visitor.x-8,y:visitor.y-15}];
    expect(draw(6.5,4)).toEqual([]);
    view.players = [];
    frame.wildlifeActivity = .65;
    expect(draw(6.5,6)[0].alpha).toBeLessThan(1);
    frame.wildlifeActivity = 0;
    expect(draw(6.5,7)).toEqual([]);
    frame.wildlifeActivity = 1;
    frame.scene.weatherExposure = 'indoor';
    expect(draw(6.5,8)).toEqual([]);
    expect(gpu.device.queue.writeTexture).toHaveBeenCalledTimes(1);
    const image = visitors.sheet;
    visitors.destroy();
    visitors.destroy();
    expect(image.destroy).toHaveBeenCalledTimes(1);
});

test.each([
    ['Heron Steps',131,19,6.5,17.5],
    ['Trout Run',142,395,17.5,6.5]
])('the drinking doe at %s touches the brook once per sip in her own twilight window', (_,bank,row,hour,quiet) => {
    const {frame,draw,view} = encounters(bank,row);
    expect(draw(quiet,6)).toEqual([]);
    const [visitor] = draw(hour,6.2);
    expect(map.collisions).not.toContain(cell(visitor.x,visitor.y));
    expect(frame.faunaSplashes).toBeUndefined();
    draw(hour,6.4);
    const [[x,y]] = frame.faunaSplashes;
    expect(tile(x,y).some(water)).toBe(true);
    draw(hour,6.5);
    expect(frame.faunaSplashes).toBeUndefined();
    view.reducedMotion = true;
    expect(draw(hour,14.4)).toEqual(draw(hour,20));
    expect(frame.faunaSplashes).toBeUndefined();
});

test.each([
    ['Sundew Mere',74,523],
    ['Seven Falls',120,551]
])('the %s duck family crosses open trail and each duck makes one ripple as it enters water', (_,x,y) => {
    const {frame,view,draw} = encounters(x,y);
    const family = draw(12,4);
    expect(family.map(p=>p.width)).toEqual([14,8,8,8]);
    expect(family.every(p=>!map.collisions.includes(cell(p.x,p.y)))).toBe(true);
    expect(family.some(p=>tile(p.x,p.y).some(g=>g>=22 && g<=28))).toBe(true);
    const splashes = [];
    for (let i=41;i<=130;i++) {
        draw(12,i/10);
        if (frame.faunaSplashes) splashes.push(...frame.faunaSplashes);
    }
    expect(splashes).toHaveLength(4);
    for (const [x,y] of splashes) expect(tile(x,y).some(water)).toBe(true);
    expect(draw(12,23)).toEqual([]);
    view.reducedMotion = true;
    expect(draw(12,4)).toEqual([]);
});

test.each([
    ['Seven Falls',152,545,6.5],
    ['Crown Post',154,184,8.5],
    ['Kite Crossing',77,186,15.5],
    ['The Rookery',20,191,17.5]
])('the iris feeds over a painted flower in %s away from roaming creatures', (_,x,y,hour) => {
    const {draw} = encounters(x,y);
    const {roamingAreas} = require('../../server/maps/world_server_burrwood.json');
    expect(tile(x*16,y*16).some(bloom)).toBe(true);
    for (let i=0;i<8;i++) {
        const [insect] = draw(hour,i*.93);
        const u = Math.floor(insect.x/16), v = Math.floor(insect.y/16);
        expect(roamingAreas.some(r=>u>=r.x && u<r.x+r.width && v>=r.y && v<r.y+r.height)).toBe(false);
    }
    expect(draw(12,1)).toEqual([]);
});

test('the rare iris butterfly visits different glades at different hours', () => {
    const briar = encounters(30,32), mere = encounters(78,513);
    expect(briar.draw(12,16)).toHaveLength(1);
    expect(mere.draw(12,16)).toEqual([]);
    expect(briar.draw(9.2,17)).toEqual([]);
    expect(mere.draw(9.2,17)).toHaveLength(1);
    mere.view.rain = .6;
    expect(mere.draw(9.2,18)).toEqual([]);
});

// Compare marked subjects with the actual opaque pixels, including mirrored
// and animated poses. No GPU is present while the shared atlas is built.
function paintedBounds(gpu,view) {
    const fallback = {};
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-encounters-worker'),'utf8'),{self:fallback});
    const {width,pixels} = fallback.BurrwoodEncounters.art();
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for (const [,,sx,sy,w,h,x,y,dw] of gpu.draw.mock.calls) {
        for (let j=0;j<h;j++) for (let i=0;i<w;i++) {
            if (pixels[4*((sy+j)*width+sx+i)+3]!==255) continue;
            const px = x+(dw<0 ? -1-i : i)+view.cameraX, py = y+j+view.cameraY;
            left = Math.min(left,px);
            top = Math.min(top,py);
            right = Math.max(right,px+1);
            bottom = Math.max(bottom,py+1);
        }
    }
    return {x:(left+right)/2,y:(top+bottom)/2,width:right-left,height:bottom-top};
}

function watching(id) {
    const {scenes} = require('./burrwood-moments-worker');
    const {x,y} = scenes.find(site=>site.id===id);
    const visit = encounters(x,y);
    visit.view.player = {x:x*16,y:y*16};
    visit.view.momentsActive = true;
    return visit;
}

test.each([
    ['stag',6.5,[1,3]], ['doe',17.5,[1]], ['iris',8.5,[.1,.3,.5]], ['ducks',12,[6.5,9.2]]
])('the %s watch point frames exactly the painted moment in regular and reduced motion', (id,hour,times) => {
    const {view,gpu,draw} = watching(id);
    draw(hour,times[0]);
    expect(view.momentSubject).toBeUndefined();
    view.photoSubjects = [];
    for (const t of times) {
        draw(hour,t);
        expect(view.momentSubject).toEqual({id,...paintedBounds(gpu,view)});
    }
    view.reducedMotion = true;
    const still = draw(hour,100);
    expect(view.momentSubject).toEqual({id,...paintedBounds(gpu,view)});
    expect(draw(hour,200)).toEqual(still);
    view.cameraX += 1000;
    draw(hour,300);
    expect(view.momentSubject).toBeUndefined();
});

test('partial families, alert deer, other sites and hidden animals never register a moment', () => {
    for (const [visit,hour,t] of [
        [watching('ducks'),12,1],
        [watching('doe'),17.5,4],
        [encounters(131,19),6.5,1],
        [encounters(20,191),17.5,1],
        [encounters(74,523),12,5]
    ]) {
        visit.view.photoSubjects = [];
        expect(visit.draw(hour,t).length).toBeGreaterThan(0);
        expect(visit.view.momentSubject).toBeUndefined();
    }
    const {view,draw,frame} = watching('stag');
    view.photoSubjects = [];
    view.player = {x:89*16,y:103*16};
    draw(6.5,1);
    expect(view.momentSubject).toBeUndefined();
    view.player = null;
    frame.wildlifeActivity = 0;
    draw(6.5,1);
    expect(view.momentSubject).toBeUndefined();
});

test('the fallback can use the same drinking pose and crop with a caller-owned sheet, without a GPU', () => {
    const fallback = {};
    const context = vm.createContext({self:fallback});
    for (const name of ['worldtime-worker','sceneenvironment','burrwood-fauna-worker','burrwood-encounters-worker']) {
        vm.runInContext(fs.readFileSync(require.resolve('./'+name),'utf8'),context);
    }
    const {view,frame,draw} = watching('doe');
    view.photoSubjects = [];
    draw(17.5,1);
    const expected = view.momentSubject;
    delete view.momentSubject;
    const target = {width:320,height:224,draw:jest.fn()};
    const sheet = {destroy:jest.fn()};
    const visitors = new fallback.BurrwoodEncounters(target,sheet);
    visitors.draw(frame);
    expect(view.momentSubject).toEqual(expected);
    expect(target.draw.mock.calls.some(([,image,,,,,,,dw])=>image===sheet && dw<0)).toBe(true);
    visitors.destroy();
    expect(sheet.destroy).not.toHaveBeenCalled();
});
