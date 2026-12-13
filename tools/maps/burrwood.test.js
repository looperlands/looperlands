global.Types = {};
const fs = require('fs');
const path = require('path');
const server = require('../../server/maps/world_server_burrwood.json');
const client = require('../../client/maps/world_client_burrwood.json');
const main = require('../../server/maps/world_server_main.json');
const fishing = require('../../server/js/fishingareas');
const {atmosphere, placedFx, waterSurfaces, ambientSounds, sequences} = require('../worlds/burrwood.json');
const {bodies} = require('./height_profiles/burrwood.json');

const tile = (x, y) => y * server.width + x;
const walls = new Set(server.collisions);
const doors = new Map(server.doors.map(d => [tile(d.x, d.y), d]));
const [entry] = main.doors.filter(d => d.tmap === 'burrwood');
const chapters = ['BURR_MAIL', 'BURR_SKY', 'BURR_LOCKS', 'BURR_RUN'];

function stamp(name) {
    const {bounds} = bodies.find(body => body.name === name);
    const [left, top, right, bottom] = bounds.map(pixel => pixel / client.tilesize);
    return Array.from({length: bottom - top}, (_, dy) =>
        Array.from({length: right - left}, (_, dx) => (top + dy) * client.tilesetColumns + left + dx + 1));
}

const crowns = Array.from({length: 12}, (_, i) => stamp(`Crown ${i + 1}`));

test('every tree is complete and fits inside one visible scene', () => {
    const offsets = new Map();
    for (const [variant, rows] of crowns.entries()) {
        rows.forEach((row, dy) => row.forEach((gid, dx) => offsets.set(gid, {variant, dx, dy})));
    }

    // Infer origins from every fragment, including trees missing the top-left tile.
    const trees = new Map();
    client.data.forEach((stack, index) => {
        for (const gid of [].concat(stack)) {
            if (!offsets.has(gid)) continue;
            const {variant, dx, dy} = offsets.get(gid);
            const x = index % client.width - dx, y = Math.floor(index / client.width) - dy;
            const key = `${variant}:${x},${y}`;
            if (!trees.has(key)) trees.set(key, {x, y, variant, tiles: new Set()});
            trees.get(key).tiles.add(gid);
        }
    });
    expect(trees.size).toBeGreaterThan(0);
    for (const {x, y, variant, tiles} of trees.values()) {
        const rows = crowns[variant], w = rows[0].length, h = rows.length;
        const visible = client.scenes.some(s => x >= s.x && y >= s.y && x + w <= s.x + s.w && y + h <= s.y + s.h);
        expect({x, y, visible, count: tiles.size}).toEqual({x, y, visible: true, count: w * h});
    }
});

test('placed oaks keep a matching canopy and rooted native-size layers inside the scene', () => {
    const pairs = new Map([
        ['burrwood-boughs-0.png', 'burrwood-boughs-1.png'],
        ['burrwood-boughs-3.png', 'burrwood-boughs-2.png']
    ]);
    const groves = atmosphere.filter(entry => entry.parallax?.placements?.length);
    expect(groves.length).toBeGreaterThan(0);
    for (const {sceneId, parallax} of groves) {
        const scene = client.scenes.find(s => String(s.id) === sceneId);
        const layers = parallax.layers.filter(layer => layer.placed);
        expect(layers.map(layer => layer.plane)).toEqual(['ground', 'entities', 'foreground', 'foreground']);
        expect(pairs.get(path.basename(layers[2].image))).toBe(path.basename(layers[3].image));
        for (const layer of layers) {
            const png = fs.readFileSync(path.join(__dirname, '../../client', layer.image));
            expect([layer.width, layer.height]).toEqual([png.readUInt32BE(16), png.readUInt32BE(20)]);
            for (const point of parallax.placements) {
                const x = point.x - layer.width / 2;
                const y = point.y + layer.offsetY - (layer.anchorY ?? .5) * layer.height;
                expect(point.scale ?? 1).toBe(1);
                expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
                expect(x >= 0 && y >= 0 && x + layer.width <= scene.w * client.tilesize &&
                    y + layer.height <= scene.h * client.tilesize).toBe(true);
            }
        }
    }
});

