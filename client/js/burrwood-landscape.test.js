const fs = require('fs'), vm = require('vm');
const WaterSurfaces = require('./watersurfaces');
const map = require('../maps/world_client_burrwood.json');
const {waterSurfaces} = require('../../tools/worlds/burrwood.json');
const self = {WaterSurfaces};
for (const name of ['burrwood-trees', 'burrwood-landscape', 'burrwood-wind-worker']) {
    vm.runInNewContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), {self});
}
let assets;
vm.runInNewContext(fs.readFileSync(require.resolve('./mapassets'), 'utf8'), {
    define: (_, factory) => {assets = factory('{}');}
});
const field = new WaterSurfaces.Field(waterSurfaces, map, assets.waterTrim('burrwood', map.high).foreground);
const {x, y, w, h} = map.scenes.find(({id}) => id === 405);
const plan = self.BurrwoodLandscape.plan({...map, channels: field.wet, basin: {x, y, width: w, height: h}});
const replaced = (gid, cellid) => plan.replaces({tileid: gid - 1, cellid});

test('streams carry the authored current over still water and through the exposed plunge pool', () => {
    const velocity = (x, y) => {
        const cell = y * map.width + x;
        expect(plan.wet(cell)).toBe(true);
        return Array.from(plan.surface.subarray(cell * 4 + 1, cell * 4 + 3));
    };
    const speed = WaterSurfaces.currentSpeed;
    expect(velocity(132, 397)).toEqual([speed, 0]); // Trout Run
    expect(velocity(96, 126)).toEqual([speed, 0]); // Post Brook over channels
    expect(velocity(87, 10)).toEqual([0, speed]); // Heron Brook
    expect(velocity(19, 109)).toEqual([0, speed]); // Millrace
    expect(velocity(132, 539)).toEqual([0, speed]); // painted water at Seven Falls
    expect(velocity(142, 539)).toEqual([0, speed]); // beneath the reeds beside the falls
    expect(velocity(129, 548)).toEqual([0, speed]);
    expect(velocity(121, 26)).toEqual([0, 0]); // still water
    expect(plan.wet(16 * map.width + 154)).toBe(false); // dry dock, diagonal cutout
    expect(plan.wet(30 * map.width + 88)).toBe(false);
});

test('the Heron jetty uses river crests instead of synchronised ripple tiles and keeps the lilies', () => {
    const ripple = 54 * map.width + 157;
    expect(map.data[ripple]).toContain(1679);
    for (const slideOffsetX of [0, 16, 32, 48]) {
        expect(plan.replaces({tileid: 1678, cellid: ripple, slideOffsetX})).toBe(true);
    }
    const lily = 57 * map.width + 152;
    expect(map.data[lily].filter(id => !replaced(id, lily))).toContain(1902);
    // Keep the original painted ripple under the mill.
    const painted = 113 * map.width + 21;
    expect(map.data[painted].filter(id => !replaced(id, painted))).toContain(1679);
});

test('every Burrwood water base joins the river, including covered edges and the darker pools', () => {
    const mismatches = [];
    let dark = 0;
    map.data.forEach((stack, index) => {
        // Blocked tiles start with the invisible collision marker.
        const base = Array.isArray(stack) ? stack[stack[0] === 120 ? 1 : 0] : stack;
        const water = (base >= 36 && base <= 42) || (base >= 106 && base <= 112);
        if (plan.wet(index) !== water || (water && !replaced(base, index))) mismatches.push(index);
        if (base >= 106 && base <= 112) dark++;
    });
    expect(mismatches).toEqual([]);
    expect(dark).toBeGreaterThan(3000);
    for (let y = 538; y <= 540; y++) for (let x = 123; x <= 141; x++) {
        const i = y * map.width + x;
        expect(plan.wet(i)).toBe(true);
        expect(replaced(map.data[i].at(-1), i)).toBe(true);
    }
    expect(replaced(9572, 541 * map.width + 132)).toBe(false);
    expect(replaced(4865, 537 * map.width + 123)).toBe(false);
});

