global.Types = {};
const fs = require('fs');
const path = require('path');
const server = require('../../server/maps/world_server_burrwood.json');
const client = require('../../client/maps/world_client_burrwood.json');
const main = require('../../server/maps/world_server_main.json');
const fishing = require('../../server/js/fishingareas');
const {atmosphere, placedFx, waterSurfaces, ambientSounds, sequences} = require('../worlds/burrwood.json');
const {bodies} = require('./height_profiles/burrwood.json');
const {passages} = require('../../server/world-definitions/burrwood-passages');

const tile = (x, y) => y * server.width + x;
const walls = new Set(server.collisions);
const doors = new Map(server.doors.map(d => [tile(d.x, d.y), d]));
const [entry] = main.doors.filter(d => d.tmap === 'burrwood');
const millBarrels = ['millEmptyBarrel', 'millKnockingBarrel', 'millGinBarrel'];
const roomClues = {stars: 'lookStarRoom', inn: 'lookInnRoom'};
const roomGifts = {stars: 'starParcels', inn: 'foldedTowels'};
const roomActions = new Set(passages.flatMap(p => [p.entrance, roomClues[p.id], roomGifts[p.id], p.exit]));
const chapters = ['BURR_MAIL', 'BURR_SKY', 'BURR_LOCKS', 'BURR_RUN'];

function stamp(name) {
    const {bounds} = bodies.find(body => body.name === name);
    const [left, top, right, bottom] = bounds.map(pixel => pixel / client.tilesize);
    return Array.from({length: bottom - top}, (_, dy) =>
        Array.from({length: right - left}, (_, dx) => (top + dy) * client.tilesetColumns + left + dx + 1));
}

const crowns = Array.from({length: 12}, (_, i) => stamp(`Crown ${i + 1}`));
// Parallax oaks have scene-relative pixel anchors outside the Tiled tree layers.
const oaks = atmosphere.flatMap(({sceneId, parallax}) => (parallax?.placements || []).map(point => {
    const scene = client.scenes.find(s => String(s.id) === sceneId);
    return {x: scene.x + Math.floor(point.x / client.tilesize), y: scene.y + Math.floor(point.y / client.tilesize)};
}));
const underOak = (x, y) => oaks.some(oak => Math.abs(x - oak.x) <= 3 && y < oak.y && y >= oak.y - 7);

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
    const groves = atmosphere.filter(entry => entry.parallax?.placements?.length &&
        client.scenes.find(s => String(s.id) === entry.sceneId)?.weatherExposure === 'outdoor');
    expect(groves.length).toBeGreaterThan(0);
    for (const {sceneId, parallax} of groves) {
        const scene = client.scenes.find(s => String(s.id) === sceneId);
        const layers = parallax.layers.filter(layer => layer.placed);
        expect(layers.map(layer => layer.plane)).toEqual(['ground', 'entities', 'foreground', 'foreground']);
        expect(pairs.get(path.basename(layers[2].image))).toBe(path.basename(layers[3].image));
        for (const layer of layers) {
            const png = fs.readFileSync(path.join(__dirname, '../../client', layer.image));
            expect(!!layer.pixelSnap).toBe(layer.plane !== 'foreground');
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

test('River Road uses complete four-frame stamps with walk-behind tops and solid bases', () => {
    const first = 10369, stride = client.tilesetColumns;
    const starts = new Set(), fragments = new Map();
    client.data.forEach((stack, index) => {
        for (const id of [].concat(stack)) {
            if (id < first || id >= first + 12 * stride) continue;
            const dx = (id - first) % 8, dy = Math.floor((id - first) / stride) % 2;
            expect(dx).toBeLessThan(2);
            const start = id - dx - stride * dy;
            const origin = index - dx - client.width * dy;
            const afloat = start === 11025 || start === 11033;
            const animation = client.animated[start];
            expect(animation).toMatchObject({frames: 4, slideAmount: 32, d: expect.any(Number)});
            expect(client.animated[id]).toEqual(animation);
            expect(client.high.includes(id)).toBe(!afloat && dy === 0);
            expect(walls.has(index)).toBe(afloat || dy === 1);
            expect(client.collisions.includes(index)).toBe(walls.has(index));
            const key = start + ':' + origin;
            if (!fragments.has(key)) fragments.set(key, new Set());
            fragments.get(key).add(id);
            starts.add(start);
        }
    });
    expect(starts.size).toBe(48);
    for (const ids of fragments.values()) expect(ids.size).toBe(4);
});

test('public lore and area map prompts have reachable landings in front of their landmarks', () => {
    const doc = require('../tiles/burrwood.json');
    const builder = require('../../server/js/localtilebuilder');
    const open = explore([...chapters, 'BURR_FLIGHT']);
    const {authoringActions} = builder.applyMap({}, doc);
    const boards = [], stories = [];
    for (const {action, x, y} of doc.placements) {
        if (doc.actions[action].type !== 'inspect' || millBarrels.includes(action) || roomActions.has(action)) continue;
        if (doc.actions[action].view === 'stitch-in-time') continue;
        const prompt = authoringActions[x + '.' + y].inspection;
        expect(open.has(tile(x,y)) && !doors.has(tile(x,y))).toBe(true);
        expect(client.collisions).not.toContain(tile(x,y));
        if (action === 'raceWalnutBoats') {
            expect(prompt).toMatchObject({name: 'Race the walnut boats', readingTitle: 'The Entire Fleet'});
            expect(open.has(tile(x, y + 1)) && !doors.has(tile(x, y + 1))).toBe(true);
            continue;
        }
        if (prompt.view === 'map') {
            boards.push([x,y]);
            expect(walls.has(tile(x, y - 1))).toBe(true);
            expect([].concat(client.data[tile(x, y - 1)])).toContain(stamp('You are here')[2][1]);
        } else if (action === 'lookMorelPot') {
            expect(prompt).toMatchObject({name: 'Cook or brew potions', readingTitle: 'Morel’s Midnight Kitchen'});
        } else if (prompt.view === 'quartz-choir') {
            expect(prompt.name).toMatch(/^Play the \w+ crystal$/);
        } else stories.push(prompt.message);
    }
    expect(boards).toHaveLength(8);
    expect(new Set(stories).size).toBe(66);
});

test('all twelve mailbags and the hollow tree have clear public sites after the river story', () => {
    const {bags, tree} = require('../../server/world-definitions/burrwood-courier-sites');
    const {placements} = require('../tiles/burrwood.json');
    const {npcs} = require('../npcs/burrwood.json');
    const closed = new Set([...walls, ...client.collisions, ...client.blocking]);
    for (const [index, door] of doors) if (door.tcollection) closed.add(index);
    const open = explore([...chapters, 'BURR_STAMP'], closed);
    const occupied = new Set([...doors.keys(), ...Object.keys(server.staticEntities).map(Number)]);
    for (const {origin, route} of npcs) {
        for (const {x, y} of [origin, ...route || []]) occupied.add(tile(x, y));
    }
    for (const {x, y, width, height} of placements) {
        for (let dx = 0; dx < width; dx++) for (let dy = 0; dy < height; dy++) occupied.add(tile(x + dx, y + dy));
    }
    function expectClear(x, y) {
        const index = tile(x, y);
        expect(open.has(index)).toBe(true);
        expect(server.fishingTiles[index]).toBeUndefined();
        expect([].concat(client.data[index]).some(id => client.high.includes(id))).toBe(false);
        expect(underOak(x, y)).toBe(false);
    }
    expect(bags).toHaveLength(12);
    expect(new Set(bags.map(bag => bag.place)).size).toBe(12);
    for (const {x, y, place} of [...bags, tree]) {
        const scene = server.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
        expect(scene.name.split(' · ')[0]).toBe(place);
        expectClear(x, y);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            expect(occupied.has(tile(x + dx, y + dy))).toBe(false);
        }
    }
    // Keep all 80×96 pixels of the office and the approach row on grass.
    // Burrwood's three grass palettes precede the footpaths at GID 22.
    for (let x = tree.x - 2; x <= tree.x + 2; x++) for (let y = tree.y - 5; y <= tree.y + 1; y++) {
        expectClear(x, y);
        expect(occupied.has(tile(x, y))).toBe(false);
        expect(terrain(client.data[tile(x, y)])).toBeLessThan(22);
    }
});

test('Morel’s cauldron, inn counter and clubhouse use reachable landings in front of the mapped fixtures', () => {
    const builder = require('../../server/js/localtilebuilder');
    const doc = builder.validate(require('../tiles/burrwood.json'), client);
    const {authoringActions} = builder.applyMap({}, doc);
    const closed = new Set(walls);
    for (const [index, door] of doors) if (door.tcollection) closed.add(index);
    const publicRoute = explore([], closed);
    const withAccess = explore(chapters);
    const rows = doc.placements.filter(p => p.action === 'lookMorelPot');
    expect(rows).toHaveLength(4);
    for (const [x, y, width, name, left, accessible] of [
        [145, 279, 1, 'Pressure gauge', 144, false],
        [148, 480, 3, 'Soup counter', 148, true],
        [66, 759, 2, 'Tea Tray', 65, false],
        [68, 755, 2, 'Long Table Herbs', 66, false]
    ]) {
        expect(rows).toContainEqual({action: 'lookMorelPot', x, y, width, height: 1});
        for (let i = x; i < x + width; i++) {
            const index = tile(i, y), counter = tile(i, y - 1);
            expect(publicRoute.has(index)).toBe(accessible);
            expect(withAccess.has(index)).toBe(true);
            expect(walls.has(index) || doors.has(index) || client.collisions.includes(index)).toBe(false);
            expect(walls.has(counter) && client.collisions.includes(counter)).toBe(true);
            expect([].concat(client.data[counter])).toContain(stamp(name).at(-1)[i - left]);
            expect(authoringActions[i + '.' + y].action).toBe('lookMorelPot');
        }
    }
    expect(authoringActions['133.479'].action).toBe('lookSoup');
    for (const x of [126, 127, 128]) expect(authoringActions[x + '.135']).toBeUndefined();
});

test('the millrace has two whole lamps and three barrels along the left wall', () => {
    for (const left of [46, 53]) {
        for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 2; dx++) {
            const cell = tile(left + dx, 470 + dy);
            expect([].concat(client.data[cell])).toContain(3710 + dy * client.tilesetColumns + dx);
            if (dy === 2) expect(walls.has(cell)).toBe(true);
        }
    }
    const builder = require('../../server/js/localtilebuilder');
    const doc = require('../tiles/burrwood.json');
    const {authoringActions} = builder.applyMap({}, builder.validate(doc, client));
    expect(authoringActions['50.474']).toBeUndefined();
    expect([].concat(client.data[tile(50, 474)])).not.toContain(2536);
    expect(doc.placements.filter(p => millBarrels.includes(p.action))).toEqual(
        millBarrels.map((action, i) => ({action, x: 48, y: 475 + 4 * i, width: 1, height: 1})));
    for (const [index, y] of [475, 479, 483].entries()) {
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
            const cell = tile(46 + dx, y - 1 + dy);
            expect([].concat(client.data[cell])).toContain(9637 + 2 * index + dy * client.tilesetColumns + dx);
            expect(walls.has(cell)).toBe(true);
        }
    }
    // The old gear piles reached into the aisle. Walking north from the ladder must work on both maps.
    const clientWalls = new Set(client.collisions);
    for (let y = 474; y <= 485; y++) {
        for (const x of [48, 49, 50]) {
            expect([walls.has(tile(x, y)), clientWalls.has(tile(x, y))]).toEqual([false, false]);
        }
    }
    expect(authoringActions['48.475'].inspection.message).toMatch(/^Empty/);
    expect(authoringActions['48.479'].inspection.message).toContain('You owe me one');
    const barrel = doc.actions.millGinBarrel;
    expect(barrel).toMatchObject({scope: 'player', repeat: 'once', interaction: {readable: true}, initialTile: 0});
    expect(barrel.stages[0].message).toContain('paper boat');
    expect(builder.collectible(barrel)).toBe(false);
});

test('Mothkin’s public thread rack and the Long Table basket both open the same puzzle', () => {
    const doc = require('../tiles/burrwood.json');
    const builder = require('../../server/js/localtilebuilder');
    const {authoringActions} = builder.applyMap({}, builder.validate(doc, client));
    const stations = doc.placements.filter(p => p.action === 'stitchShawl');
    const accessible = explore([]);
    const expected = [
        ['Thread rack', 49, 546, 3, 0, -1],
        ['Long Table Knitting', 32, 768, 3, 1, -1],
        ['Long Table Knitting', 31, 766, 4, 0, 1]
    ];
    expect(stations).toHaveLength(expected.length);
    for (const [name, x, y, width, offset, dy] of expected) {
        expect(stations).toContainEqual(expect.objectContaining({x, y, width, height: 1}));
        const base = stamp(name).at(-1);
        for (let dx = 0; dx < width; dx++) {
            const index = tile(x + dx, y);
            expect([].concat(client.data[index + dy * client.width])).toContain(base[offset + dx]);
            expect(walls.has(index) || doors.has(index) || client.collisions.includes(index)).toBe(false);
            expect(accessible.has(index)).toBe(true);
            expect(authoringActions[(x + dx) + '.' + y].inspection.view).toBe('stitch-in-time');
        }
    }
});

