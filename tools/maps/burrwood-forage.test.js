const client = require('../../client/maps/world_client_burrwood.json');
const server = require('../../server/maps/world_server_burrwood.json');
const {plants} = require('../../server/world-definitions/burrwood-forage');
const {actions, placements} = require('../tiles/burrwood.json');

const woodland = [1, 2, 3, 4, 5, 6, 7, 8, 204];
const wetlands = [2, 205, 206];
const mushroomCaves = [10, 405];
const hotStone = [404, 407];
const habitats = {
    briarberry: woodland,
    honeycap: woodland,
    glowmorel: mushroomCaves,
    mistbell: wetlands,
    emberbloom: hotStone,
    sunplum: woodland,
    woodmint: woodland,
    reedheart: [1, 3, 4, 5, ...wetlands],
    dewmelon: wetlands,
    velvetcap: mushroomCaves,
    moonlace: [405, 406],
    copperbulb: [9, 404],
    cinderfig: hotStone
};

const common = ['briarberry', 'honeycap', 'sunplum', 'woodmint'];
const rare = ['mistbell', 'emberbloom', 'moonlace', 'copperbulb', 'cinderfig'];
const blocked = new Set([...server.collisions, ...client.collisions, ...client.blocking]);
const overhead = new Set(client.high);
const tile = (x, y) => y * client.width + x;
const water = Object.keys(client.fishingTiles).map(Number);

test.each(plants)('$name grows in its native biome with a clear approach and a renewable personal yield', plant => {
    const {action, item, home} = plant;
    const definition = actions[action];
    const sites = placements.filter(p => p.action === action);
    const scenes = new Set();
    const cooldownSeconds = common.includes(item) ? 600 : rare.includes(item) ? 1800 : 900;
    const amount = ['briarberry', 'sunplum', 'woodmint'].includes(item) ? 2 : 1;
    expect(definition).toMatchObject({type: 'sequence', scope: 'player', repeat: 'cooldown', cooldownSeconds});
    expect(definition.stages[0].rewards).toEqual([{item: String(plant.kind), amount}]);
    for (const {x, y, width, height} of sites) {
        const scene = server.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
        expect(habitats[item]).toContain(scene.id);
        scenes.add(scene.id);
        expect([width, height]).toEqual([1, 1]);
        // The 24px sprite reaches into the tile above. Leave room to stand below.
        for (const i of [tile(x, y - 1), tile(x, y), tile(x, y + 1)]) {
            expect([].concat(client.data[i]).some(gid => overhead.has(gid))).toBe(false);
        }
        for (const i of [tile(x, y), tile(x, y + 1)]) {
            expect(blocked.has(i)).toBe(false);
            expect(server.fishingTiles[i]).toBeUndefined();
        }
        // Exclude the two pedestrian trail palettes in the Burrwood tilesheet.
        const ground = [].concat(client.data[tile(x, y)])[0];
        expect(ground < 22 || ground > 35).toBe(true);
        if (['mistbell', 'reedheart', 'dewmelon'].includes(item)) {
            expect(water.some(i => Math.hypot(i % client.width - x, Math.floor(i / client.width) - y) <= 5)).toBe(true);
        }
    }
    expect(scenes.has(home)).toBe(true);
    expect(scenes.size).toBeGreaterThan(1);
});

test('scarcer ingredients have fewer patches across Burrwood', () => {
    expect(plants.map(p => p.item).sort()).toEqual(Object.keys(habitats).sort());
    const counts = Object.fromEntries(plants.map(p => [p.item, placements.filter(row => row.action === p.action).length]));
    const other = Object.keys(habitats).filter(item => !common.includes(item) && !rare.includes(item));
    const count = item => counts[item];
    expect(Math.max(...rare.map(count))).toBeLessThan(Math.min(...other.map(count)));
    expect(Math.max(...other.map(count))).toBeLessThan(Math.min(...common.map(count)));
});
