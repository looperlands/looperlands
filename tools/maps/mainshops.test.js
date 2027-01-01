const fs = require('node:fs');
const client = require('../../client/maps/world_client_main.json');
const server = require('../../server/maps/world_server_main.json');
const worker = JSON.parse(fs.readFileSync(require.resolve('../../client/maps/world_client_main.js'), 'utf8')
    .replace(/^var mapData = /, ''));

const {width} = client;
const cell = (x, y) => y * width + x;
const steps = [-1, 1, -width, width];
const walls = [client, worker, server].map(map => new Set([...map.collisions, ...(map.blocking || [])]));

test.each([
    ['shopowner', 637, [15, 247], [153, 418], [15, 247], [148, 413], [148, 414], [159, 414]],
    ['blacksmith', 638, [63, 202], [151, 443], [63, 203], [156, 439], [154, 439], [150, 436]]
])('Main %s is reachable on foot without crossing furniture or walking out of the room',
    (kind, sceneId, entrance, doorstep, outside, npc, fixture, hearth) => {
        const [x, y] = doorstep;
        const merchant = cell(...npc);
        expect(server.staticEntities[merchant]).toBe(kind);
        const scene = client.scenes.find(s => s.id === sceneId);
        for (const map of [client, worker, server]) {
            expect(map.doors).toContainEqual(expect.objectContaining({x: entrance[0], y: entrance[1], tx: x, ty: y}));
            expect(map.doors).toContainEqual(expect.objectContaining({x, y, tx: outside[0], ty: outside[1]}));
            expect(map.scenes.find(s => s.id === sceneId)).toMatchObject(scene);
        }

        for (const blocked of walls) {
            expect(blocked.has(cell(...outside))).toBe(false);
            expect(blocked.has(cell(...fixture))).toBe(true);
            expect(blocked.has(cell(...hearth))).toBe(true);
            const reachable = new Set();
            const pending = [cell(x, y)];
            while (pending.length) {
                const tile = pending.pop();
                if (reachable.has(tile) || blocked.has(tile) || server.staticEntities[tile]) continue;
                const col = tile % width, row = Math.floor(tile / width);
                if (col < scene.x || col >= scene.x + scene.w || row < scene.y || row >= scene.y + scene.h) {
                    throw new Error('Shop floor leaks into the rest of the map');
                }
                reachable.add(tile);
                for (const step of steps) pending.push(tile + step);
            }
            expect(steps.some(step => reachable.has(merchant + step))).toBe(true);
        }
    });

test('both sides of the Main potion flask animate above the glass in sync', () => {
    const strips = new Set();
    for (let y = 243; y <= 246; y++) {
        for (const x of [14, 16]) {
            const stack = client.data[cell(x, y)];
            expect(worker.data[cell(x, y)]).toEqual(stack);
            const overlay = stack.at(-1);
            strips.add(overlay);
            for (const map of [client, worker]) {
                expect(map.high).toContain(overlay);
                expect(map.animated[overlay]).toMatchObject({l: 20, d: 100});
                expect((overlay - 1) % map.tilesetColumns).toBe(0);
            }
        }
    }
    expect(strips.size).toBe(8);
});

test.each([
    ['cauldron', 158, 412, 3, 10, 120, 'pulse'],
    ['hearth', 149, 435, 3, 8, 120, 'fire'],
    ['left torch', 147, 434, 1, 6, 110, 'fire'],
    ['right torch', 152, 434, 1, 6, 110, 'fire']
])('Main %s keeps its animated tiles in sync with a light on the base layer',
    (name, left, top, columns, length, delay, effect) => {
        for (const map of [client, worker]) {
            const strips = new Set();
            for (let y = 0; y < 2; y++) {
                for (let x = 0; x < columns; x++) {
                    // The upper right tile of the cauldron is untouched shelving.
                    if (name === 'cauldron' && y === 0 && x === 2) continue;
                    const stack = map.data[cell(left + x, top + y)];
                    expect(stack).toHaveLength(2);
                    const [base, overlay] = stack;
                    expect(map.animated[overlay]).toMatchObject({l: length, d: delay});
                    if (map.animated[overlay].direction !== 'd') {
                        expect((overlay - 1) % map.tilesetColumns + length).toBeLessThanOrEqual(map.tilesetColumns);
                    }
                    expect(strips.has(overlay)).toBe(false);
                    strips.add(overlay);
                    if (y === 1 && x === Math.floor(columns / 2)) {
                        expect(map.lightTiles[base].animation).toBe(effect);
                    }
                }
            }
        }
    });