test('Rye’s tin and both table pies share the game and the original family story', () => {
    const doc = require('../tiles/burrwood.json');
    const builder = require('../../server/js/localtilebuilder');
    const {authoringActions} = builder.applyMap({}, builder.validate(doc, client));
    for (const key of ['147.439', '133.442', '134.442', '135.442', '136.442']) {
        expect(authoringActions[key].inspection).toMatchObject({
            view: 'rye-pie', readingTitle: 'A family measure', message: expect.stringContaining('pawprint')
        });
    }
});

test('the east kitchen and dining table pies are reachable from both sides of the furniture', () => {
    const builder = require('../../server/js/localtilebuilder');
    const doc = builder.validate(require('../tiles/burrwood.json'), client);
    const {authoringActions} = builder.applyMap({}, doc);
    const accessible = explore([]);
    const table = stamp('Long Table Table');
    const edges = doc.placements.filter(p => p.action === 'lookPieTin' && p.y >= 740);
    expect(edges).toHaveLength(4);
    const pies = stamp('Berry Pies').at(-1);
    for (const y of [753, 755]) {
        expect(edges).toContainEqual(expect.objectContaining({x: 62, y, width: 4, height: 1}));
        for (let x = 62; x <= 65; x++) {
            const index = tile(x, y);
            expect([].concat(client.data[tile(x, 754)])).toContain(pies[x - 62]);
            expect(accessible.has(index)).toBe(true);
            expect(walls.has(index) || doors.has(index) || client.collisions.includes(index)).toBe(false);
            expect(authoringActions[x + '.' + y].inspection.view).toBe('rye-pie');
        }
    }
    for (const y of [757, 761]) {
        expect(edges).toContainEqual(expect.objectContaining({x: 35, y, width: 3, height: 1}));
        for (let x = 35; x <= 37; x++) {
            const index = tile(x, y);
            expect(accessible.has(index)).toBe(true);
            expect(walls.has(index) || doors.has(index) || client.collisions.includes(index)).toBe(false);
            expect(authoringActions[x + '.' + y].inspection.view).toBe('rye-pie');
        }
    }
    for (const y of [758, 759, 760]) {
        for (let x = 35; x <= 37; x++) {
            const index = tile(x, y);
            expect([].concat(client.data[index])).toContain(table[y - 757][x - 34]);
            expect(walls.has(index) && client.collisions.includes(index)).toBe(true);
        }
    }
});

test('every writing desk has its own note within reach directly in front of the chart', () => {
    const doc = require('../tiles/burrwood.json');
    const {authoringActions} = require('../../server/js/localtilebuilder').applyMap({}, doc);
    const chart = stamp('table')[0][0];
    const notes = [];
    client.data.forEach((stack, index) => {
        if (![].concat(stack).includes(chart)) return;
        const x = index % client.width + 1, y = Math.floor(index / client.width) + 3;
        const note = authoringActions[x + '.' + y]?.inspection;
        expect(note?.message).toBeTruthy();
        notes.push(note.message);
    });
    expect(notes).toHaveLength(12);
    expect(new Set(notes).size).toBe(notes.length);
});

test.each(passages)('$id opens only by inspection and has a walkable clue and exit', route => {
    const {placements, actions} = require('../tiles/burrwood.json');
    const village = explore([]);
    const scene = server.scenes.find(s => s.id === route.scene);
    const prompt = (action, type = 'inspect') => {
        const found = placements.filter(p => p.action === action);
        expect(found).toHaveLength(1);
        const [p] = found;
        expect(actions[action].type).toBe(type);
        expect(placements.filter(other => other.x === p.x && other.y === p.y)).toHaveLength(1);
        expect(doors.has(tile(p.x, p.y))).toBe(false);
        return p;
    };
    const entrance = prompt(route.entrance);
    expect(village.has(tile(entrance.x, entrance.y))).toBe(true);
    const closed = new Set([...walls, ...server.doors.filter(d => d.tcollection).map(d => tile(d.x, d.y))]);
    expect(explore([], closed).has(tile(entrance.x, entrance.y))).toBe(!route.private);
    const inside = explore([], walls, route.arrival);
    const gift = prompt(roomGifts[route.id], 'sequence');
    expect(gift).toMatchObject({width: 1, height: 1});
    for (let x = gift.x - 1; x <= gift.x + 1; x++) {
        for (let y = gift.y - 1; y <= gift.y + 1; y++) expect(inBounds(scene, x, y)).toBe(true);
    }
    for (const {x, y} of [route.arrival, prompt(roomClues[route.id]), gift, prompt(route.exit)]) {
        expect(server.scenes.filter(s => inBounds(s, x, y))).toEqual([scene]);
        expect(walls.has(tile(x, y)) || doors.has(tile(x, y))).toBe(false);
        expect(inside.has(tile(x, y))).toBe(true);
    }
    const floor = [];
    for (let y = scene.y; y < scene.y + scene.h; y++) {
        for (let x = scene.x; x < scene.x + scene.w; x++) {
            if (!walls.has(tile(x, y))) floor.push(tile(x, y));
        }
    }
    expect(inside).toEqual(new Set(floor));
    expect(floor.some(cell => village.has(cell))).toBe(false);
});

test('interior furniture leaves every ordinary room reachable from the village', () => {
    const reachable = explore([...chapters, 'BURR_FLIGHT', 'BURR_MILL']);
    const rooms = server.scenes.filter(s => s.y >= 420 && s.y < 500 && !passages.some(p => p.scene === s.id));
    expect(rooms).toHaveLength(6);
    const isolated = [];
    for (const room of rooms) {
        for (let y = room.y; y < room.y + room.h; y++) {
            for (let x = room.x; x < room.x + room.w; x++) {
                const cell = tile(x, y);
                if (!walls.has(cell) && !reachable.has(cell)) isolated.push({room: room.name, x, y});
            }
        }
    }
    expect(isolated).toEqual([]);
});

test('the passage between the roost and its striped balloon stays open', () => {
    for (const [x, y] of [[96,594],[96,595],[96,596],[96,597],[96,598],[96,599],[95,599],[94,599],[93,599]]) {
        expect([walls.has(tile(x, y)), client.collisions.includes(tile(x, y))]).toEqual([false, false]);
        expect(doors.has(tile(x, y))).toBe(false);
    }
    expect(walls.has(tile(97, 598))).toBe(true);
});

test('the roost has sky below its banks and retains a walkable stair landing', () => {
    const {y, h} = client.scenes.find(scene => scene.name === 'The Upside Down');
    expect(client.data.slice(tile(0, y), tile(0, y + h)).flat()).not.toContain(1697);
    expect(client.data[tile(99, 600)]).toContain(1695);
    expect(walls.has(tile(99, 600))).toBe(false);
});