test('tree canopies, the square sign and the return arch draw above the player', () => {
    const high = new Set(client.high);
    for (const rows of crowns) {
        expect(rows.slice(0, -1).flat().filter(gid => !high.has(gid))).toEqual([]);
    }
    for (const [x, y, gid] of [[90, 120, stamp('sign')[1][1]], [86, 131, stamp('Root door')[1][2]]]) {
        expect([].concat(client.data[tile(x, y)])).toContain(gid);
        expect(high.has(gid)).toBe(true);
    }
    expect(walls.has(tile(86, 134))).toBe(false);
});

test('the Flying Yard mailbox is clear of the canopy and the shifted roots block only their new footprint', () => {
    const treeTiles = new Set(crowns.flat(2));
    stamp('Mail box').forEach((row, dy) => row.forEach((gid, dx) => {
        const stack = [].concat(client.data[tile(20 + dx, 546 + dy)]);
        expect(stack).toContain(gid);
        expect(stack.some(id => treeTiles.has(id))).toBe(false);
    }));
    for (const x of [16, 17, 18]) expect(walls.has(tile(x, 551))).toBe(true);
    for (const x of [19, 20]) expect(walls.has(tile(x, 551))).toBe(false);
});

test.each([[32, 43], [142, 436]])('the pie lift at %i,%i leaves the player visible below its awning', (x, y) => {
    const [awning, opening, step] = stamp('Pie lift');
    expect(walls.has(tile(x, y))).toBe(false);
    expect([].concat(client.data[tile(x, y - 1)])).toContain(opening[1]);
    expect([].concat(client.data[tile(x, y)])).toContain(step[1]);
    expect(awning.every(id => client.high.includes(id))).toBe(true);
    expect([...opening, ...step].filter(id => client.high.includes(id))).toEqual([]);
});

test('the mother bat and its animated face cover the walkable passage together', () => {
    const {validateSprite} = require('../../shared/js/placedfxconfig');
    const {sprite} = placedFx.find(fx => fx.id === 'roostPeek0');
    expect(sprite.renderAbove).toBe(true);
    expect(() => validateSprite(sprite)).not.toThrow();
    expect(() => validateSprite({...sprite, renderAbove: 'true'})).toThrow(/boolean/);
    const canopy = stamp('Mother bat').slice(0, 7).flat();
    expect(canopy.filter(id => !client.high.includes(id))).toEqual([]);
    for (const x of [85, 86, 87]) for (const y of [591, 592]) {
        expect(walls.has(tile(x, y))).toBe(false);
        expect([].concat(client.data[tile(x, y)]).some(id => canopy.includes(id))).toBe(true);
    }
});

test('the roost has sky below its banks and retains a walkable stair landing', () => {
    expect(client.data.slice(tile(0, 576)).flat()).not.toContain(1697);
    expect(client.data[tile(99, 600)]).toContain(1695);
    expect(walls.has(tile(99, 600))).toBe(false);
});

test('all seven piers have animated water up to the dry planks, without a permanent float', () => {
    const {Field, tile: size} = require('../../client/js/watersurfaces');
    const water = new Field(waterSurfaces, client);
    for (const {x, y, width, height} of client.fishingAreas) {
        for (let column = x; column < x + width; column++) {
            const middle = (column + .5) * size;
            expect(water.sample(middle, y * size - 1)).toBeNull();
            for (let row = y; row < y + height; row++) {
                expect(water.sample(middle, (row + .5) * size)).toBeTruthy();
            }
        }
    }
    expect(placedFx.map(effect => effect.id).filter(id => /^float\d+$/.test(id))).toEqual([]);
});

test('outdoor scenes follow Main at midnight, noon and twilight while indoor lighting stays fixed', () => {
    const clock = require('../../client/js/worldtime-worker');
    const daylight = require('../worlds/main.json').atmosphere.find(scene => scene.cycle && scene.dayNight);
    const lightAt = (config, hour) => clock.atmosphereLight(config, clock.previewTime(null, 0, hour));
    for (const scene of client.scenes) {
        const config = atmosphere.find(entry => entry.sceneId === String(scene.id));
        if (scene.weatherExposure === 'outdoor') {
            for (const hour of [0, 6, 12, 18]) {
                expect(lightAt(config, hour)).toEqual(lightAt(daylight, hour));
            }
        } else {
            expect(lightAt(config, 0)).toEqual(lightAt(config, 12));
        }
    }
});

