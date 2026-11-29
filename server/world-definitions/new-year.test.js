global.Types = {};
const {WorldDefinitions} = require('../js/worlddefinitions');
const {register} = require('./new-year');
const pack = require('../../tools/seasons/main.json').events.find(event => event.id === 'new-year');
const globalShow = 'new-year-world-fireworks';
const beachShow = ['new-year-lanterns', 'new-year-fireworks'];
afterEach(() => jest.useRealTimers());

test('connected worlds receive the two-day overlay at the UTC boundaries of each recurring season', () => {
    const registry = new WorldDefinitions();
    register(registry, pack, ['main', 'oainteriors', 'duckville']);
    const worlds = ['main', 'oainteriors', 'duckville'].map(map => registry.create({id: 'world_' + map}));
    const ids = world => world.packet({}).rendererExtensions.map(extension => extension.id);
    jest.useFakeTimers();
    for (const [date, main, elsewhere] of [
        ['2026-12-28T23:59:59Z', [], []],
        ['2026-12-29T00:00:00Z', beachShow, []],
        ['2026-12-30T23:59:59Z', beachShow, []],
        ['2026-12-31T00:00:00Z', [...beachShow, globalShow], [globalShow]],
        ['2027-01-01T23:59:59Z', [...beachShow, globalShow], [globalShow]],
        ['2027-01-02T00:00:00Z', beachShow, []],
        ['2027-01-04T00:00:00Z', [], []],
        ['2027-12-31T00:00:00Z', [...beachShow, globalShow], [globalShow]]
    ]) {
        jest.setSystemTime(new Date(date));
        expect(worlds.map(ids)).toEqual([main, elsewhere, elsewhere]);
    }
});

test('only the main map designates Party Beach as a competing show', () => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T00:00:00Z'));
    const registry = new WorldDefinitions();
    // The normal registry uses the full map catalog, including maps with no seasonal source.
    const root = require('path').resolve(__dirname, '../..');
    require('./seasons').register(root, registry);
    for (const map of require('../config.json').maps) {
        const definition = registry.maps.get(map).find(row => row.id === 'new-year');
        const effects = definition.createScene().packet().rendererExtensions;
        expect(effects.filter(extension => extension.id === globalShow)).toEqual([{
            id: globalShow, script: 'new-year-world-worker.js',
            data: map === 'main' ? {headlineSceneId: 633} : map === 'duckville' ? {outdoorSceneIds: [740, 742, 743]} : {}
        }]);
    }
});

test.each([
    {...pack, enabled: false},
    {...pack, availability: {annual: {start: '01-02', end: '01-04'}}}
])('the main event switch and schedule control the display everywhere', definition => {
    jest.useFakeTimers().setSystemTime(new Date('2027-01-01T00:00:00Z'));
    const registry = new WorldDefinitions();
    register(registry, definition, ['main', 'm88n2']);
    for (const map of ['main', 'm88n2']) {
        expect(registry.create({id: 'world_' + map}).packet({}).rendererExtensions).toEqual([]);
    }
});
