const {WorldDefinitions} = require('../js/worlddefinitions');
const {register} = require('./new-year-beach');
const definition = require('../../tools/seasons/main.json').events.find(event => event.id === 'new-year');
afterEach(() => jest.useRealTimers());

test('the beach show follows its editable seasonal window across New Year for players already present', () => {
    const registry = new WorldDefinitions();
    register(registry, definition);
    const scene = registry.create({id: 'world_main'});
    jest.useFakeTimers();
    for (const [date, active] of [['2026-12-28T23:59:59Z', false], ['2026-12-29T00:00:00Z', true],
        ['2027-01-03T23:59:59Z', true], ['2027-01-04T00:00:00Z', false]]) {
        jest.setSystemTime(new Date(date));
        expect(scene.packet({}).rendererExtensions.map(row => row.id)).toEqual(active ? ['new-year-lanterns', 'new-year-fireworks'] : []);
    }
    const hidden = new WorldDefinitions();
    register(hidden, {...definition, enabled: false});
    jest.setSystemTime(new Date('2027-01-01T00:00:00Z'));
    expect(hidden.create({id: 'world_main'}).packet({}).rendererExtensions).toEqual([]);
});
