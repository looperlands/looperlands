const client = require('../../client/maps/world_client_burrwood.json');
const server = require('../../server/maps/world_server_burrwood.json');
const {plants} = require('../../server/world-definitions/burrwood-forage');
const {actions, placements} = require('../tiles/burrwood.json');

const woodland = [1, 2, 3, 4, 5, 6, 7, 8, 204];
const habitats = {
    briarberry: woodland,
    honeycap: woodland,
    glowmorel: [10, 405],
    mistbell: [2, 205, 206],
    emberbloom: [404, 407]
};

const blocked = new Set([...server.collisions, ...client.collisions]);
const overhead = new Set(client.high);
const tile = (x, y) => y * client.width + x;
const water = Object.keys(client.fishingTiles).map(Number);

test.each(plants)('$name grows in its native biome with a clear approach and a renewable personal yield', plant => {
    const {action, item, home} = plant;
    const definition = actions[action];
    const sites = placements.filter(p => p.action === action);
    const scenes = new Set();
    expect(definition).toMatchObject({type: 'sequence', scope: 'player', repeat: 'cooldown'});
    expect(definition.stages[0].rewards).toEqual([{item: String(plant.kind), amount: item === 'briarberry' ? 2 : 1}]);
    for (const {x, y, width, height} of sites) {
        const scene = server.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
        expect(habitats[item]).toContain(scene.id);
        scenes.add(scene.id);
        expect([width, height]).toEqual([1, 1]);
        // The 24px sprite stands on one 16px tile. Keep a clear foot position below it.
        for (const i of [tile(x, y), tile(x, y + 1)]) {
            expect(blocked.has(i)).toBe(false);
            expect(server.fishingTiles[i]).toBeUndefined();
            expect([].concat(client.data[i]).some(gid => overhead.has(gid))).toBe(false);
        }
        // Exclude the two pedestrian trail palettes in the Burrwood tilesheet.
        const ground = [].concat(client.data[tile(x, y)])[0];
        expect(ground < 22 || ground > 35).toBe(true);
        if (item === 'mistbell') {
            expect(water.some(i => Math.hypot(i % client.width - x, Math.floor(i / client.width) - y) <= 5)).toBe(true);
        }
    }
    expect(scenes.has(home)).toBe(true);
    expect(scenes.size).toBeGreaterThan(1);
});

test('rare blooms are scarcer than the food patches and all five plants have field sites', () => {
    expect(plants.map(p => p.item).sort()).toEqual(Object.keys(habitats).sort());
    const counts = Object.fromEntries(plants.map(p => [p.item, placements.filter(row => row.action === p.action).length]));
    expect(Math.max(counts.emberbloom, counts.mistbell)).toBeLessThan(Math.min(counts.briarberry, counts.honeycap, counts.glowmorel));
});
