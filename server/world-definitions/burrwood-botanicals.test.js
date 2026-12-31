const {plants, growing, harvest} = require('./burrwood-botanicals');
const {scenes} = require('../maps/world_server_burrwood.json');
const {nest, mice} = require('./burrwood-dormice-quest');
const {placedFx} = require('../../tools/worlds/burrwood.json');

const world = {map: {getSceneAt: (x, y) => scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)}};

test('Plumheart regrows elsewhere after 15 minutes and cannot be picked outside Plum Forest', () => {
    const player = {nftId: 'picker', x: 129, y: 957};
    const [flower] = growing(world, player, {}, 0);
    expect(flower).toMatchObject({id: 'plumheart', label: 'Pick Plumheart', water: false});
    const outside = {...player, x: 72, y: 142};
    expect(growing(world, outside, {}, 0).some(site => site.id === flower.id)).toBe(false);
    expect(harvest(world, outside, {}, flower, 0)).toBeUndefined();
    const beside = {...player, x: flower.x, y: flower.y + 1};
    const stock = harvest(world, beside, {}, flower, 0);
    expect(stock.plumheart.qty).toBe(1);
    const ready = 15 * 60000;
    expect(growing(world, beside, stock, ready - 1)).toEqual([]);
    const [next] = growing(world, beside, stock, ready);
    expect(next.id).toBe(flower.id);
    expect([next.x, next.y]).not.toEqual([flower.x, flower.y]);
    expect(harvest(world, beside, stock, flower, ready)).toBeUndefined();
});

test('Plumheart leaves room for wildlife and the dormice prompts at every possible site', () => {
    const {sites} = plants.find(({item}) => item.id === 'plumheart');
    for (const [x, y] of sites) {
        expect(world.map.getSceneAt(x, y).id).toBe(991);
        expect([...mice, nest].some(p => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= 2)).toBe(false);
        expect(placedFx.some(p => x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height)).toBe(false);
    }
});