test('Burrwood scenes, locations and story cues use dedicated audio', () => {
    const root = path.resolve(__dirname, '../../client/audio');
    const tracks = new Set(atmosphere.map(scene => scene.music));
    const sounds = new Set(sequences.flatMap(sequence => sequence.steps)
        .filter(step => step.type === 'sound').map(step => step.value));
    for (const [folder, names] of [['music', tracks], ['sounds', sounds]]) {
        for (const name of names) {
            expect(name).toMatch(/^burrwood/);
            for (const extension of ['mp3', 'ogg']) {
                expect(fs.statSync(path.join(root, folder, name + '.' + extension)).size).toBeGreaterThan(0);
            }
        }
    }
    for (const {preset} of ambientSounds) {
        expect(preset).toMatch(/^upload:burrwood-/);
        expect(fs.statSync(path.join(root, 'ambient', preset.slice('upload:'.length))).size).toBeGreaterThan(0);
    }
});

function explore(completed) {
    const reachable = new Set([tile(entry.tx, entry.ty)]);
    for (const cell of reachable) {
        const door = doors.get(cell);
        if (door) {
            if (!door.tmap && (!door.tquest || completed.includes(door.tquest))) reachable.add(tile(door.tx, door.ty));
            continue;
        }
        for (const step of [1, -1, server.width, -server.width]) {
            const next = cell + step;
            if (next < 0 || next >= server.width * server.height || walls.has(next)) continue;
            if (Math.abs(cell % server.width - next % server.width) <= 1) reachable.add(next);
        }
    }
    return reachable;
}

// Tiled ground GIDs, independent of the visible ripples and bank trims picked in Mapmaker.
const waterGround = new Set([36, 37, 38, 39, 40, 41, 42, 106, 107, 108, 109, 110, 111, 112]);
const exposedWater = stack => Array.isArray(stack) && waterGround.has(stack[1]) &&
    stack.slice(2).every(gid => gid === 1679 || gid >= 5829);

test('the water masks follow exposed channels through ripple and bank art, leaving props and land dry', () => {
    const {Field, tile: size, validate} = require('../../client/js/watersurfaces');
    validate(waterSurfaces, client);
    const field = new Field(waterSurfaces, client);
    const sample = (x, y) => field.sample((x + .5) * size, (y + .5) * size);
    const mismatches = [];
    client.data.forEach((stack, index) => {
        const x = index % client.width, y = Math.floor(index / client.width);
        if (Boolean(sample(x, y)) !== exposedWater(stack)) mismatches.push([x, y]);
    });
    expect(mismatches).toEqual([]);
    for (const [x, y] of [[85, 5], [22, 118], [148, 546]]) expect(sample(x, y).area.flow).toBe('south');
    for (const [x, y] of [[77, 123], [80, 124], [54, 390]]) expect(sample(x, y).area.flow).toBe('east');
    for (const [x, y] of [[54, 35], [91, 539]]) expect(sample(x, y).area.flow).toBeUndefined();
});

test('open water along reachable banks supports casts in every direction', () => {
    const reachable = explore([...chapters, 'BURR_FLIGHT']);
    const missing = [], invalid = [];
    for (const {x, y, w, h} of client.scenes) {
        const onBank = (column, row) => column >= x && column < x + w && row >= y && row < y + h &&
            reachable.has(tile(column, row)) && !doors.has(tile(column, row));
        for (let row = y; row < y + h; row++) for (let column = x; column < x + w; column++) {
            const cell = tile(column, row);
            const stack = client.data[cell];
            const wet = walls.has(cell) && !doors.has(cell) && Array.isArray(stack) && waterGround.has(stack[1]);
            const inRange = wet && [-2, -1, 1, 2].some(d => onBank(column + d, row) || onBank(column, row + d));
            if (server.fishingTiles[cell] && !inRange) invalid.push([column, row]);
            // Ripples and shoreline trims leave the float visible. A prop or canopy may obscure it.
            if (inRange && exposedWater(stack) && !server.fishingTiles[cell]) {
                missing.push([column, row]);
            }
        }
    }
    expect(invalid).toEqual([]);
    expect(missing).toEqual([]);
    for (const [x, y] of [[79, 121], [89, 127], [92, 127]]) { // planks, fern and tree
        expect(server.fishingTiles[tile(x, y)]).toBeUndefined();
    }
});