test('only covered water within a channel gets a river underneath the artwork', () => {
    const covered = [120, 37, 6021, 788];
    const sample = self.BurrwoodLandscape.plan({
        width: 3, height: 1, data: [covered, [120, 14, 788], covered],
        channels: [{x: 0, y: 0, width: 2, rows: [[]]}]
    });
    expect(sample.wet(0)).toBe(true);
    expect(sample.wet(1)).toBe(false); // Same tree over dry land.
    expect(sample.wet(2)).toBe(false); // Painted water beyond the channel.
    expect(sample.replaces({tileid: 36, cellid: 2})).toBe(false);
});

test('the Briarberry bank, Seven Falls reeds and overlapping water plants stay over live water', () => {
    const stack = (x, y) => {
        const index = y * map.width + x;
        expect(plan.wet(index)).toBe(true);
        return map.data[index].filter(gid => !replaced(gid, index));
    };
    expect(stack(11, 68)).toContain(6021); // Curved bank below a transparent tree corner.
    expect(stack(142, 539)).toContain(1497);
    expect(stack(143, 539)).toContain(1498);
    expect(stack(145, 539)).toContain(2631); // Mailbox post.
    expect(stack(121, 26)).toContain(1901);
    expect(stack(15, 109)).toEqual(expect.arrayContaining([1902, 5149]));
    expect(stack(122, 548)).toEqual(expect.arrayContaining([5164, 5212]));
});

test('ferns keep their painted variant and a covered corner keeps the entire plant in its tile stack', () => {
    const plants = new Map();
    for (let i = (plan.treeCount + plan.posts.length) * 4; i < plan.models.length; i += 4) {
        const [x, y, width, sourceX] = plan.models.subarray(i, i + 4);
        const anchor = (y / 16 - 2) * map.width + x / 16 - 1;
        const original = map.data[anchor].at(-1);
        expect(width).toBe(32);
        expect(sourceX).toBe((original - 1903) * map.tilesize);
        plants.set(anchor, original);
    }
    expect(new Set(plants.values())).toEqual(new Set([1903, 1905, 1907, 1909, 1911, 1913]));
    expect(plants.get(131 * map.width + 61)).toBe(1911);
    expect(plants.get(134 * map.width + 62)).toBe(1911);
    const covered = 127 * map.width + 88;
    expect(plants.has(covered)).toBe(false);
    expect(replaced(1909, covered)).toBe(false);
    expect(replaced(1973, covered + map.width)).toBe(false);
});

test('Stump Square keeps its small stones and grass above the new pavement and turf', () => {
    const retained = (x, y) => {
        const index = y * map.width + x;
        return map.data[index].filter(gid => !replaced(gid, index));
    };
    expect(retained(89, 117)).toEqual([1894]);
    expect(retained(102, 119)).toEqual([1891]);
    expect(retained(92, 124)).toEqual([1915]);
    expect(retained(102, 109)).toEqual([1916]);
});

test('the painted river of lava keeps its original bed, rim and background, with timber on the bridge', () => {
    const bank = 922 * map.width + 39;
    expect(map.data[bank].filter(id => !replaced(id, bank))).toEqual([120, 12922, 13114]);
    expect(replaced(12928, bank + 4)).toBe(false);
    expect(replaced(13048, bank + 2)).toBe(true);
});

test('footsteps keep game timing, use deck material over water and leave snow and overflow to the painter', () => {
    const records = new Float32Array(8), handled = new Set();
    const step = (x, y, surface = 'ground') => ({x: x * 16 + 8, y: y * 16 + 14, surface, progress: .25});
    const grass = step(87, 97), bridge = step(82, 533), snow = step(87, 97, 'snow');
    const overflow = step(86, 117);
    self.BurrwoodLandscape.packSteps(plan, [overflow, grass, snow, bridge], records, handled);
    expect(handled).toEqual(new Set([bridge, grass]));
    expect(Array.from(records)).toEqual([bridge.x, bridge.y, .25, 92, grass.x, grass.y, .25, 1]);
    self.BurrwoodLandscape.packSteps(plan, null, records, handled);
    expect(handled.size).toBe(0);
    expect(records.some(Boolean)).toBe(false);
});

