const fs = require('fs');
const vm = require('vm');

function fixture(connection = {}, catalog = require('../img/common/height-proxies/catalog.json')) {
    let MapAssets;
    vm.runInNewContext(fs.readFileSync(require.resolve('./mapassets'), 'utf8'), {
        define: (_, factory) => {MapAssets = factory(JSON.stringify(catalog));},
    });
    const loadMap = jest.fn(mapId => ({mapId, isLoaded: false}));
    const document = {baseURI: 'https://game.test/_client/old/'};
    const renderer = {};
    const preloader = new MapAssets(renderer, loadMap, {document, navigator: {connection}});
    return {MapAssets, preloader, loadMap, document, renderer};
}

const map = doors => ({mapId: 'main', width: 100, doors});

test('the Main beach paints through cliff gaps and covers the old animated sand lip without changing walkable land', () => {
    const {MapAssets} = fixture();
    const world = require('../maps/world_client_main.json');
    const {Field} = require('./watersurfaces');
    const field = new Field(require('../../tools/worlds/main.json').waterSurfaces, world);
    const ocean = field.wet.find(a => a.kind === 'ocean' && a.y === 298);
    const edges = MapAssets.oceanEdges('main', world, ocean);
    expect(edges).toEqual(expect.arrayContaining([
        {x: 49, y: 298, gid: 1781, sand: true}, {x: 1, y: 302, gid: 1060, sand: false}, {x: 0, y: 303, gid: 1079, sand: false}
    ]));
    for (const {x, y} of edges) expect(field.sample(x * 16 + 8, y * 16 + 15)).toBeNull();
    const partyBeach = field.wet.find(a => a.id === 'party_beach_ocean');
    expect(MapAssets.oceanEdges('main', world, partyBeach)).toEqual(expect.arrayContaining([
        {x: 91, y: 466, gid: 1781, sand: true}, {x: 92, y: 467, gid: 1051, sand: false}, {x: 93, y: 467, gid: 1094, sand: false}
    ]));
    expect(MapAssets.oceanEdges('m88n', world, ocean)).toEqual([]);
});

test('prepares the nearest valid cross-map door and hands off the same in-flight map once', () => {
    const {preloader, loadMap, MapAssets} = fixture();
    const source = map({2011: {map: 'main'}, 2012: {map: '../private'}, 2013: {map: 'external', http_redirect: 'https://example.com'},
        2014: {map: 'oadungeon', nft: 'locked'}, 2015: {map: 'other'}, 2091: {map: 'faraway'}});
    preloader.near(source, 10, 20);
    preloader.near(source, 14, 20);
    expect(loadMap.mock.calls).toEqual([['oadungeon']]);
    expect(MapAssets.tilesetId('oadungeon')).toBe('oa');
    expect(preloader.take('oadungeon')).toBe(loadMap.mock.results[0].value);
    expect(preloader.take('oadungeon')).toBeUndefined();
});

test('retains one map and bounds background loads across movement', () => {
    const {preloader, loadMap} = fixture();
    for (const mapId of ['one', 'two', 'three', 'four']) {
        preloader.near(map({2011: {map: mapId}}), 10, 20);
        loadMap.mock.results.at(-1).value.isLoaded = true;
    }
    expect(loadMap.mock.calls).toEqual([['one'], ['two'], ['three']]);
    expect(preloader.take('one')).toBeUndefined();
});

test.each([{saveData: true}, {effectiveType: '2g'}, {effectiveType: 'slow-2g'}])('skips constrained connections: %j', connection => {
    const {preloader, loadMap} = fixture(connection);
    preloader.near(map({2011: {map: 'duckville'}}), 10, 20);
    expect(loadMap).not.toHaveBeenCalled();
});

test.each(['revision', 'renderer', 'failure'])('discards a prepared map after a %s change', change => {
    const {preloader, loadMap, document, renderer} = fixture();
    preloader.near(map({2011: {map: 'duckville'}}), 10, 20);
    if (change === 'revision') document.baseURI = 'https://game.test/_client/new/';
    if (change === 'renderer') renderer.mobile = true;
    if (change === 'failure') loadMap.mock.results[0].value.loadError = new Error('offline');
    expect(preloader.take('duckville')).toBeUndefined();
});

test('legacy weather areas can render scenery heights on their own map, including the shared OA sheet', () => {
    const {MapAssets} = fixture();
    const legacy = require('../../server/world-definitions/legacy-outdoor-areas');
    for (const [mapId, {areas}] of Object.entries(legacy)) {
        const profile = MapAssets.shadowProfile(mapId);
        expect(profile?.height).toBe(MapAssets.tilesetId(mapId) + '.png');
        if (areas) expect(profile.outdoors[mapId]).toEqual(areas);
    }
    expect(MapAssets.shadowProfile('oaoverworld')).toBe(MapAssets.shadowProfile('oa'));
    expect(MapAssets.shadowProfile('m88n2').height).toBe('m88n2.png');
});

test('map scenery uses the registered tilesheet profile and its optional paint mask', () => {
    const {MapAssets} = fixture();
    expect(MapAssets.shadowProfile('main')).toEqual({height: 'main.png', paint: 'main-baked-shadows.png'});
    expect(MapAssets.shadowProfile('duckville')).toEqual({height: 'duckville.png'});
    expect(MapAssets.shadowProfile('m88n')).toEqual({height: 'm88n.png'});
    expect(MapAssets.shadowProfile('unprofiled')).toBeNull();
    const shared = fixture({}, {oa: {height: 'oa.png'}});
    expect(shared.MapAssets.shadowProfile('oadungeon')).toBe(shared.MapAssets.shadowProfile('oaoverworld'));
    expect(shared.MapAssets.shadowProfile('toString')).toBeNull();
});