test('each waterside scene has the correct regional catch table away from piers', () => {
    const lakes = require('../../server/js/lakes');
    for (const [lake, cells] of [
        ['burrwoodBrook', [[54, 35], [125, 30], [77, 123], [144, 95], [27, 557]]],
        ['burrwoodReeds', [[24, 107], [132, 393], [91, 539]]],
        ['burrwoodSpring', [[54, 390], [148, 546]]]
    ]) {
        expect(lakes[lake].fish).toBeDefined();
        for (const [x, y] of cells) expect(server.fishingTiles[tile(x, y)]).toBe(lake);
    }
});

test('Burrwood has matching game exports and one walkable round trip from Main', () => {
    const script = fs.readFileSync(path.resolve(__dirname, '../../client/maps/world_client_burrwood.js'), 'utf8');
    expect(JSON.parse(script.replace(/^var mapData = /, '').replace(/;\s*$/, ''))).toEqual(client);
    for (const key of ['width', 'height', 'scenes', 'collisions', 'baseFishingTiles', 'fishingTiles', 'fishingAreas']) {
        expect(client[key]).toEqual(server[key]);
    }
    const checkpointGeometry = map => map.checkpoints.map(({id, x, y, w, h}) => ({id, x, y, w, h}));
    expect(checkpointGeometry(client)).toEqual(checkpointGeometry(server));
    expect(server.checkpoints.filter(c => c.s)).toMatchObject([{x: 86, y: 120}]);
    const destinations = m => m.doors.map(({objectId, name, ...door}) => door);
    expect(destinations(client)).toEqual(destinations(server));
    const mainClient = require('../../client/maps/world_client_main.json');
    const entrances = map => destinations(map).filter(d => d.tmap === 'burrwood' || (d.tmap === 'oa' && d.y === 198));
    expect(entrances(mainClient)).toEqual(entrances(main));
    const gates = entrances(main);
    expect(gates).toHaveLength(3);
    expect(gates).toEqual(expect.arrayContaining([
        {tmap: 'burrwood', x: 38, y: 213, p: 1, tx: 86, ty: 121, to: 'u'},
        {tmap: 'oa', x: 33, y: 198, p: 0, tx: 71, ty: 371, to: 'd'},
        {tmap: 'oa', x: 30, y: 198, p: 0, tx: 155, ty: 33, to: 'u'}
    ]));
    expect(destinations(server).filter(d => d.tmap)).toEqual([
        {tmap: 'main', x: 86, y: 134, p: 1, tx: 38, ty: 214, to: 'd'}
    ]);
    for (const map of [main, mainClient]) {
        const blocked = new Set(map.collisions);
        for (const {x, y} of gates) {
            expect(map.doors.filter(d => d.x === x && d.y === y)).toHaveLength(1);
            expect(blocked.has(y * map.width + x)).toBe(false);
            expect(blocked.has((y + 1) * map.width + x)).toBe(false);
        }
        // Keep the entire old gate footprint free on the road to the bridge.
        for (let y = 197; y <= 199; y++) for (let x = 45; x <= 47; x++) {
            expect(blocked.has(y * map.width + x)).toBe(false);
            expect(map.doors.some(d => d.x === x && d.y === y)).toBe(false);
        }
    }
    expect(doors.size).toBe(server.doors.length);
    for (const [cell, door] of doors) {
        expect(walls.has(cell)).toBe(false);
        if (!door.tmap) expect(walls.has(tile(door.tx, door.ty))).toBe(false);
    }
});

test('the town portals leave the villagers’ routes and scheduled stops walkable', () => {
    const blocked = new Set(main.collisions);
    const gates = main.doors.filter(d => d.tmap === 'burrwood' || d.tmap === 'oa');
    for (const npc of require('../../server/npc-behaviors/main.json').npcs) {
        const scheduled = (npc.schedule?.phases || []).flatMap(phase => phase.route || []);
        const stops = [npc.origin, ...npc.route, ...scheduled];
        expect(stops.filter(({x, y}) => blocked.has(y * main.width + x) ||
            gates.some(gate => gate.x === x && gate.y === y))).toEqual([]);
    }
});