test('each trout moves between leaps, keeping takeoff and landing in open water through the whole splash', () => {
    const runs = plan.trout.map(run => ({...run}));
    const records = new Float32Array(9 * 8), hits = [];
    const spots = runs.map(() => new Set());
    let seed = 63;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let frame = 0; frame < 60 * 30; frame++) {
        const previous = records.slice();
        self.BurrwoodLandscape.packTrout(runs, frame / 30, (frame + 1) / 30, records, hits, random);
        for (let i = 0; i < runs.length; i++) {
            const offset = i * 8;
            const [x, y, endX, endY, height, duration, launch] = records.subarray(offset, offset + 8);
            if (previous[offset + 6] === launch) continue;
            const last = previous.subarray(offset, offset + 8);
            if (frame) {
                expect(frame / 30).toBeGreaterThan(last[6] + last[5] + .88);
                expect([x, y]).not.toEqual(Array.from(last.slice(0, 2)));
                expect([endX, endY]).not.toEqual(Array.from(last.slice(2, 4)));
            }
            spots[i].add([x, y].join(','));
            expect(height).toBeGreaterThan(0);
            expect(duration).toBeLessThan(1.2);
            for (const [px, py] of [[x, y], [endX, endY]]) {
                for (const dx of [-8, 0, 8]) for (const dy of [-4, 4]) {
                    const cell = Math.floor((py + dy) / 16) * map.width + Math.floor((px + dx) / 16);
                    expect(plan.wet(cell)).toBe(true);
                    expect(plan.terrain[cell * 2 + 1]).toBe(0);
                }
            }
        }
    }
    expect(spots).toHaveLength(9);
    for (const positions of spots) expect(positions.size).toBeGreaterThan(8);
});

test('both water impacts use the rendered path exactly once, including a pause and a slow frame', () => {
    const run = {...plan.trout[0]}, records = new Float32Array(8), hits = [];
    let last = 0;
    function advance(time) {
        self.BurrwoodLandscape.packTrout([run], last, time, records, hits, () => .5);
        last = time;
        return hits.map(hit => hit.slice(0, 2));
    }
    expect(advance(.1)).toEqual([]);
    const [x, y, endX, endY, , duration, launch] = records;
    expect(advance(launch + .01)).toEqual([[x, y]]);
    expect(advance(launch + .01)).toEqual([]);
    expect(advance(launch + duration - .02)).toEqual([]);
    expect(advance(launch + duration + .03)).toEqual([[endX, endY]]);
    expect(advance(launch + duration + .05)).toEqual([]);
});

test('songbirds forage and land on open ground or a deck, including the edges of their hops', () => {
    const blocked = new Set(map.collisions);
    expect(plan.birds.length).toBeGreaterThan(0);
    for (let i = 0; i < plan.birds.length; i += 8) {
        const [x, y, dx, dy] = plan.birds.subarray(i, i + 4);
        for (const landing of [0, 1]) for (const hop of [-4, 0, 4]) {
            const column = Math.floor((Math.round(x * 16) + landing * dx + hop) / 16);
            const row = Math.floor((Math.round(y * 16) + landing * dy) / 16);
            const cell = row * map.width + column;
            expect(blocked.has(cell)).toBe(false);
            const [gid, deck] = plan.terrain.subarray(cell * 2, cell * 2 + 2);
            expect(!!deck || (!plan.wet(cell) && ((gid > 0 && gid <= 35) || (gid >= 92 && gid <= 98)))).toBe(true);
        }
    }
});

test.each([[0, 0, 2], [-1, 1, 3]])('outdoor lanterns swing past vertical with wind %s and storm %s, even without a passing player', (wind, storm, reach) => {
    const post = {...plan.casterOffsets.get(120 * map.width + 100).motion};
    const mask = {posts: [post], pendulums: new Float32Array(4)};
    const scene = new Float32Array(32), lights = [], offsets = [];
    for (let frame = 0; frame < 8 * 30; frame++) {
        const time = frame / 30;
        const breeze = new self.BurrwoodWind({parallaxTime: time * 1000, storm}, {wind});
        scene.set([480, 224, 1328, 1856, 0, 0, 0, 0, time, 1 / 30, 0, storm]);
        self.BurrwoodLandscape.swingLamps(mask, scene, map.lightTiles[9344], lights, true, breeze);
        offsets.push(mask.pendulums[3]);
        expect(lights[0].x).toBe(post.x + post.offset);
    }
    expect(Math.max(...offsets)).toBeGreaterThan(0);
    expect(Math.min(...offsets)).toBeLessThan(0);
    expect(Math.max(...offsets.map(Math.abs))).toBe(reach);
    expect(lights[0].overhead).toBe(true);
});

