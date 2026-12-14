const fs = require('fs');
const vm = require('vm');
global.Types = {};
const processMap = require('./processmap');
let assets;
vm.runInNewContext(fs.readFileSync(require.resolve('../../client/js/mapassets'), 'utf8'), {
    define: (_, factory) => {
        assets = factory('{}', JSON.stringify(require('../../client/img/common/terrain-decorations.json')));
    }
});

function exportMap(mode, rule) {
    const property = {name: 'terrainDecoration', value: JSON.stringify(rule)};
    return processMap({map: {width: 2, height: 2, tilewidth: 16, layer: [], objectgroup: [],
        tileset: [{name: 'tilesheet', tilecount: 10, tile: [{id: 8, properties: {property}}]}]}}, {mode});
}

test('Tiled uses local IDs and exports only client metadata', () => {
    const rule = {on: [0, 4], chance: 0.2, mirror: true};
    expect(exportMap('client', rule).terrainDecorations).toEqual([{...rule, tile: 8}]);
    expect(exportMap('server', rule)).toEqual(exportMap('server', {...rule, chance: 1}));
    expect(() => exportMap('client', {...rule, chance: 12})).toThrow(/terrainDecoration/);
});

test('only a bare matching base can win, without changing gameplay data or directional art', () => {
    const rule = {on: [0], tile: 8, chance: 1};
    const map = {width: 3, data: [1, 2, [1, 3], 0x80000001, 0, 1], collisions: [1],
        terrainDecorations: [{...rule, tile: 4, chance: 0}, rule, {...rule, tile: 9}]};
    const original = JSON.stringify(map);
    const hit = {tile: 8, base: 0, turns: 0, mirror: false};
    expect(assets.terrainDecorations('custom', map)).toEqual({0: hit, 5: hit});
    expect(JSON.stringify(map)).toBe(original);
});

test('placement and allowed transforms survive reload and map resize', () => {
    const rule = {on: [0], tile: 4, chance: 0.2, rotate: true, mirror: true};
    const draw = width => assets.terrainDecorations('custom', {width, data: Array(width * 50).fill(1), terrainDecorations: [rule]});
    const first = draw(50), wider = draw(60);
    expect(draw(50)).toEqual(first);
    expect(Object.keys(first).length).toBeGreaterThan(400);
    expect(Object.keys(first).length).toBeLessThan(600);
    expect(new Set(Object.values(first).map(d => d.turns + ':' + d.mirror)).size).toBe(8);
    for (const [index, value] of Object.entries(first)) expect(wider[Math.floor(index / 50) * 60 + index % 50]).toEqual(value);
});

test.each(Object.keys(require('../../client/img/common/terrain-decorations.json')))('%s pilot matches its own terrain', id => {
    const map = require('../../client/maps/world_client_' + id + '.json');
    const result = assets.terrainDecorations(id, map);
    expect(Object.keys(result).length).toBeGreaterThan(10);
    for (const [index, decoration] of Object.entries(result)) {
        expect(map.data[index]).toBe(decoration.base + 1);
        expect(decoration.turns).toBe(0);
    }
});