test('each chapter opens on foot, including shortcuts, without bypassing the next gate', () => {
    const visited = chapters.map((_, n) => explore(chapters.slice(0, n)));
    const all = explore(chapters);
    visited.push(all);
    const stage = cell => visited.findIndex(reachable => reachable.has(cell));
    const residents = Object.fromEntries(Object.entries(server.staticEntities).map(([index, id]) => [id, stage(Number(index))]));
    expect(residents).toEqual({
        burrwood_mallow: 0, burrwood_pike: 0, burrwood_zip: 0, burrwood_burr: 0, burrwood_brisk: 0,
        burrwood_rye: 0, burrwood_sorrel: 0, burrwood_sedge: 1, burrwood_tock: 1, burrwood_cob: 1,
        burrwood_quill: 1, burrwood_loam: 2, burrwood_pea: 2, burrwood_reed: 2,
        burrwood_rudder: 3, burrwood_minnow: 3,
        burrwood_pip: 0, burrwood_dimple: 0, burrwood_thimble: 0
    });
    expect(stage(tile(86, 134))).toBe(0);
    const withFlight = explore([...chapters, 'BURR_FLIGHT']);
    expect([...doors.keys()].filter(cell => !withFlight.has(cell))).toEqual([]);
    expect(server.staticChests.filter(c => !withFlight.has(tile(c.x, c.y)))).toEqual([]);
    for (const {origin, route} of require('../npcs/burrwood.json').npcs) {
        for (const {x, y} of [origin, ...route]) expect(all.has(tile(x, y))).toBe(true);
    }
    const interactions = require('../tiles/burrwood.json');
    for (const {x, y, action} of interactions.placements) {
        expect(withFlight.has(tile(x, y))).toBe(true);
        expect(doors.has(tile(x, y))).toBe(false);
        expect(interactions.actions[action]).toBeDefined();
    }
    expect(server.fishingAreas).toHaveLength(7);
    for (const area of server.fishingAreas) {
        const firstStage = area.y < 360 || area.y >= 500 ? 0 : area.x < 104 ? 3 : 4;
        for (let x = area.x; x < area.x + area.width; x++) {
            expect(stage(tile(x, area.y - 1))).toBe(firstStage);
            expect(walls.has(tile(x, area.y))).toBe(true);
            expect(server.fishingTiles[tile(x, area.y)]).toBe(fishing.id(area));
        }
    }
    fishing.validate(server.fishingAreas, server);
    expect(fishing.apply(server).fishingTiles).toEqual(server.fishingTiles);
});

test('the flight opens only the roost and has a walkable return independent of the postal mystery', () => {
    const [launch] = server.doors.filter(d => d.tquest === 'BURR_FLIGHT');
    const roost = tile(launch.tx, launch.ty);
    const before = explore([]);
    const flight = explore(['BURR_FLIGHT']);
    expect(before.has(tile(launch.x, launch.y))).toBe(true);
    expect(explore(chapters).has(roost)).toBe(false);
    expect(flight.has(roost)).toBe(true);
    expect(flight.has(tile(28, 439))).toBe(false);
    const [basket] = server.doors.filter(d => d.y >= 576);
    expect(flight.has(tile(basket.x, basket.y))).toBe(true);
    expect(before.has(tile(basket.tx, basket.ty))).toBe(true);
    const {actions, placements} = require('../tiles/burrwood.json');
    const tests = placements.filter(p => p.action === 'burrDraft');
    expect(tests).toHaveLength(1);
    expect(before.has(tile(tests[0].x, tests[0].y))).toBe(true);
    expect(actions.burrDraft.repeat).toBe('immediate');
});