test.each([
    ['east on the square', 76, 119, 123, 0, 1],
    ['west under the glass', 76, 120, -123, 0, -1],
    ['south one tile to the right', 77, 120, 0, 123, -1]
])('walking %s swings the lamp further than the wind, then it rebounds and settles', (_, x, y, vx, vy, direction) => {
    function crossing(fps) {
        const scene = new Float32Array(32), lights = [], offsets = [];
        const post = {...plan.casterOffsets.get(119 * map.width + 76).motion};
        const mask = {posts:[post],pendulums:new Float32Array(4)};
        for (let frame=0; frame<fps*3; frame++) {
            const t = frame/fps;
            const breeze = new self.BurrwoodWind({parallaxTime: (t + 8) * 1000});
            const px = x * 16 + 8 + (t - 1) * vx, py = y * 16 + 12 + (t - 1) * vy;
            scene.set([480, 224, 1000, 1800, px, py, vx, vy, t + 8, 1 / fps]);
            self.BurrwoodLandscape.swingLamps(mask, scene, map.lightTiles[9344], lights, true, breeze);
            expect(lights[0].x).toBe(post.x + mask.pendulums[3]);
            expect(lights[0].y).toBe(post.y + 15);
            const dx = lights[0].x - post.x;
            if (dx !== offsets.at(-1)) offsets.push(dx);
        }
        scene[25] = 1;
        self.BurrwoodLandscape.swingLamps(mask,scene,map.lightTiles[9344],lights,true);
        expect([post.offset,post.speed,lights[0].x]).toEqual([0,0,post.x]);
        return offsets;
    }
    const motion = crossing(60);
    expect(motion).toContain(4 * direction);
    expect(motion.slice(motion.indexOf(4 * direction))).toContain(-direction);
    expect(Math.max(...motion.map(Math.abs))).toBeLessThanOrEqual(5);
    expect(motion.at(-1)).toBe(0);
    expect(crossing(30)).toEqual(motion);
    expect(crossing(120)).toEqual(motion);
});

test('only the hanging part of each post swings and the moving light stays inside the glass', () => {
    const light = map.lightTiles[9344], lamps = [], scene = new Float32Array(32);
    expect(plan.posts.length).toBe(24);
    expect(plan.casterOffsets.get(120*map.width+100).motion).toBe(plan.casterOffsets.get(121*map.width+100).motion);
    expect(plan.casterOffsets.has(120*map.width+99)).toBe(false);
    scene.set([map.width * 16, map.height * 16, 0, 0, 0, 0, 0, 0, 0, 1 / 60]);
    for (let frame = 0; frame < 60; frame++) {
        scene[8] += scene[9];
        self.BurrwoodLandscape.swingLamps(plan, scene, light, lamps);
    }
    expect(lamps.length).toBe(plan.posts.length);
    const offsets = lamps.map((lamp, i) => Math.abs(lamp.x - plan.posts[i].x));
    expect(Math.max(...offsets)).toBeGreaterThan(.3);
    expect(Math.max(...offsets)).toBeLessThan(.7);
    lamps.forEach((lamp, i) => {
        const {x, y} = plan.posts[i];
        expect(Math.hypot(lamp.x - x, lamp.y - y)).toBeCloseTo(14);
        expect(lamp.x - x).toBeCloseTo(14 * Math.sin(plan.pendulums[i * 4 + 3]));
    });
    scene[25] = 1;
    self.BurrwoodLandscape.swingLamps(plan, scene, light, lamps);
    expect(lamps.every((lamp, i) => lamp.x === plan.posts[i].x && lamp.intensity === light.intensity)).toBe(true);
    expect(replaced(9280, 0)).toBe(false);
    expect(replaced(9344, 0)).toBe(true);
    expect(replaced(9408, 0)).toBe(true);
    expect(replaced(9471, 0)).toBe(false);
});
