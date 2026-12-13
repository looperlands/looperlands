const fs = require('fs');
const Water = require('../../client/js/watersurfaces');
const {waterSurfaces} = require('../worlds/main.json');
const client = require('../../client/maps/world_client_main.json');
const server = require('../../server/maps/world_server_main.json');
const script = fs.readFileSync(require.resolve('../../client/maps/world_client_main.js'), 'utf8');
const worker = JSON.parse(script.replace(/^var mapData = /, ''));

const field = new Water.Field(waterSurfaces, client);
const walls = [client, worker, server].map(map => new Set([...map.collisions, ...map.blocking || []]));

function checkTile(x, y, blocked, lake) {
    const index = y * client.width + x;
    expect(worker.data[index]).toEqual(client.data[index]);
    for (const grid of walls) expect(grid.has(index)).toBe(blocked);
    for (const map of [client, worker, server]) {
        expect(map.fishingTiles[index]).toBe(lake);
        expect(map.baseFishingTiles[index]).toBe(lake);
    }
}

function atFeet(x, y) {
    return field.sample(x * Water.tile + 8, y * Water.tile + 15);
}

test('Main beach turtles roam on sand and in the ocean clear of the dock and fishing tiles', () => {
    const turtles = server.roamingAreas.filter(area => ['m88nbabyturtle', 'm88ndaddyturtle'].includes(area.type));
    const sandAndSurf = [299, 300, 319, 320, 339, 359, 400, 1781];
    const habitats = new Set();
    for (const area of turtles) {
        expect(area.nb).toBeGreaterThan(0);
        for (let y = area.y; y < area.y + area.height; y++) {
            for (let x = area.x; x < area.x + area.width; x++) {
                checkTile(x, y, false, undefined);
                const index = y * server.width + x;
                expect(server.staticEntities[index]).toBeUndefined();
                const water = atFeet(x, y);
                if (!water) expect(sandAndSurf).toContain(Water.topTile(client.data[index]));
                habitats.add(water?.area.id ?? 'sand');
            }
        }
    }
    expect(habitats).toEqual(new Set(['sand', 'beach_ocean']));
});

test.each([
    ['Beach', 60, 298],
    ['Party Beach', 52, 466]
])('%s has a dry path to all seven fishing spots and room to swim around the dock', (_, center, shore) => {
    const edge = shore + 8;
    for (let y = shore; y < edge; y++) {
        const radius = y < shore + 5 ? 1 : 3;
        for (let x = center - radius; x <= center + radius; x++) {
            checkTile(x, y, false, undefined);
            expect(atFeet(x, y)).toBeNull();
            // The animated surf renders over static tiles even when placed below the planks.
            const stack = [].concat(client.data[y * client.width + x]);
            expect(stack.some(gid => client.animated[gid])).toBe(false);
        }
    }

    for (let x = center - 3; x <= center + 3; x++) {
        checkTile(x, edge, true, 'mainCoast');
        expect(atFeet(x, edge)?.depth).toBeGreaterThan(0);
    }

    for (const x of [center - 4, center + 4]) {
        for (let y = shore + 1; y <= edge + 1; y++) {
            checkTile(x, y, false, y === shore + 2 ? 'mainCoast' : undefined);
            expect(atFeet(x, y)?.depth).toBeGreaterThan(0);
        }
    }
});