test('Burrwood shortcuts open after their quests without trapping players on the far side', () => {
    const shortcuts = [
        ['BURR_PIE', 32, 43, 142, 437],
        ['BURR_PIE', 142, 436, 32, 44],
        ['BURR_BOOT', 34, 446, 144, 236],
        ['BURR_SHIFT', 65, 321, 140, 348],
        ['BURR_SHIFT', 140, 347, 65, 322],
        ['BURR_STAMP', 87, 444, 137, 379]
    ];
    const jobs = require('../quests/burrwood.json').quests.map(q => q.id);
    // All destinations can also be reached by the long path before any shortcut is earned.
    const mainPath = explore(chapters);
    for (const [tquest, x, y, tx, ty] of shortcuts) {
        expect(jobs).toContain(tquest);
        expect(server.doors.filter(d => d.x === x && d.y === y)).toMatchObject([{tquest, tx, ty}]);
        expect(mainPath.has(tile(x, y))).toBe(true);
        expect(mainPath.has(tile(tx, ty))).toBe(true);
        expect(doors.has(tile(tx, ty))).toBe(false);
    }
    const spring = explore(chapters.slice(0, 3));
    expect(spring.has(tile(83, 391))).toBe(true);
    expect(spring.has(tile(138, 380))).toBe(false);
    expect(mainPath.has(tile(138, 380))).toBe(true);
    expect(require('../tiles/burrwood.json').actions.burrStamp.repeat).toBe('immediate');
});

test('both kinds of enemy have reachable camps before their quest turn-ins', () => {
    for (const [type, completed, amount] of [
        ['burrwood_crustthief', [], 3], ['burrwood_sumpbeetle', chapters.slice(0, 2), 2]
    ]) {
        const open = explore(completed);
        const camps = server.roamingAreas.filter(area => area.type === type && area.y < 500);
        expect(camps.reduce((sum, area) => sum + area.nb, 0)).toBeGreaterThanOrEqual(amount);
        for (const area of camps) {
            for (let x = area.x; x < area.x + area.width; x++) {
                for (let y = area.y; y < area.y + area.height; y++) expect(open.has(tile(x, y))).toBe(true);
            }
        }
    }
});

test('the mill wheel uses one world pixel per source pixel and clears the high layer', () => {
    const wheel = placedFx.find(fx => fx.id === 'wheel0');
    expect(wheel.scale).toBe(1);
    require('../../server/js/localfxassets').validateSprites(path.resolve(__dirname, '../..'), [wheel]);
    const cx = wheel.x + wheel.width / 2;
    const bottom = wheel.y + wheel.height / 2;
    const halfWidth = wheel.sprite.frameWidth / client.tilesize / 2;
    for (let x = Math.floor(cx - halfWidth); x < cx + halfWidth; x++) {
        for (let y = Math.floor(bottom - wheel.sprite.frameHeight / client.tilesize); y < bottom; y++) {
            const stack = [].concat(client.data[tile(x, y)]);
            expect(stack.filter(id => client.high.includes(id))).toEqual([]);
        }
    }
});

test('the changing forecast is the only source of sun shafts in Burrwood', () => {
    const {weather} = require('../worlds/burrwood.json');
    const renderer = require('../../client/js/weather-worker');
    let elapsed = 0;
    const phases = new Set();
    for (const phase of weather.sequence) {
        const t = (elapsed + phase.duration / 2) * 1000;
        const day = renderer.sample(weather, t, 1);
        expect(day.phase).toBe(phase.type);
        expect(day.sunrays > 0).toBe(phase.type === 'sunrays');
        expect(renderer.sample(weather, t, 0).sunrays).toBe(0);
        elapsed += phase.duration;
        phases.add(day.phase);
    }
    expect(phases).toEqual(new Set(['clear', 'rain', 'cloudy', 'sunrays', 'snow']));
    const layers = atmosphere.flatMap(entry => entry.parallax?.layers || []);
    expect(layers.some(layer => layer.image.endsWith('burrwood-rays.png'))).toBe(false);
});

test('the mill reflection crosses the ripples and bank trims without painting the dock or reeds', () => {
    const {Field, tile: size} = require('../../client/js/watersurfaces');
    const water = new Field(waterSurfaces, client);
    const wet = (x, y) => Boolean(water.sample((x + .5) * size, (y + .5) * size));
    for (let x = 22; x <= 26; x++) {
        for (let y = 118; y <= 120; y++) expect(wet(x, y)).toBe(true);
    }
    for (const [x, y] of [[18, 117], [21, 119], [24, 121], [26, 122]]) {
        expect(wet(x, y)).toBe(false);
    }
});