test('all seven piers have animated water up to the dry planks, without a permanent float', () => {
    const {Field, tile: size} = require('../../client/js/watersurfaces');
    const water = new Field(waterSurfaces, client);
    for (const {x, y, width, height} of client.fishingAreas.filter(area => area.scope === 'area')) {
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

test('each pier has a complete, walkable deck with the posts at its outer corners', () => {
    for (const {x, y, width} of client.fishingAreas.filter(area => area.scope === 'area')) {
        // The Spray pier has one extra plank beside the casting area.
        const columns = x === 133 && y === 550 ? [0, 1, 1, 2, 3] : [0, 1, 2, 3];
        expect(columns.length).toBeGreaterThanOrEqual(width);
        for (const [dx, column] of columns.entries()) {
            for (const dy of [0, 1]) {
                const cell = tile(x + dx, y - 2 + dy);
                const plank = 2016 + dy * client.tilesetColumns + column;
                expect([].concat(client.data[cell])).toContain(plank);
                expect(walls.has(cell) || client.collisions.includes(cell)).toBe(false);
            }
        }
    }
});

test('the Sundew bridge joins both paths on dry, walkable planks and casts a continuous shadow', () => {
    const {Field} = require('../../client/js/watersurfaces');
    const water = new Field(waterSurfaces, client);
    for (const [x, y, plank] of [
        [88, 550, 11176], [89, 550, 11177],
        [88, 551, 11240], [89, 551, 11241], [90, 551, 11242],
        [90, 559, 11754], [91, 559, 11755], [90, 560, 11818], [91, 560, 11819],
    ]) {
        const cell = tile(x, y);
        expect(client.data[cell]).toContain(plank);
        expect(walls.has(cell) || client.collisions.includes(cell)).toBe(false);
        expect(water.sample(x * 16 + 8, y * 16 + 8)).toBeNull();
    }
    for (let y = 551; y <= 557; y++) {
        for (let x = 88; x <= 90; x++) {
            expect(walls.has(tile(x, y)) || client.collisions.includes(tile(x, y))).toBe(false);
            expect(water.sample(x * 16 + 8, y * 16 + 8)).toBeNull();
        }
        for (const [x, shadows] of [[87, [9570, 9588]], [91, [9576, 9589]]]) {
            const layers = [].concat(client.data[tile(x, y)]);
            expect(layers.filter(gid => shadows.includes(gid))).toHaveLength(1);
            // The lily at the southeast end remains in front of the shadow.
            if (x === 91 && y === 557) expect(layers.at(-1)).toBe(1900);
            else expect(water.sample(x * 16 + 8, y * 16 + 8)).toBeTruthy();
        }
    }
});

test('straight timber edges do not run through the middle of adjoining planks', () => {
    const plank = id => id >= 92 && id <= 98;
    const directions = [[1, -client.width], [2, 1], [4, client.width], [8, -1]];
    const seams = [];
    client.data.forEach((value, cell) => {
        if (!Array.isArray(value) || !value.some(plank)) return;
        // Wet and dry trim use the same four-bit edge mask.
        for (const first of [9441, 9505]) {
            const edge = value.find(id => id >= first && id < first + 15);
            if (!edge) continue;
            const mask = edge - first + 1;
            for (const [bit, offset] of directions) {
                if ((mask & bit) && [].concat(client.data[cell + offset]).some(plank)) {
                    seams.push({cell, edge, offset});
                }
            }
        }
    });
    expect(seams).toEqual([]);
});

test('boardwalk posts sit on a single timber edge and stay clear of both hatch lids', () => {
    const posts = [9460, 9461, 9524, 9525];
    const isEdge = id => (id >= 9441 && id <= 9459) || (id >= 9505 && id <= 9523) || (id >= 10311 && id <= 10325);
    const lids = [9462, 9463, 9464];
    const invalid = [];
    client.data.forEach((value, cell) => {
        if (!Array.isArray(value) || !value.some(id => id >= 92 && id <= 98)) return;
        const count = value.filter(id => posts.includes(id)).length;
        const oldRail = value.some(id => id >= 1675 && id <= 1678);
        if (oldRail || count > 1 || (count && (value.filter(isEdge).length !== 1 || value.some(id => lids.includes(id))))) {
            invalid.push({cell, value});
        }
    });
    expect(invalid).toEqual([]);
});

test('outdoor scenes follow the Main clock with slightly darker wooded nights', () => {
    const clock = require('../../client/js/worldtime-worker');
    const daylight = require('../worlds/main.json').atmosphere.find(scene => scene.cycle && scene.dayNight);
    const lightAt = (config, hour) => clock.atmosphereLight(config, clock.previewTime(null, 0, hour));
    for (const scene of client.scenes) {
        const config = atmosphere.find(entry => entry.sceneId === String(scene.id));
        if (scene.weatherExposure === 'outdoor') {
            expect(lightAt(config, 12)).toEqual(lightAt(daylight, 12));
            for (const hour of [0, 6, 18, 22]) {
                const actual = lightAt(config, hour);
                const reference = lightAt(daylight, hour);
                expect(actual).toMatchObject({daylight: reference.daylight, color: reference.color});
                expect(actual.darkness).toBeGreaterThanOrEqual(reference.darkness - Number.EPSILON);
                expect(actual.darkness - reference.darkness).toBeLessThan(0.05);
            }
        } else {
            expect(lightAt(config, 0)).toEqual(lightAt(config, 12));
        }
    }
});

test('road lanterns cast warm light above solid posts, leaving the central path open', () => {
    const art = stamp('Oak road lantern');
    const post = art[3][0];
    const lantern = art[1][1];
    const contains = (cell, id) => [cell].flat().includes(id);
    const bases = client.data.flatMap((cell, index) => contains(cell, post) ? [index] : []);
    const forest = bases.filter(index => index < tile(0, 80));
    expect(forest.filter(index => index % client.width < 86)).toHaveLength(6);
    expect(forest.filter(index => index % client.width >= 86)).toHaveLength(6);
    expect(bases.length - forest.length).toBe(12);
    for (let x = 33; x <= 155; x++) expect(walls.has(tile(x, 118))).toBe(false);
    expect(client.lightTiles[lantern].color).toEqual({r: 255, g: 182, b: 89});
    for (const index of bases) {
        expect(walls.has(index)).toBe(true);
        expect(client.data[index][0]).toBeLessThanOrEqual(20); // Grass tiles in the Burrwood atlas.
        expect(contains(client.data[index - 2 * client.width + 1], lantern)).toBe(true);
    }
});

test('Burrwood NPCs have directional idle and walk frames at every game scale', () => {
    const registry = require('../../shared/js/mapmakerentities.json');
    const npcs = registry.filter(entity => entity.type === 'npc' && entity.id.startsWith('burrwood_'));
    const placed = Object.values(server.staticEntities).filter(id => id.startsWith('burrwood_'));
    expect(new Set(npcs.map(npc => npc.id))).toEqual(new Set(placed));

    const rows = ['idle_down', 'idle_up', 'idle_right', 'walk_down', 'walk_up', 'walk_right'];
    const portraits = require('../quests/burrwood.json').quests.find(q => q.id === 'BURR_PHOTOS').objectives;
    for (const {id, kind, sprite} of npcs) {
        const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../../client/sprites', id + '.json'), 'utf8'));
        expect(manifest).toEqual(sprite);
        const expected = Object.fromEntries(rows.map((name, row) => [name, {row, length: 4}]));
        if (portraits.some(o => o.target === 'npc:' + kind)) {
            const source = fs.readFileSync(path.join(__dirname, '../../art/burrwood', id.slice('burrwood_'.length) + '.pxa'), 'utf8');
            const idle = source.split(/^ANIM idle_down /m)[1].split(/^ANIM /m)[0];
            expected.idle_down.speed = [...idle.matchAll(/^FRAME \S+ (\d+)/gm)].map(([, ms]) => Number(ms));
            expect(expected.idle_down.speed).toHaveLength(expected.idle_down.length);
        }
        rows.forEach(name => expect(sprite.animations[name]).toEqual(expected[name]));
        const animations = Object.values(sprite.animations);
        for (const scale of [1, 2, 3]) {
            const sheet = fs.readFileSync(path.join(__dirname, '../../client/img', String(scale), id + '.png'));
            expect(sheet.readUInt32BE(16)).toBe(sprite.width * scale * Math.max(...animations.map(a => a.length)));
            expect(sheet.readUInt32BE(20)).toBe(sprite.height * scale * (1 + Math.max(...animations.map(a => a.row))));
        }
    }
});

test('Pike’s waypoints use the workbench rows and frame durations from his editable sprite', () => {
    const pike = require('../npcs/burrwood.json').npcs.find(npc => npc.key === 'burrwood-pike');
    const {animations} = require('../../client/sprites/burrwood_pike.json');
    const source = fs.readFileSync(path.join(__dirname, '../../art/burrwood/pike.pxa'), 'utf8');
    const rows = source.split(/^ANIM /m).slice(1);
    for (const {idleAnimation} of pike.route) {
        const {row, length, speed, holdOnReducedMotion} = animations[idleAnimation];
        expect('idle_' + rows[row].split(' ')[0]).toBe(idleAnimation);
        const timings = [...rows[row].matchAll(/^FRAME \S+ (\d+)/gm)].map(match => Number(match[1]));
        expect(length).toBe(timings.length);
        expect(speed).toEqual(timings);
        expect(holdOnReducedMotion).toBe(true);
    }
});

test('road lanterns keep villagers visible at their scheduled stops', () => {
    const lampTiles = new Set(stamp('Oak road lantern').flat());
    const residents = require('../../server/npc-behaviors/burrwood.json').npcs;
    for (const npc of residents) {
        const stops = [npc.origin, ...npc.schedule.phases.flatMap(phase => phase.route)];
        for (const {x, y} of stops) {
            const sprite = [client.data[tile(x, y)], client.data[tile(x, y - 1)]].flat();
            expect(sprite.filter(id => lampTiles.has(id))).toEqual([]);
        }
    }
});

const campfires = placedFx.filter(row => row.effect === 'fire/campfire');
const hearths = placedFx.filter(row => ['dry-sock-hearth', 'rye-bread-oven', 'long-table-fire'].includes(row.id));

test('Burrwood lights match the campfire placement and existing crystal crowns', () => {
    expect(campfires).toHaveLength(7);
    for (const fire of campfires) {
        expect(fire.hazard).toBeNull();
        expect(fire.y < 110 || fire.y > 125).toBe(true);
        expect(walls.has(tile(fire.x, fire.y))).toBe(false);
        expect(client.lights).toContainEqual(expect.objectContaining({
            x: (fire.x + .5) * 16, y: (fire.y + .5) * 16, animation: 'fire',
        }));
    }
    expect(client.lightTiles[2038].glow.glowColor).toEqual({r: 225, g: 150, b: 251});
    expect(client.lightTiles[2041].glow.glowColor).toEqual({r: 104, g: 239, b: 205});
});

test('crystal voices match the permanent outcrops and the shards that appear only at night', () => {
    const {sites} = require('../../shared/js/burrwood-crystals');
    const {gardens} = require('../../client/img/burrwood/light-nights/art.json');
    const anchors = new Map();
    client.data.forEach((stack, index) => {
        // The glow is on the crown, one tile above the middle of the outcrop.
        if ([].concat(stack).includes(2038)) anchors.set(index + client.width, {note: 0});
        if ([].concat(stack).includes(2041)) anchors.set(index + client.width, {note: 1});
    });
    const outcrops = new Set(anchors.keys());
    const colours = {shard: 0, crystal: 3, spinel: 4};
    for (const {scene, props} of gardens) for (const [key, x, y] of props) {
        if (!Object.hasOwn(colours, key)) continue;
        // Smaller shards painted over a 3x3 crystal share the larger stone's note.
        if ([-1, 0, 1].some(dx => [-1, 0, 1].some(dy => outcrops.has(tile(x + dx, y + dy))))) continue;
        const note = colours[key];
        anchors.set(tile(x, y), scene === 975 ? {note} : {note, nightOnly: true});
    }
    expect(sites).toHaveLength(anchors.size);
    expect(new Map(sites.map(({x, y, ...sound}) => [tile(x, y), sound]))).toEqual(anchors);
});

test('only the three complete cave outcrops in The Missing Chord have prompts and glints', () => {
    const {crystals, quests: [quest]} = require('../../server/world-definitions/burrwood-choir');
    const builder = require('../../server/js/localtilebuilder');
    const {authoringActions} = builder.applyMap({}, builder.validate(require('../tiles/burrwood.json'), client));
    const stations = [
        {action: 'singCopper', cave: 'Copperroot', x: 72, y: 635, colour: 'violet'},
        {action: 'singBasin', cave: 'Glowcap Basin', x: 147, y: 661, colour: 'teal'},
        {action: 'singQuartz', cave: 'Quartz Choir', x: 160, y: 720, colour: 'violet'}
    ];
    const prompts = Object.values(authoringActions).filter(entry => entry.inspection?.view === 'quartz-choir');
    expect(prompts).toHaveLength(stations.length);
    const calls = quest.objectives.filter(step => step.eventType === 'TILE_ACTION');
    expect(calls.map(step => step.target)).toEqual(stations.map(station => station.action));
    expect(crystals).toEqual(stations.map(({x, y}) => [x, y]));
    for (const {action, cave, x, y, colour} of stations) {
        expect(inBounds(server.scenes.find(scene => scene.name.startsWith(cave)), x, y)).toBe(true);
        expect(authoringActions[x + '.' + y]).toMatchObject({
            action, inspection: {view: 'quartz-choir', name: 'Play the ' + colour + ' crystal'}
        });
        // A plant on the approach can take the E prompt and cover the landing with its leaves.
        for (const [col, row] of [[x - 1, y], [x + 1, y], [x, y + 1]]) {
            expect(authoringActions[col + '.' + row]).toBeUndefined();
        }
        const topLeft = colour === 'violet' ? 2037 : 2040;
        for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) {
            const col = x - 1 + dx, row = y - 3 + dy;
            expect([].concat(client.data[tile(col, row)])).toContain(topLeft + dy * client.tilesetColumns + dx);
            expect(authoringActions[col + '.' + row]).toBeUndefined();
        }
    }
});

test('Zip and the crystal landings are public without story unlocks or raid clears', () => {
    const {crystals} = require('../../server/world-definitions/burrwood-choir');
    const zip = require('../npcs/burrwood.json').npcs.find(npc => npc.kind === 'burrwood_zip');
    // The approach can cross ordinary patrols. Keep each puzzle itself clear of every pack.
    const guards = server.roamingAreas.filter(pack => server.chestAreas.some(area => inBounds(area, pack.x, pack.y)));
    const closed = new Set([...avoidPatrols(guards, 3), ...client.collisions, ...client.blocking]);
    for (const [index, door] of doors) if (door.tcollection) closed.add(index);
    const open = explore([], closed);
    expect(open.has(tile(zip.origin.x, zip.origin.y))).toBe(true);
    const unsafe = avoidPatrols(server.roamingAreas, 2);
    for (const [x, y] of crystals) {
        const index = tile(x, y);
        expect(open.has(index)).toBe(true);
        expect(unsafe.has(index)).toBe(false);
        expect(server.doors.some(d => Math.abs(d.x - x) <= 1 && Math.abs(d.y - y) <= 1)).toBe(false);
        expect(underOak(x, y) || [].concat(client.data[index]).some(id => client.high.includes(id))).toBe(false);
    }
});

test('each indoor flame is decorative, visible and lit at its wick or firebox', () => {
    const {validate} = require('../../shared/js/placedfxconfig');
    expect(hearths).toHaveLength(3);
    require('../../server/js/localfxassets').validateSprites(path.resolve(__dirname, '../..'), hearths);
    for (const fire of hearths) {
        expect(fire.sprite).toMatchObject({renderAbove: true, frames: 30, fps: 15});
        expect(fire.sprite.image).toBe(hearths[0].sprite.image);
    }
    const flames = hearths.concat(placedFx.filter(row => row.effect === 'fire/candle' && ((row.y >= 420 && row.y < 500) || row.y >= 732)));
    validate(flames, client);
    const anchors = flames.map(row => ({
        effect: row.sprite ? row.id : row.effect,
        x: (row.x + row.width / 2) * client.tilesize,
        y: (row.y + row.height / 2) * client.tilesize,
    }));
    // Native-pixel offsets from the top left of each furniture stamp.
    const expected = [];
    for (const [name, candles, fire] of [
        ['Sock Hearth', [[16, 24], [64, 24]], ['dry-sock-hearth', 40, 72]],
        ['Rye Oven', [], ['rye-bread-oven', 32, 64]],
        ['Millwright', [[40, 56]]],
        ['Books', [[16, 16]]],
    ]) {
        const first = stamp(name)[0][0];
        client.data.forEach((stack, index) => {
            if (![].concat(stack).includes(first)) return;
            const x = index % client.width * client.tilesize;
            const y = Math.floor(index / client.width) * client.tilesize;
            for (const [dx, dy] of candles) expected.push({effect: 'fire/candle', x: x + dx, y: y + dy});
            if (fire) expected.push({effect: y >= 732 * client.tilesize ? 'long-table-fire' : fire[0], x: x + fire[1], y: y + fire[2]});
        });
    }
    expect(expected).toHaveLength(13);
    expect(anchors).toHaveLength(expected.length);
    expect(anchors).toEqual(expect.arrayContaining(expected));
    expect(flames.every(row => row.hazard === null)).toBe(true);
    for (const {x, y} of anchors) {
        const lightY = y - 12;
        const lights = client.lights.filter(light => light.x === x && light.y === lightY && light.animation === 'fire');
        expect(lights).toHaveLength(1);
        expect(lights[0].intensity).toBeGreaterThan(0);
        expect(lights[0].glowIntensity).toBeGreaterThan(0);
        const stack = client.data[tile(Math.floor(x / client.tilesize), Math.floor(lightY / client.tilesize))];
        expect([].concat(stack).filter(id => client.high.includes(id))).toEqual([]);
    }
});

test('Burrwood scenes, locations and story cues use dedicated audio', () => {
    const root = path.resolve(__dirname, '../../client/audio');
    const tracks = new Set(atmosphere.map(scene => scene.music));
    const {music} = require('../../server/js/localzonebuilder').catalog(path.resolve(__dirname, '../..'));
    expect(atmosphere.map(row => row.sceneId).sort()).toEqual(client.scenes.map(scene => String(scene.id)).sort());
    expect(music.map(track => track.id)).toEqual(expect.arrayContaining([...tracks]));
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
    for (const {preset} of ambientSounds) expect(preset).toMatch(/^upload:burrwood-/);
    require('../../client/js/ambientconfig').validate(ambientSounds, client);
    require('../../server/js/localambientassets').validateReferences(path.resolve(__dirname, '../..'), ambientSounds);
});

test('every Burrwood scene has local ambience and each visible fire has a matching source', () => {
    const silent = client.scenes.filter(s => !ambientSounds.some(({x, y, volume}) =>
        volume > 0 && x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h));
    expect(silent.map(s => s.name)).toEqual([]);

    for (const {x, y} of [...campfires, ...hearths]) {
        expect(ambientSounds.filter(sound => sound.x === x && sound.y === y)).toEqual([
            expect.objectContaining({preset: expect.stringMatching(/^upload:burrwood-wood-embers--/)})
        ]);
    }
});

function explore(completed, blocked = walls, start = {x: entry.tx, y: entry.ty}) {
    const reachable = new Set([tile(start.x, start.y)]);
    for (const cell of reachable) {
        const door = doors.get(cell);
        if (door) {
            const landing = tile(door.tx, door.ty);
            if (!door.tmap && !blocked.has(landing) && (!door.tquest || completed.includes(door.tquest))) reachable.add(landing);
            continue;
        }
        for (const step of [1, -1, server.width, -server.width]) {
            const next = cell + step;
            if (next < 0 || next >= server.width * server.height || blocked.has(next)) continue;
            if (Math.abs(cell % server.width - next % server.width) <= 1) reachable.add(next);
        }
    }
    return reachable;
}

// Tiled ground GIDs, independent of the visible ripples and bank trims picked in Mapmaker.
const waterGround = new Set([36, 37, 38, 39, 40, 41, 42, 106, 107, 108, 109, 110, 111, 112]);
// The invisible collision tile precedes the terrain on blocked cells.
const terrain = stack => Array.isArray(stack) ? stack[stack[0] === 120 ? 1 : 0] : stack;
const exposedWater = stack => waterGround.has(terrain(stack)) && (!Array.isArray(stack) ||
    stack.slice(stack[0] === 120 ? 2 : 1).every(gid => gid === 1679 || gid >= 5829));

test.each([9, 10])('giant toadstools stand on solid cave floor in scene %i', sceneId => {
    const scene = client.scenes.find(s => s.id === sceneId);
    // Each of the four toadstool variants has a four-tile base in the same tilesheet row.
    const bases = [1064, 1068, 1072, 1076];
    let count = 0;
    for (let y = scene.y; y < scene.y + scene.h; y++) {
        for (let x = scene.x; x < scene.x + scene.w; x++) {
            const base = [].concat(client.data[tile(x, y)]).find(gid => bases.includes(gid));
            if (!base) continue;
            count++;
            for (let dx = 0; dx < 4; dx++) {
                const index = tile(x + dx, y);
                const stack = client.data[index];
                expect([].concat(stack)).toContain(base + dx);
                // Cave floor palettes start immediately after the chasm tiles (50–56).
                expect(terrain(stack)).toBeGreaterThanOrEqual(57);
                expect(terrain(stack)).toBeLessThanOrEqual(84);
                expect(walls.has(index)).toBe(true);
            }
        }
    }
    expect(count).toBeGreaterThan(0);
});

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

test('paddling ducks circle the water without creating hazards or blocking the swimmer', () => {
    const ducks = placedFx.filter(effect => effect.id.startsWith('pondDucks'));
    require('../../server/js/localfxassets').validateSprites(path.resolve(__dirname, '../..'), ducks);
    const {Field, tile: size} = require('../../client/js/watersurfaces');
    const water = new Field(waterSurfaces, client);
    const pools = new Set();
    for (const duck of ducks) {
        expect(duck.sprite.avoid).toBe('swim');
        expect(duck.hazard).toBeNull();
        const x = duck.x + duck.width / 2;
        const y = duck.y + duck.height / 2 - duck.sprite.frameHeight * duck.scale / (2 * size);
        // Check the turning points and the long sides of each native nine-by-six tile loop.
        for (const [dx, dy] of [[-3, 0], [3, 0], [0, -2], [0, 1]]) {
            expect(water.sample((x + dx) * size, (y + dy + .5) * size)).toBeTruthy();
        }
        if (!walls.has(tile(Math.floor(x), Math.floor(y)))) pools.add(duck.id);
    }
    expect(ducks.length).toBeGreaterThanOrEqual(10);
    expect(pools.size).toBeGreaterThanOrEqual(4);
});

test('four ponds have deep swimming lanes and more than one dry way out without quest unlocks', () => {
    const {Field, tile: size} = require('../../client/js/watersurfaces');
    const water = new Field(waterSurfaces, client);
    const swimming = new Set(client.data.flatMap((s, i) => exposedWater(s) && !walls.has(i) ? [i] : []));
    const dry = explore([], new Set([...walls, ...swimming]));
    for (const [x, y] of [[49, 133], [122, 137], [100, 86], [29, 509]]) {
        expect(dry.has(tile(x, y - 1))).toBe(true);
        const pond = new Set([tile(x, y)]);
        const exits = new Set();
        let depth = 0;
        for (const cell of pond) {
            expect(swimming.delete(cell)).toBe(true);
            expect(client.blocking).not.toContain(cell);
            depth = Math.max(depth, water.sample((cell % server.width + .5) * size,
                (Math.floor(cell / server.width) + .5) * size).depth);
            for (const step of [1, -1, server.width, -server.width]) {
                if (swimming.has(cell + step)) pond.add(cell + step);
                if (dry.has(cell + step) && !doors.has(cell + step)) exits.add(cell + step);
            }
        }
        expect(pond.size).toBeGreaterThan(180);
        expect(exits.size).toBeGreaterThan(10);
        expect(depth).toBe(1);
    }
    expect(swimming.size).toBe(0);
});

test('the Heron Steps keep the five-tile trail open between the sandstone banks', () => {
    const clientWalls = new Set([...client.collisions, ...client.blocking]);
    for (let y = 47; y <= 50; y++) {
        for (let x = 101; x <= 105; x++) {
            const cell = tile(x, y);
            expect(walls.has(cell) || clientWalls.has(cell) || doors.has(cell)).toBe(false);
            expect(waterGround.has(terrain(client.data[cell]))).toBe(false);
        }
    }
    for (const [x, y] of [[99, 48], [100, 48], [106, 48], [107, 48], [100, 49], [106, 49]]) {
        const cell = tile(x, y);
        expect(walls.has(cell) && clientWalls.has(cell)).toBe(true);
    }
});

test('the Flying Yard cliff has a dry approach, deep landings and a return via the east steps', () => {
    const {Field, tile: size} = require('../../client/js/watersurfaces');
    const water = new Field(waterSurfaces, client);
    const clientWalls = new Set([...client.collisions, ...client.blocking]);
    const open = (x, y) => {
        const cell = tile(x, y);
        expect(walls.has(cell) || clientWalls.has(cell) || doors.has(cell)).toBe(false);
        return water.sample((x + .5) * size, (y + .5) * size);
    };

    for (let y = 505; y <= 507; y++) {
        for (let x = 17; x <= 26; x++) {
            const cell = tile(x, y);
            expect(walls.has(cell) && clientWalls.has(cell)).toBe(true);
        }
        for (const x of [27, 28]) expect(open(x, y)).toBeNull();
    }

    // Follow the dry bank up both steps to the lip, then swim back along the shore.
    expect(open(28, 508)).toBeNull();
    for (let x = 20; x <= 28; x++) expect(open(x, 504)).toBeNull();
    for (const x of [20, 21, 22]) {
        expect(open(x, 512)?.depth).toBe(1);
        for (let y = 509; y < 512; y++) expect(open(x, y)).toBeTruthy();
    }
    for (let x = 23; x <= 27; x++) expect(open(x, 509)).toBeTruthy();
    expect(open(27, 508)).toBeTruthy();
});

test('open water and molten lava along reachable banks support casts in every direction', () => {
    const reachable = explore([...chapters, 'BURR_FLIGHT', 'BURR_MILL', 'BURR_DOCK']);
    const missing = [], invalid = [];
    for (const {x, y, w, h} of client.scenes) {
        const onBank = (column, row) => column >= x && column < x + w && row >= y && row < y + h &&
            reachable.has(tile(column, row)) && !doors.has(tile(column, row)) && !exposedWater(client.data[tile(column, row)]);
        for (let row = y; row < y + h; row++) for (let column = x; column < x + w; column++) {
            const cell = tile(column, row);
            const stack = client.data[cell];
            const ground = terrain(stack);
            const fishable = server.fishingTiles[cell] === 'burrwoodLava'
                ? walls.has(cell) && ground >= 12921 && ground <= 12928
                : waterGround.has(ground) && (walls.has(cell) || exposedWater(stack));
            const inRange = fishable && !doors.has(cell) && [-2, -1, 1, 2].some(d => onBank(column + d, row) || onBank(column, row + d));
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

test('only Pike’s isolated landing can reach the millpool, with every exposed cast covered', () => {
    const dock = explore([], walls, {x: 17, y: 116});
    const beforeLift = explore([...chapters, 'BURR_FLIGHT', 'BURR_MILL']);
    const offsets = [-2, -1, 1, 2].flatMap(d => [d, d * server.width]);
    const targets = new Set();
    for (const cell of dock) {
        if (doors.has(cell)) continue;
        for (const delta of offsets) {
            const target = cell + delta;
            if (exposedWater(client.data[target])) targets.add(target);
        }
    }
    const pool = Object.entries(server.fishingTiles).filter(([, lake]) => lake === 'burrwoodMillpool').map(([key]) => Number(key));
    expect(pool).toHaveLength(43);
    expect(new Set(pool)).toEqual(targets);
    for (const cell of pool) {
        expect(walls.has(cell)).toBe(true);
        expect(offsets.some(d => beforeLift.has(cell + d))).toBe(false);
    }
});

test('each waterside scene has the correct regional catch table away from piers', () => {
    const lakes = require('../../server/js/lakes');
    for (const [lake, cells] of [
        ['burrwoodBrook', [[54, 35], [125, 30], [77, 123], [144, 95], [27, 557]]],
        ['burrwoodReeds', [[24, 107], [132, 393], [91, 539]]],
        ['burrwoodSpring', [[54, 390], [148, 546]]],
        ['burrwoodLava', [[26, 935], [43, 925], [47, 922], [60, 944], [46, 951], [48, 956]]]
    ]) {
        expect(lakes[lake].fish).toBeDefined();
        for (const [x, y] of cells) expect(server.fishingTiles[tile(x, y)]).toBe(lake);
    }
});

test('Oak Hall names the destination before travel and keeps each approach open', () => {
    for (const [x, y, destination] of [[22, 434, 'Root Cellar'], [34, 434, 'Rookery'], [34, 446, 'Crown Post']]) {
        expect(doors.get(tile(x, y)).ttravel_prompt).toContain(destination);
        expect(walls.has(tile(x, y + 1))).toBe(false);
        expect(client.data[tile(x, y)]).not.toContain(1695);
    }
});

test('towers, sorting cabinets and telescopes cover a player behind them and block their bases', () => {
    const art = new Map([['Mail chute', 3], ['Sorting drawers', 2], ['Brass telescope', 3]]);
    for (const [name, count] of art) {
        const rows = stamp(name);
        const starts = client.data.flatMap((cell, i) => [].concat(cell).includes(rows[0][0]) ? [i] : []);
        expect(starts).toHaveLength(count);
        for (const i of starts) {
            for (const [x, id] of rows.at(-2).entries()) {
                expect(client.high).toContain(id);
                expect(walls.has(i + (rows.length - 1) * server.width + x)).toBe(true);
            }
        }
    }
});

test('Rookery and Crown Post bridge sills span the deck and leave a three-tile passage', () => {
    for (const [left, y, sill] of [[23, 224, 5241], [142, 231, 5241], [23, 244, 5436]]) {
        for (let dx = 0; dx < 5; dx++) {
            const x = left + dx;
            expect(client.data[tile(x, y)]).toContain(sill + dx);
            expect(walls.has(tile(x, y - 1))).toBe(dx === 0 || dx === 4);
            if (dx > 0 && dx < 4) expect(walls.has(tile(x, y))).toBe(false);
        }
    }
});

test('Crown Post marks the usable chute and keeps the tower base clear above the parcels', () => {
    const chute = doors.get(tile(144, 235));
    expect(chute).toMatchObject({tx: 34, ty: 447});
    expect(client.data[tile(chute.x, chute.y - 3)].at(-1)).toBe(5309);
    expect(client.high).toContain(5309);
    expect(walls.has(tile(chute.x, chute.y + 1))).toBe(false);
    for (const [dx, gid] of stamp('Crown Post parcels')[0].entries()) {
        const base = tile(136 + dx, 235);
        expect(client.data[base].some(id => client.high.includes(id))).toBe(false);
        expect(client.data[base + client.width]).toContain(gid);
        expect(walls.has(base + client.width)).toBe(true);
    }
});

test('the Dry Sock Inn sign hangs above the walkable path beside the inn', () => {
    stamp('Dry Sock Inn sign').forEach((row, dy) => {
        for (const [dx, gid] of row.slice(0, 2).entries()) {
            const cell = tile(127 + dx, 109 + dy);
            expect(client.data[cell]).toContain(gid);
            expect(client.high).toContain(gid);
            expect(walls.has(cell)).toBe(false);
        }
    });
});

test('canopy bridges use a high front rail, leave the central deck open and keep only parallax clouds', () => {
    const canopy = client.data.slice(tile(0, 160), tile(0, 260)).flat();
    for (const gid of [1698, 1699, 1700]) expect(canopy).not.toContain(gid);
    for (const x of [95, 98, 101, 109, 124, 132]) {
        expect([].concat(client.data[tile(x, 181)]).some(gid => client.high.includes(gid))).toBe(true);
        expect(walls.has(tile(x, 183))).toBe(true);
        expect(walls.has(tile(x, 180))).toBe(false);
    }
    const eyes = stamp('Owl post')[2][1];
    expect(canopy.filter(id => id === eyes)).toHaveLength(4);
    expect(client.animated[eyes]).toMatchObject({frames: 8, slideAmount: 64, d: 200});
});

test('players can cross all four flowering shrub variants without opening solid objects', () => {
    const clientWalls = new Set([...client.collisions, ...client.blocking]);
    for (const [x, y, first] of [[98, 120, 1433], [101, 121, 1427], [122, 119, 1429], [148, 120, 1431]]) {
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            const cell = tile(x + dx, y + dy);
            expect(client.data[cell]).toContain(first + dy * client.tilesetColumns + dx);
            expect(clientWalls.has(cell) || walls.has(cell) || doors.has(cell)).toBe(false);
        }
    }

    // Keep the lamp base, rail, water, scene border and Tumble's pitch intact.
    for (const [x, y] of [[99, 122], [132, 178], [143, 539], [115, 133], [18, 137], [19, 139]]) {
        expect(clientWalls.has(tile(x, y)) && walls.has(tile(x, y))).toBe(true);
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
    for (const {x, y, w, h} of server.checkpoints) {
        for (let dx = 0; dx < w; dx++) for (let dy = 0; dy < h; dy++) {
            const cell = tile(x + dx, y + dy);
            expect(walls.has(cell) || doors.has(cell)).toBe(false);
        }
    }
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

test('the Burrwood trail stays above the Portal Room floor and below the player', () => {
    const room = require('../../client/maps/world_client_duckville.json');
    const roomServer = require('../../server/maps/world_server_duckville.json');
    const gate = {x: 137, y: 481, p: 0, tmap: 'burrwood', tx: entry.tx, ty: entry.ty, to: entry.to};
    for (const map of [room, roomServer]) {
        expect(map.doors.filter(d => d.x === gate.x && d.y === gate.y)).toMatchObject([gate]);
        for (let y = gate.y; y <= gate.y + 2; y++) {
            expect(map.collisions).not.toContain(y * map.width + gate.x);
        }
    }

    // Duckville draws its one-frame floor tiles in the animation pass, after static terrain.
    const trail = [
        [5613, 5614, 5617, 5616, 5623],
        [5751, 5752, 5755, 5754, 5761]
    ];
    for (const [row, tiles] of trail.entries()) {
        const start = (gate.y + 1 + row) * room.width + gate.x - 2;
        for (const [column, gid] of tiles.entries()) {
            expect(room.data[start + column].at(-1)).toBe(gid);
            expect(room.animated[gid]).toBeDefined();
            expect(room.high).not.toContain(gid);
        }
    }
    expect(room.animated[5755]).toEqual(room.animated[5617]);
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
        burrwood_pip: 0, burrwood_dimple: 0, burrwood_thimble: 0,
        burrwood_tansy: 0, burrwood_purl: 0, burrwood_fenn: 0, burrwood_bobbin: 0, burrwood_iris: 0,
        burrwood_moss: 0, burrwood_rill: 0, burrwood_flit: 1, burrwood_spool: 1,
        burrwood_wick: 2, burrwood_morel: 2, burrwood_del: 3, burrwood_bram: 4, burrwood_kip: 0, burrwood_oona: 0,
        burrwood_fernwick: 0, burrwood_nib: 0, burrwood_sloe: 0, burrwood_hazel: 0, burrwood_wisp: 0,
        burrwood_clove: 0, burrwood_dewdrop: 0, burrwood_vellum: 0, burrwood_mothkin: 0, burrwood_peat: 0,
        burrwood_petal: 0, burrwood_thistle: 0, burrwood_conker: 0, burrwood_tumble: 0, burrwood_dapple: 0, burrwood_bramble: 0
    });
    expect(stage(tile(86, 134))).toBe(0);
    const withFlight = explore([...chapters, 'BURR_FLIGHT']);
    expect(withFlight.has(tile(39, 478))).toBe(true);
    expect(withFlight.has(tile(50, 483))).toBe(false);
    const repaired = explore([...chapters, 'BURR_FLIGHT', 'BURR_MILL']);
    expect(repaired.has(tile(50, 473))).toBe(true);
    expect(doors.get(tile(50, 485))).toMatchObject({tx: 38, ty: 478});
    expect(doors.get(tile(50, 485)).tquest).toBeUndefined();
    expect([...doors.keys()].filter(cell => !repaired.has(cell))).toEqual([tile(19, 116)]);
    const lifted = explore([...chapters, 'BURR_FLIGHT', 'BURR_MILL', 'BURR_DOCK']);
    expect([...doors.keys()].filter(cell => !lifted.has(cell))).toEqual([]);
    expect(server.staticChests.filter(c => !withFlight.has(tile(c.x, c.y)))).toEqual([]);
    for (const {origin, route} of require('../npcs/burrwood.json').npcs) {
        for (const {x, y} of [origin, ...route]) expect(all.has(tile(x, y))).toBe(true);
    }
    const interactions = require('../tiles/burrwood.json');
    for (const {x, y, action} of interactions.placements) {
        if (millBarrels.includes(action) || action === 'millRingBell') {
            expect(withFlight.has(tile(x, y))).toBe(false);
            expect(repaired.has(tile(x, y))).toBe(true);
        } else {
            const throughPassage = passages.some(p => action === p.exit || action === roomClues[p.id] || action === roomGifts[p.id]);
            expect(withFlight.has(tile(x, y))).toBe(!throughPassage);
        }
        expect(doors.has(tile(x, y))).toBe(false);
        expect(interactions.actions[action]).toBeDefined();
    }
    const piers = server.fishingAreas.filter(area => area.scope === 'area');
    expect(piers).toHaveLength(7);
    for (const area of piers) {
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
    const [basket] = server.doors.filter(d => d.y >= 576 && d.y < 620);
    expect(flight.has(tile(basket.x, basket.y))).toBe(true);
    expect(before.has(tile(basket.tx, basket.ty))).toBe(true);
    const {actions, placements} = require('../tiles/burrwood.json');
    const tests = placements.filter(p => p.action === 'burrDraft');
    expect(tests).toHaveLength(1);
    expect(before.has(tile(tests[0].x, tests[0].y))).toBe(true);
    expect(actions.burrDraft.repeat).toBe('immediate');
});

test('each arrival has one safe checkpoint and old save IDs still cover their landmarks', () => {
    const unsafe = avoidPatrols(server.roamingAreas.filter(camp => camp.fixedLevel >= 4), 2);
    const occupied = new Set([...server.staticChests.map(p => tile(p.x, p.y)), ...Object.keys(server.staticEntities).map(Number)]);
    const zones = new Map();
    for (const {id, x, y, w, h} of server.checkpoints) {
        expect(w * h).toBeGreaterThanOrEqual(8);
        for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) {
            const cell = tile(col, row);
            expect(zones.has(cell) || occupied.has(cell) || unsafe.has(cell) || exposedWater(client.data[cell])).toBe(false);
            zones.set(cell, id);
        }
    }
    const original = [[86,120],[34,118],[131,117],[37,44],[130,44],[24,230],[88,222],[145,187],
        [22,283],[147,283],[19,394],[137,382],[39,547],[86,544],[148,543]];
    original.forEach(([x, y], i) => expect(zones.get(tile(x, y))).toBe(i + 1));
    for (const {tx, ty} of [entry, ...server.doors.filter(d => !d.tmap || d.tmap === 'burrwood')]) {
        expect(zones.get(tile(tx, ty))).toBeDefined();
    }
});

function avoidPatrols(camps, buffer) {
    const blocked = new Set(walls);
    for (const camp of camps) {
        for (let x = camp.x - buffer; x < camp.x + camp.width + buffer; x++) {
            for (let y = camp.y - buffer; y < camp.y + camp.height + buffer; y++) {
                if (x >= 0 && x < server.width) blocked.add(tile(x, y));
            }
        }
    }
    return blocked;
}

const passiveWildlife = ['reed-frog', 'fox-kit', 'river-otter', 'sky-jay', 'glow-snail'];

test('every wildlife portrait has a safe sighting before any story doors open', () => {
    const Types = require('../../shared/js/gametypes');
    const book = require('../quests/burrwood.json').quests.find(q => q.id === 'BURR_PHOTOS');
    const animals = require('../npcs/burrwood.json').npcs.filter(npc => npc.preset === 'patrol');
    const portraits = new Set(animals.map(npc => 'npc:' + Types.getKindFromString(npc.kind)));
    const safe = explore([], avoidPatrols(server.roamingAreas.filter(camp => camp.fixedLevel >= 4), 2));
    const sites = placedFx.filter(row => row.sprite?.avoid || row.id.startsWith('skipper') ||
        passiveWildlife.some(id => row.id.startsWith(id + '-')));
    for (const site of sites) {
        expect(site.hazard).toBeNull();
        if (safe.has(tile(site.x, site.y))) portraits.add(site.sprite.image);
        if (['hop', 'scurry'].includes(site.sprite.avoid)) {
            expect(site.sprite.frames).toBeGreaterThan(1);
            for (let x = site.x - 1; x <= site.x + 1; x++) for (let y = site.y - 1; y <= site.y + 1; y++) {
                expect(walls.has(tile(x, y)) || doors.has(tile(x, y))).toBe(false);
            }
        }
    }
    expect(portraits.size).toBe(16);
    expect(book.ordered).toBe(false);
    expect(book.objectives.map(o => o.target).sort()).toEqual([...portraits].sort());
});

test('the forest paths and both pond banks offer reachable subjects for the wildlife album', () => {
    const {nearby} = require('../../server/js/quests/photographs');
    const album = require('../quests/burrwood.json').quests.find(q => q.id === 'BURR_PHOTOS');
    const forest = server.scenes.find(scene => scene.id === 991);
    const rows = placedFx.filter(row => inBounds(forest, row.x, row.y));
    const subjects = new Set(rows.map(row => 'fx:' + row.id));
    const open = explore([]);
    for (const [x, y, expected] of [
        [131, 915, ['butterfly', 'sky-jay']],
        [129, 957, ['fox-kit', 'butterfly']],
        [106, 951, ['robin', 'hedgehog']],
        [128, 945, ['reed-frog', 'river-otter']],
        [128, 926, ['alder', 'sky-jay']]
    ]) {
        expect(open.has(tile(x, y))).toBe(true);
        const seen = nearby({x, y, server: {npcs: {}, placedFx: {rows}}}, subjects);
        const portraits = album.objectives.filter(o => seen.has(o.target)).map(o => o.id);
        expect(portraits).toEqual(expect.arrayContaining(expected));
    }
});

test('passive photo subjects stay in their habitats throughout their animation, including on the treetop islands', () => {
    const book = require('../quests/burrwood.json').quests.find(q => q.id === 'BURR_PHOTOS');
    const safe = explore([], avoidPatrols(server.roamingAreas.filter(camp => camp.fixedLevel >= 4), 2));
    const high = new Set(client.high);
    const canopy = new Set();
    for (const id of passiveWildlife) {
        const {target} = book.objectives.find(o => o.id === id);
        const sites = placedFx.filter(fx => fx.id.startsWith(id + '-'));
        expect(sites.length).toBeGreaterThan(1);
        // The quest trail picks the first placement of a sheet.
        expect(safe.has(tile(sites[0].x, sites[0].y))).toBe(true);
        require('../../server/js/localfxassets').validateSprites(path.resolve(__dirname, '../..'), sites);
        for (const site of sites) {
            const {sprite, x, y} = site;
            expect(site).toMatchObject({width: 1, height: 2, scale: 1, hazard: null});
            expect(site.attackingMob).toBeUndefined();
            expect(sprite.avoid).toBeUndefined();
            expect(sprite.image).toBe(target);
            expect(sprite.frames).toBeGreaterThan(1);
            const scene = client.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
            if (id === 'sky-jay') canopy.add(scene.name);
            // The complete circuit is painted inside each frame, centred at
            // (x + .5, y + 1). Check the full width, including both endpoints.
            const radius = Math.floor(sprite.frameWidth / (2 * client.tilesize));
            for (let col = x - radius; col <= x + radius; col++) {
                const cell = tile(col, y);
                expect(col >= scene.x && col < scene.x + scene.w).toBe(true);
                expect(doors.has(cell)).toBe(false);
                expect(exposedWater(client.data[cell])).toBe(id === 'river-otter');
                if (id === 'river-otter') expect(exposedWater(client.data[cell - client.width])).toBe(true);
                else expect(walls.has(cell)).toBe(false);
                for (const row of [y - 1, y]) {
                    expect([].concat(client.data[tile(col, row)]).some(gid => high.has(gid))).toBe(false);
                }
            }
        }
    }
    expect([...canopy]).toEqual(expect.arrayContaining(['The Rookery', 'Kite Crossing', 'Crown Post']));
});

test('all windsocks animate the two cloth columns together and leave the pole still', () => {
    const rows = stamp('Wind sock');
    for (const [pole, ...cloth] of rows.slice(0, 2)) {
        expect(client.animated[pole]).toBeUndefined();
        for (const gid of cloth) {
            expect(client.high).toContain(gid);
            expect(client.animated[gid]).toMatchObject({frames: 12, slideAmount: 48, d: 156});
        }
    }
});

test('all windsocks draw the whole shaft in front of passing players and block only the base', () => {
    const rows = stamp('Wind sock');
    const masts = client.data.flatMap((stack, index) => [].concat(stack).includes(rows[0][0]) ? [index] : []);
    expect(masts).toHaveLength(10);
    for (const row of rows.slice(0, -1)) expect(client.high).toContain(row[0]);
    expect(client.high).toContain(rows[2][1]); // Right edge of the binding.
    expect(client.high).not.toContain(rows[3][0]);
    const reachable = explore([...chapters, 'BURR_FLIGHT']);
    for (const origin of masts) {
        const base = origin + 3 * client.width;
        expect(walls.has(base)).toBe(true);
        for (const cell of [base + 1, base + 2]) {
            expect(walls.has(cell)).toBe(false);
            expect(reachable.has(cell)).toBe(true);
        }
    }
});

test('Seven Falls follows the rocks and leaves grass on both sides accessible', () => {
    const reachable = explore([]);
    for (const [y, left, right] of [[528,127,138],[529,126,138],[530,127,138],[531,126,138],
        [532,125,139],[533,124,140],[534,123,140]]) {
        expect(reachable.has(tile(left - 1, y))).toBe(true);
        expect(reachable.has(tile(right + 1, y))).toBe(true);
        for (let x = left; x <= right; x++) expect(walls.has(tile(x, y))).toBe(true);
    }
});

test('friendly wildlife roams between trees on visible paths away from combat and doors', () => {
    const Types = require('../../shared/js/gametypes');
    const trees = new Set(crowns.flat(2));
    const wooded = cell => [].concat(client.data[cell]).some(gid => trees.has(gid));
    const combat = avoidPatrols(server.roamingAreas, 2);
    const paths = explore([], avoidPatrols(server.roamingAreas.filter(camp => camp.fixedLevel >= 4), 2));
    const animals = require('../npcs/burrwood.json').npcs.filter(npc => npc.preset === 'patrol');
    expect(animals).toHaveLength(6);
    for (const {kind, origin, area, route} of animals) {
        expect(Types.isNpc(Types.getKindFromString(kind))).toBe(true);
        const centre = tile(origin.x, origin.y);
        expect(server.staticEntities[centre]).toBe(kind);
        const treesAlong = step => [1, 2, 3, 4, 5, 6, 7, 8].some(n => wooded(centre + step * n));
        expect([1, server.width].some(axis => treesAlong(axis) && treesAlong(-axis))).toBe(true);
        expect(new Set(route.map(p => tile(p.x, p.y))).size).toBeGreaterThan(1);
        for (let x = area.x; x < area.x + area.width; x++) for (let y = area.y; y < area.y + area.height; y++) {
            const cell = tile(x, y);
            expect(paths.has(cell) && !combat.has(cell) && !doors.has(cell)).toBe(true);
            expect(wooded(cell) || wooded(cell - server.width)).toBe(false);
            expect(underOak(x, y)).toBe(false);
        }
    }
});

test('every chapter still opens its landmarks without passing within two tiles of level 4+ patrols', () => {
    const {placements} = require('../tiles/burrwood.json');
    const landmarks = [
        ...Object.keys(server.staticEntities).map(Number),
        ...[...server.checkpoints, ...server.fishingAreas, ...placements, ...server.doors].map(p => tile(p.x, p.y)),
        ...server.doors.filter(d => !d.tmap).map(d => tile(d.tx, d.ty))
    ].filter(cell => cell < tile(0, 620));
    const quiet = avoidPatrols(server.roamingAreas.filter(camp => camp.fixedLevel >= 4), 2);
    const quests = [...chapters, 'BURR_FLIGHT'];
    for (let n = 0; n <= quests.length; n++) {
        const completed = quests.slice(0, n);
        const open = explore(completed);
        const safe = explore(completed, quiet);
        expect(landmarks.filter(cell => open.has(cell) && !safe.has(cell))).toEqual([]);
    }
    const woods = server.roamingAreas.filter(camp => camp.y < 160);
    expect(woods.reduce((count, camp) => count + camp.nb, 0)).toBeGreaterThanOrEqual(140);
    for (const [x, y] of [[86, 121], [33, 118], [133, 117]]) {
        const nearby = woods.filter(c => Math.max(c.x - x, 0, x - c.x - c.width + 1)
            + Math.max(c.y - y, 0, y - c.y - c.height + 1) <= 16);
        expect(nearby.some(c => c.fixedLevel <= 2)).toBe(true);
        expect(nearby.every(c => c.fixedLevel <= 3)).toBe(true);
    }
});

test('Burrwood preserves the patrol populations, levels and combat IDs', () => {
    const Types = require('../../shared/js/gametypes');
    for (const [id, kind, levels] of [
        ['burrwood_fiddlefrond', 1800000053, [[4, 1], [6, 2], [7, 2], [10, 2], [15, 2], [19, 2], [26, 3]]],
        ['burrwood_prismray', 1800000083, [[22, 3], [26, 2], [32, 3], [34, 3], [37, 3], [39, 2]]],
        ['burrwood_bogbloom', 1800000045, [[8, 1]]]
    ]) {
        expect(Types.getKindFromString(id)).toBe(kind);
        const packs = server.roamingAreas.filter(r => r.type === id);
        expect(packs.map(r => [r.fixedLevel, r.nb]).sort((a, b) => a[0] - b[0])).toEqual(levels);
    }
});

const orchardMobs = ['burrwood_amberburrow', 'burrwood_flarecoat', 'burrwood_rifthorn'];

test('lava stays audible from all six bridges and a safe route connects every deck to the lift', () => {
    const {spatial, validate} = require('../../client/js/ambientconfig');
    const molten = validate(ambientSounds, client).filter(row => row.id.startsWith('cinder-'));
    require('../../server/js/localambientassets').validateReferences(path.resolve(__dirname, '../..'), molten);
    expect(new Set(molten.map(row => row.preset)).size).toBe(1);
    for (const source of molten) {
        expect(source.y - source.radius).toBeGreaterThanOrEqual(912);
        expect([client.data[tile(source.x, source.y)]].flat().some(id => id >= 12921 && id <= 12928)).toBe(true);
    }
    const vents = placedFx.filter(row => row.id.startsWith('orchard-vent-'));
    expect(vents.length).toBeGreaterThan(0);
    const blocked = new Set(walls);
    for (const {x, y, width, height, hazard} of vents) {
        expect(hazard.warningMs).toBeGreaterThanOrEqual(2000);
        expect(hazard.activeMs).toBeLessThan(hazard.tickMs);
        for (let u = x; u < x + width; u++) for (let v = y; v < y + height; v++) {
            const cell = tile(u, v);
            expect(blocked.has(cell) || doors.has(cell)).toBe(false);
            blocked.add(cell);
        }
    }
    const reachable = explore([], blocked, {x: 10, y: 942});
    for (let y = 912; y < 968; y++) for (let x = 0; x < 86; x++) {
        const cell = tile(x, y);
        if (![client.data[cell]].flat().some(id => id >= 13041 && id <= 13048)) continue;
        expect(reachable.has(cell)).toBe(true);
        expect(molten.some(source => spatial(source, {x, y}).gain > 0.1)).toBe(true);
    }
});

test('the deeper cavern species have distinct, complete animation sheets and stay off story routes', () => {
    const registry = require('../../shared/js/mapmakerentities.json');
    const sheets = new Set();
    const species = ['burrwood_puffcap', 'burrwood_prismray', 'burrwood_cindertail', 'burrwood_kilnclaw', ...orchardMobs];
    for (const id of species) {
        const packs = server.roamingAreas.filter(r => r.type === id);
        expect(packs.length).toBeGreaterThanOrEqual(3);
        expect(packs.every(r => r.y >= 620 && r.fixedLevel > 20)).toBe(true);
        const {sprite, client} = registry.find(r => r.id === id);
        if (orchardMobs.includes(id)) expect(client.highContrastName).toBe(true);
        const animations = Object.values(sprite.animations);
        for (const scale of [1, 2, 3]) {
            const sheet = fs.readFileSync(path.join(__dirname, '../../client/img', String(scale), id + '.png'));
            expect(sheet.readUInt32BE(16)).toBe(sprite.width * scale * Math.max(...animations.map(a => a.length)));
            expect(sheet.readUInt32BE(20)).toBe(sprite.height * scale * (1 + Math.max(...animations.map(a => a.row))));
            if (scale === 1) sheets.add(sheet.toString('base64'));
        }
    }
    expect(sheets.size).toBe(species.length);
});

test('both optional lifts and the hunting caverns work without story unlocks or raid clears', () => {
    const cavern = y => y >= 620 && y < 732;
    const lifts = server.doors.filter(d => cavern(d.y) || cavern(d.ty));
    expect(lifts).toHaveLength(4);
    for (const lift of lifts) {
        expect(lift.ttravel_prompt).toBeTruthy();
        expect(lift.tquest).toBeFalsy();
        expect(doors.has(tile(lift.tx, lift.ty))).toBe(false);
        // Staying on the trigger must leave the player's head in front of the lift.
        const base = tile(lift.x, lift.y - 1);
        expect(walls.has(base)).toBe(true);
        expect([].concat(client.data[base]).some(gid => client.high.includes(gid))).toBe(false);
    }
    const open = explore([]);
    const raids = server.chestAreas.filter(area => cavern(area.y));
    expect(raids).toHaveLength(4);
    const deep = server.roamingAreas.filter(c => cavern(c.y));
    expect(deep).toEqual(server.roamingAreas.filter(c => c.fixedLevel >= 12 && c.y < 732));
    const guarded = deep.filter(c => raids.some(r => c.x >= r.x && c.x < r.x + r.w && c.y >= r.y && c.y < r.y + r.h));
    const solo = explore([], avoidPatrols(guarded, 3));
    for (const d of lifts) expect(solo.has(tile(d.x, d.y))).toBe(true);
    for (const [name, min, max] of [['Copperroot', 12, 20], ['Glowcap Basin', 21, 30], ['Quartz Choir', 31, 40], ['The Last Kiln', 41, 50]]) {
        const scene = client.scenes.find(s => s.name.startsWith(name));
        const inside = c => c.x >= scene.x && c.x < scene.x + scene.w && c.y >= scene.y && c.y < scene.y + scene.h;
        const packs = deep.filter(inside);
        expect(packs.every(c => open.has(tile(c.x, c.y)) && c.fixedLevel >= min && c.fixedLevel <= max)).toBe(true);
        expect(packs.some(c => solo.has(tile(c.x, c.y)))).toBe(true);
        expect(guarded.filter(inside).map(c => c.fixedLevel).sort((a, b) => a - b)).toEqual([max - 2, max - 1, max]);
    }
    expect(guarded.filter(c => c.fixedLevel === 50)).toMatchObject([{type: 'burrwood_kilnking', nb: 1}]);
});

test('Plum Forest has a public round trip from Stump Square and a reachable fishing bank', () => {
    const forest = server.scenes.find(scene => scene.id === 991);
    expect(forest).toMatchObject({name: 'Plum Forest', weatherExposure: 'outdoor', dn_cycle: 'true'});
    const trail = server.doors.filter(d => inBounds(forest, d.x, d.y) || inBounds(forest, d.tx, d.ty));
    expect(trail).toHaveLength(6);
    const open = explore([]);
    const bank = {x: 132, y: 944};
    const back = explore([], walls, bank);
    for (const dx of [-1, 0, 1]) {
        expect(doors.get(tile(86 + dx, 157))).toMatchObject({tx: 131 + dx, ty: 915, to: 'd'});
        expect(doors.get(tile(131 + dx, 913))).toMatchObject({tx: 86 + dx, ty: 155, to: 'u'});
        for (const [x, from, to] of [[86 + dx, 148, 157], [131 + dx, 913, 920]]) {
            for (let y = from; y <= to; y++) {
                const cell = tile(x, y);
                expect(walls.has(cell)).toBe(false);
                expect(terrain(client.data[cell])).toBeGreaterThanOrEqual(22);
                expect(terrain(client.data[cell])).toBeLessThanOrEqual(28);
            }
        }
        expect(back.has(tile(86 + dx, 151))).toBe(true);
    }
    for (const d of trail) {
        expect(d.tmap || d.tquest || d.tcollection || d.ttravel_prompt).toBeFalsy();
        expect(open.has(tile(d.x, d.y))).toBe(true);
        expect(open.has(tile(d.tx, d.ty))).toBe(true);
        expect(doors.has(tile(d.tx, d.ty))).toBe(false);
    }
    expect(open.has(tile(bank.x, bank.y))).toBe(true);
    const [pond] = server.fishingAreas.filter(area => area.name === 'Plum Forest pond');
    expect(pond).toMatchObject({scope: 'existing', level: 1, sourceLake: 'burrwoodBrook'});
    expect(pond.fish).toContainEqual({item: 'petalfin', rarity: 'common'});
    const casts = fishing.cells(pond, server);
    expect(casts).toHaveLength(121);
    expect(casts).toContain(tile(bank.x, bank.y - 1));
    expect(Object.keys(server.fishingTiles).filter(i => server.fishingTiles[i] === fishing.id(pond)).map(Number)).toEqual(casts);
});

test('Lavaland has an open round trip, dry bridge decks and patrols clear of the lift', () => {
    const orchard = server.scenes.find(s => s.name.startsWith('Lavaland'));
    expect(orchard).toMatchObject({x: 0, y: 912, w: 86, h: 56, weatherExposure: 'indoor', dn_cycle: 'false'});
    const inside = (x, y) => inBounds(orchard, x, y);
    const lifts = server.doors.filter(d => inside(d.x, d.y) || inside(d.tx, d.ty));
    expect(lifts).toHaveLength(2);
    expect(lifts).toEqual(expect.arrayContaining([
        expect.objectContaining({x: 77, y: 715, tx: 10, ty: 942}),
        expect.objectContaining({x: 10, y: 941, tx: 77, ty: 716})
    ]));
    expect(lifts.every(d => !d.tmap && !d.tcollection)).toBe(true);
    const patrols = server.roamingAreas.filter(r => inside(r.x, r.y));
    expect(patrols).toHaveLength(11);
    expect(new Set(patrols.map(r => r.type))).toEqual(new Set(orchardMobs));
    expect(patrols.every(r => r.fixedLevel >= 41 && r.fixedLevel <= 50)).toBe(true);
    const open = explore([]);
    const blocked = avoidPatrols(patrols, 2);
    for (const {x, y} of lifts) expect(blocked.has(tile(x, y))).toBe(false);
    // Both horizontal and vertical decks span three tiles, including the side rails.
    const decks = new Set();
    for (const [x, y, width, height] of [
        [22, 24, 8, 3], [40, 10, 3, 6], [43, 7, 8, 3],
        [57, 29, 6, 3], [43, 37, 3, 6], [46, 45, 5, 3]
    ]) {
        for (let i = 0; i < width; i++) for (let j = 0; j < height; j++) {
            decks.add(tile(orchard.x + x + i, orchard.y + y + j));
        }
    }
    const unreachable = [], unsafe = [];
    for (let y = orchard.y; y < orchard.y + orchard.h; y++) {
        for (let x = orchard.x; x < orchard.x + orchard.w; x++) {
            const cell = tile(x, y), gid = terrain(client.data[cell]);
            if (!walls.has(cell) && !open.has(cell)) unreachable.push([x, y]);
            const ash = gid >= 12913 && gid <= 12920;
            const bridge = gid >= 13041 && gid <= 13048;
            if (bridge !== decks.has(cell) || (bridge ? walls.has(cell) : !ash && !walls.has(cell))) {
                unsafe.push([x, y]);
            }
        }
    }
    expect(unreachable).toEqual([]);
    expect(unsafe).toEqual([]);
});

test('the forest, canopy, underground and water routes have walkable patrols of increasing difficulty', () => {
    const Types = require('../../shared/js/gametypes');
    const all = explore(chapters);
    const camps = server.roamingAreas;
    const levels = new Set();
    const avoidStrongMobs = avoidPatrols(camps.filter(camp => camp.fixedLevel >= 7), 4);
    for (const camp of camps) {
        expect(camp.type).toMatch(/^burrwood_/);
        const kind = Types.getKindFromString(camp.type);
        expect(Types.isMob(kind)).toBe(true);
        levels.add(camp.fixedLevel);
        const cells = [];
        for (let x = camp.x; x < camp.x + camp.width; x++) {
            for (let y = camp.y; y < camp.y + camp.height; y++) cells.push(tile(x, y));
        }
        expect(cells.filter(i => !all.has(i) || doors.has(i) || server.staticEntities[i])).toEqual([]);
    }
    expect([...levels].sort((a, b) => a - b)).toEqual(Array.from({length: 50}, (_, i) => i + 1));
    expect(camps.filter(a => a.type === 'burrwood_bogbloom')).toMatchObject([{nb: 1}]);
    const caves = explore(chapters.slice(0, 2), avoidStrongMobs);
    for (const [x, y] of [[70, 318], [148, 282], [147, 345]]) expect(caves.has(tile(x, y))).toBe(true);
    expect(explore(chapters, avoidStrongMobs).has(tile(138, 380))).toBe(true);
    for (const [from, to] of [[80, 160], [160, 260], [260, 360], [360, 420]]) {
        expect(camps.some(camp => camp.y >= from && camp.y < to)).toBe(true);
    }
});

test('forest and tunnel routes have separate training packs and whole, repeatable chest encounters', () => {
    const Types = require('../../shared/js/gametypes');
    const properties = require('../../server/js/properties');
    const reachable = explore(chapters);
    const residentStops = new Set();
    for (const npc of require('../../server/npc-behaviors/burrwood.json').npcs) {
        expect(server.staticEntities[tile(npc.origin.x, npc.origin.y)]).toBe(npc.kind);
        for (const phase of npc.schedule.phases) for (const {x, y} of phase.route) {
            const cell = tile(x, y);
            expect(reachable.has(cell) && !doors.has(cell)).toBe(true);
            residentStops.add(cell);
        }
    }
    const occupied = new Set();
    const cells = ({x, y, width, height}) => Array.from({length: width * height},
        (_, i) => tile(x + i % width, y + Math.floor(i / width)));
    for (const camp of server.roamingAreas) {
        const area = cells(camp);
        expect(area.filter(cell => occupied.has(cell) || residentStops.has(cell))).toEqual([]);
        for (const cell of area) occupied.add(cell);
    }
    // Measure usable, non-overlapping roaming space independently of the enemy count.
    for (const [from, to, minimum] of [[0, 160, 2500], [260, 360, 2000], [620, server.height, 3700]]) {
        const territory = [...occupied].filter(cell => cell >= tile(0, from) && cell < tile(0, to));
        expect(territory.length).toBeGreaterThanOrEqual(minimum);
    }
    for (const {x, y} of [...server.staticChests, ...require('../tiles/burrwood.json').placements]) {
        expect(occupied.has(tile(x, y))).toBe(false);
    }
    const rewards = new Set();
    const encounters = server.chestAreas.map(area => {
        const bounds = new Set(cells({...area, width: area.w, height: area.h}));
        const packs = server.roamingAreas.filter(camp => cells(camp).some(cell => bounds.has(cell)));
        expect(packs.length).toBeGreaterThanOrEqual(2);
        for (const camp of packs) {
            expect(cells(camp).every(cell => bounds.has(cell))).toBe(true);
            expect(rewards.has(camp)).toBe(false);
            rewards.add(camp);
        }
        const chest = tile(area.tx, area.ty);
        expect(bounds.has(chest) && reachable.has(chest)).toBe(true);
        expect(occupied.has(chest) || doors.has(chest) || residentStops.has(chest)).toBe(false);
        return packs;
    });
    for (const [from, to] of [[0, 160], [260, 360]]) {
        const region = camp => camp.y >= from && camp.y < to;
        const camps = server.roamingAreas.filter(region);
        expect(camps.reduce((sum, camp) => sum + camp.nb, 0)).toBeGreaterThanOrEqual(80);
        expect(camps.some(camp => !rewards.has(camp) && camp.fixedLevel <= 2)).toBe(true);
        expect(encounters.some(packs => packs.every(region) && packs.some(camp => camp.type === 'burrwood_hollowguard'))).toBe(true);
    }
    for (const chest of [...server.staticChests, ...server.chestAreas]) {
        expect(chest.i.every(kind => Types.getKindAsString(kind).startsWith('burrwood_') && properties.isConsumable(kind))).toBe(true);
    }
    for (const chest of server.staticChests) expect(new Set(chest.i).size).toBeGreaterThan(1);
});

test('the north trail and Seven Falls express no longer interrupt walks', () => {
    const onFoot = explore(chapters);
    for (const [x, y] of [[37, 40], [26, 184], [85, 448], [152, 539]]) {
        expect(doors.has(tile(x, y))).toBe(false);
        const approach = y === 448 ? y - 1 : y + 1;
        expect(onFoot.has(tile(x, approach))).toBe(true);
        expect(walls.has(tile(x, y))).toBe(y !== 539);
    }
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

test('quest enemies are reachable when their district opens, including the later beetle colonies', () => {
    for (const [type, chapter, from, to, amount, minX = 0, maxX = server.width] of [
        ['burrwood_crustthief', 0, 0, 160, 3],
        ['burrwood_rustmite', 2, 260, 360, 2],
        ['burrwood_sumpbeetle', 2, 260, 360, 2],
        ['burrwood_bogbloom', 3, 260, 360, 1],
        ['burrwood_sumpbeetle', 3, 360, 420, 2, 0, 104],
        ['burrwood_sumpbeetle', 4, 360, 420, 2, 104]
    ]) {
        const open = explore(chapters.slice(0, chapter));
        const camps = server.roamingAreas.filter(area => area.type === type && area.y >= from && area.y < to &&
            area.x >= minX && area.x < maxX);
        expect(camps.reduce((sum, area) => sum + area.nb, 0)).toBeGreaterThanOrEqual(amount);
        for (const area of camps) {
            for (let x = area.x; x < area.x + area.width; x++) {
                for (let y = area.y; y < area.y + area.height; y++) expect(open.has(tile(x, y))).toBe(true);
            }
        }
    }
});

test('the flour lift connects the millrace and the isolated dock only after Pike releases it', () => {
    const crossing = ['BURR_MILL', 'BURR_DOCK'];
    const lift = doors.get(tile(50, 473));
    const hatch = doors.get(tile(19, 116));
    expect(lift).toMatchObject({tx: 17, ty: 116, tquest: 'BURR_DOCK', ttravel_prompt: expect.any(String)});
    expect(hatch).toMatchObject({tx: 50, ty: 475, tquest: 'BURR_DOCK', ttravel_prompt: expect.any(String)});
    const dock = {x: lift.tx, y: lift.ty};
    const mill = {x: hatch.tx, y: hatch.ty};
    expect(explore(['BURR_MILL']).has(tile(dock.x, dock.y))).toBe(false);
    expect(explore(crossing).has(tile(dock.x, dock.y))).toBe(true);
    expect(explore(crossing, walls, dock).has(tile(33, 114))).toBe(true);
    for (const {x, y} of [dock, mill]) expect(doors.has(tile(x, y))).toBe(false);
    const {placements, actions} = require('../tiles/burrwood.json');
    for (const action of ['millTestRope', 'millRingBell']) {
        const targets = placements.filter(p => p.action === action);
        expect(targets).toHaveLength(1);
        expect(explore(['BURR_MILL']).has(tile(targets[0].x, targets[0].y))).toBe(true);
        expect(actions[action].repeat).toBe('immediate');
    }
});

test('each player sees the full hatch open over the right door and a ladder at the return', () => {
    const registry = require('../../client/js/render-extensions-worker')();
    const worker = fs.readFileSync(require.resolve('../../client/js/burrwood-mill-worker'), 'utf8');
    require('vm').runInNewContext(worker, {self: {RendererExtensions: registry}});
    const swaps = (open, dockOpen) => registry.tileAppearance({'burrwood-mill': {open, dockOpen}});
    const workshop = swaps(true, false);
    const both = swaps(true, true);
    expect(workshop).toHaveLength(9);
    expect(both).toHaveLength(18);
    for (let dy = 0; dy < 3; dy++) {
        for (let dx = 0; dx < 3; dx++) {
            const offset = dy * client.tilesetColumns + dx;
            const from = 9462 + offset, to = 9465 + offset;
            for (const [x, y] of [[38 + dx, 477 + dy], [18 + dx, 115 + dy]]) {
                expect([].concat(client.data[tile(x, y)]).filter(id => id === from)).toEqual([from]);
                expect(both).toContainEqual({x, y, from, to});
            }
            expect(workshop).toContainEqual({x: 38 + dx, y: 477 + dy, from, to});
            expect([].concat(client.data[tile(49 + dx, 483 + dy)])).toContain(9468 + offset);
        }
    }
    expect(swaps(false, false)).toEqual([]);
});

test('workshop props leave players visible at the mill controls and hatch landing', () => {
    const {placements} = require('../tiles/burrwood.json');
    const checkPlayer = (x, y) => {
        for (const row of [y - 1, y]) {
            const stack = [].concat(client.data[tile(x, row)]);
            expect(stack.filter(id => client.high.includes(id))).toEqual([]);
        }
    };
    for (const action of ['turnWinch', 'lookOldWheel', 'lookWorkshop']) {
        const targets = placements.filter(p => p.action === action);
        expect(targets).toHaveLength(1);
        checkPlayer(targets[0].x, targets[0].y);
    }

    const landing = server.checkpoints.find(cp => cp.id === 58);
    for (let x = landing.x; x < landing.x + landing.w; x++) {
        for (let y = landing.y; y < landing.y + landing.h; y++) checkPlayer(x, y);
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

test('Burrwood weather settles for at least five minutes per phase and controls the sun shafts', () => {
    const {weather} = require('../worlds/burrwood.json');
    const renderer = require('../../client/js/weather-worker');
    let elapsed = 0;
    const phases = new Set();
    for (const phase of weather.sequence) {
        expect(phase.duration - weather.transition).toBeGreaterThanOrEqual(5 * 60);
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

test('outdoor petals fall in front of the canopy and Lavaland cinders rise at two depths', () => {
    const environment = require('../../client/js/sceneenvironment');
    const layersFor = id => {
        const {parallax} = atmosphere.find(entry => entry.sceneId === String(id));
        const layers = environment.parallax(parallax).layers;
        for (const layer of layers.filter(l => /burrwood-(blossom-drift|cinders)/.test(l.image))) {
            const png = fs.readFileSync(path.join(__dirname, '../../client', layer.image));
            expect(layer.pixelSnap).toBe(true);
            expect([layer.width, layer.height]).toEqual([png.readUInt32BE(16), png.readUInt32BE(20)]);
        }
        return layers;
    };
    for (const scene of client.scenes.filter(s => s.weatherExposure === 'outdoor')) {
        const layers = layersFor(scene.id);
        const petals = layers.find(layer => layer.plane === 'foreground' && layer.image.endsWith('burrwood-blossom-drift.png'));
        expect(petals.factorX).toBeGreaterThan(1);
        expect(petals.driftY).toBeGreaterThan(0);
    }
    const cinders = layersFor(975).filter(layer => layer.image.includes('burrwood-cinders'));
    const far = cinders.find(layer => layer.plane === 'ground');
    const near = cinders.find(layer => layer.plane === 'foreground');
    expect(far.factorX).toBeLessThan(1);
    expect(near.factorX).toBeGreaterThan(1);
    expect(far.driftY).toBeLessThan(0);
    expect(near.driftY).toBeLessThan(far.driftY);
});

test('the millrace includes ripples and bank trims but excludes the dock and reeds from gameplay water', () => {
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

test('the clubhouse has connected rooms, two collection checks and unrestricted exits', () => {
    const clubhouse = d => (d.y >= 732 || d.ty >= 732) && d.y < 792 && d.ty < 792;
    const crossings = server.doors.filter(clubhouse);
    expect(crossings).toHaveLength(4);
    expect(client.doors.filter(clubhouse)).toEqual(crossings);
    const reachable = explore([]);
    for (const [x, y, tx, ty, id, gated] of [
        [74, 115, 43, 767, 45, true], [43, 768, 74, 116, 46, false],
        [67, 771, 100, 770, 47, true], [100, 768, 67, 770, 48, false],
    ]) {
        const door = doors.get(tile(x, y));
        expect(door).toMatchObject({tx, ty});
        expect(door.tcollection).toBe(gated ? 'Woodland Folk' : undefined);
        expect(door.ttravel_prompt).toBeFalsy();
        expect(reachable.has(tile(x, y))).toBe(true);
        expect(doors.has(tile(tx, ty))).toBe(false);
        const cp = server.checkpoints.find(p => p.id === id);
        expect(tx >= cp.x && tx < cp.x + cp.w && ty >= cp.y && ty < cp.y + cp.h).toBe(true);
        for (let j = 0; j < cp.h; j++) for (let i = 0; i < cp.w; i++) {
            expect(reachable.has(tile(cp.x + i, cp.y + j))).toBe(true);
        }
    }
    const arena = server.chestAreas.find(area => area.y >= 732);
    expect(reachable.has(tile(arena.tx, arena.ty))).toBe(true);
    const enemies = server.roamingAreas.filter(area => area.y >= 732 && area.y < 912);
    expect(enemies.every(area => reachable.has(tile(area.x, area.y)))).toBe(true);
    expect(enemies.find(area => area.type === 'burrwood_velvetmatriarch')).toMatchObject({nb: 1, fixedLevel: 14});
    for (const [x, y] of [[19, 758], [42, 756], [47, 761], [68, 755], [32, 768]]) {
        expect(reachable.has(tile(x, y))).toBe(true);
    }
});

test('the supper room frames the view with slower forest layers and nearer moving branches', () => {
    const house = client.scenes.find(s => s.name === 'The Long Table');
    const {parallax} = atmosphere.find(a => a.sceneId === String(house.id));
    expect(parallax.placements.length).toBeGreaterThan(0);
    // Each pane must be clear all the way through to the scene background.
    for (const x of [33, 52, 61]) {
        const pane = [].concat(client.data[tile(x, x === 61 ? 747 : 750)]).filter(gid => gid !== 120);
        expect(pane).toHaveLength(1);
    }
    for (const [plane, near] of [['background', false], ['foreground', true]]) {
        const layers = parallax.layers.filter(layer => layer.plane === plane);
        expect(new Set(layers.map(l => l.factorX)).size).toBeGreaterThanOrEqual(2);
        for (const layer of layers) {
            expect(near ? layer.factorX > 1 : layer.factorX < 1).toBe(true);
            const png = fs.readFileSync(path.join(__dirname, '../../client', layer.image));
            expect([layer.width, layer.height]).toEqual([png.readUInt32BE(16), png.readUInt32BE(20)]);
        }
    }
});

test.each(['Fern', 'Marigold', 'Heather', 'RootLight', 'Orb'])('%s covers a player behind its solid base', name => {
    const rows = stamp('Long Table ' + name);
    expect(rows).toHaveLength(4);
    expect(rows.slice(0, -1).flat().every(gid => client.high.includes(gid))).toBe(true);
    const base = rows.at(-1);
    expect(base.some(gid => client.high.includes(gid))).toBe(false);
    const anchors = client.data.flatMap((stack, i) => [].concat(stack).includes(base[0]) ? [i] : []);
    expect(anchors.length).toBeGreaterThan(0);
    for (const cell of anchors) {
        expect(base.every((gid, dx) => walls.has(cell + dx) && [].concat(client.data[cell + dx]).includes(gid))).toBe(true);
    }
});

test.each([
    ['Long Table Clubhouse', 74],
    ['Long Table OakHall', 86],
    ['Rye Bakery', 98]
])('%s leaves a lit, visible doorway under its roof', (name, x) => {
    const rows = stamp(name);
    const left = x - Math.floor(rows[0].length / 2);
    const sheet = fs.readFileSync(path.join(__dirname, '../../client/img/1/tilesheet_burrwood.png'));
    expect(Math.max(...rows.flat())).toBeLessThanOrEqual(client.tilesetColumns * sheet.readUInt32BE(20) / client.tilesize);
    rows.forEach((row, dy) => {
        const y = 116 - rows.length + dy;
        expect(row.every((gid, dx) => [].concat(client.data[tile(left + dx, y)]).includes(gid))).toBe(true);
        expect(row.every(gid => client.high.includes(gid) === (y < 114))).toBe(true);
    });
    for (const y of [114, 115]) {
        expect([].concat(client.data[tile(x, y)]).some(gid => client.high.includes(gid))).toBe(false);
    }
    const panes = rows.flat().filter(gid => client.lightTiles[gid]?.glow?.glowTexture === 'burrwood-window');
    expect(panes.length).toBeGreaterThanOrEqual(2);
    expect(client.lights.some(light => light.x === (x + .5) * client.tilesize &&
        light.y === 115.5 * client.tilesize && light.intensity > 0)).toBe(true);
});

const inBounds = (area, x, y) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h;
const lowerFloorRow = y => y >= 792 && y < 912;
const lowerFloors = server.scenes.filter(s => lowerFloorRow(s.y)).sort((a, b) => a.y - b.y || a.x - b.x);

test('the four lower floors have walkable stairs in both directions and separate parallax depth', () => {
    const stairs = server.doors.filter(d => lowerFloorRow(d.y) || lowerFloorRow(d.ty));
    expect(stairs).toHaveLength(8);
    expect(lowerFloors).toHaveLength(4);
    const open = explore([]);
    const checkStair = (from, to, checkpoint, gate) => {
        const door = stairs.find(d => inBounds(from, d.x, d.y) && inBounds(to, d.tx, d.ty));
        expect(door).toBeDefined();
        expect(door.tcollection).toBe(gate);
        expect(door.tmap || door.ttravel_prompt || door.tquest).toBeFalsy();
        expect(open.has(tile(door.x, door.y))).toBe(true);
        const landing = server.checkpoints.find(cp => cp.id === checkpoint);
        expect(inBounds(landing, door.tx, door.ty)).toBe(true);
    };
    let previous = server.scenes.find(s => s.id === 600);
    lowerFloors.forEach((floor, i) => {
        checkStair(previous, floor, 49 + 2 * i, 'Woodland Folk');
        checkStair(floor, previous, 50 + 2 * i, undefined);
        expect(floor.weatherExposure).toBe('indoor');
        const scene = atmosphere.find(a => a.sceneId === String(floor.id));
        expect(scene.cycle).toBe(false);
        expect(new Set(scene.parallax.layers.map(layer => layer.factorX)).size).toBeGreaterThan(1);
        previous = floor;
    });
});

test('the Unsent guards the final chest and warns before a strike with room to dodge', () => {
    const Types = require('../../shared/js/gametypes');
    const fx = require('../../shared/js/placedfxconfig');
    const bosses = server.roamingAreas.filter(r => r.type === 'burrwood_unsent');
    expect(bosses).toMatchObject([{nb: 1, fixedLevel: 34}]);
    const [boss] = bosses;
    const final = lowerFloors.at(-1);
    expect(inBounds(final, boss.x, boss.y)).toBe(true);
    const arena = server.chestAreas.find(a => inBounds(a, boss.x, boss.y));
    const escorts = server.roamingAreas.filter(r => r !== boss && inBounds(arena, r.x, r.y));
    expect(escorts.length).toBeGreaterThanOrEqual(2);
    const kind = Types.getKindFromString(boss.type);
    expect(kind).toBe(1800000087);
    const field = placedFx.find(row => row.attackingMob === kind && row.hazard);
    expect(field).toBeDefined();
    fx.validate([field], client);
    expect(fx.phase(field, 0).kind).toBe('warning');
    expect(inBounds(arena, field.x + field.width / 2, field.y + field.height / 2)).toBe(true);
    const {placement, areaWidth, areaHeight} = field.hazard;
    expect(placement).toBe('random');
    expect(areaWidth).toBeLessThan(field.width);
    expect(areaHeight).toBeLessThan(field.height);
    // Even the largest possible overlap must leave reachable floor inside the field.
    const open = explore([]);
    let walkable = 0;
    for (let x = field.x; x < field.x + field.width; x++) {
        for (let y = field.y; y < field.y + field.height; y++) {
            if (inBounds(arena, x, y) && open.has(tile(x, y))) walkable++;
        }
    }
    expect(walkable).toBeGreaterThan(areaWidth * areaHeight);
});

test('dungeon glows follow the artwork and replace the crystal tile defaults at their exact anchors', () => {
    const fern = stamp('Long Table Glowfern')[0][0];
    const stamps = new Map([
        [876, ['jade-rim', 32, 32]], [880, ['lilac-rim', 32, 32]],
        [2037, ['crystal-violet', 24, 13]], [2040, ['crystal-teal', 24, 13]], [fern, ['crystal-fern', 24, 32]]
    ]);
    const seen = new Set();
    for (const scene of server.scenes.filter(s => s.id === 600 || lowerFloorRow(s.y))) {
        const {parallax} = atmosphere.find(a => a.sceneId === String(scene.id));
        expect(parallax.cutoutColors.length).toBeGreaterThan(0);
        for (let y = scene.y; y < scene.y + scene.h; y++) for (let x = scene.x; x < scene.x + scene.w; x++) {
            for (const gid of [].concat(client.data[tile(x, y)])) {
                if (!stamps.has(gid)) continue;
                seen.add(gid);
                const [texture, dx, dy] = stamps.get(gid);
                const matches = client.lights.filter(l => l.x === x * 16 + dx && l.y === y * 16 + dy && l.glowIntensity > 0);
                expect(matches).toHaveLength(1);
                const [light] = matches;
                expect(light.glowTexture).toBe('burrwood-' + texture);
                if (texture.startsWith('crystal-')) expect(light.animation).toBe('pulse');
                const png = fs.readFileSync(path.join(__dirname, '../../client/img/lighting', light.glowTexture + '.png'));
                expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([light.glowRadius * 2, light.glowRadius * 2]);
            }
        }
    }
    expect(seen).toEqual(new Set(stamps.keys()));
});
