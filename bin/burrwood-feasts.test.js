global.Types = {};
const {draft, decorations} = require('./burrwood-feasts');
const {SeasonalScene} = require('../server/js/seasonalscene');
const map = require('../server/maps/world_server_burrwood.json');
const worker = require('../client/js/seasonal-decorations-worker');

const getSceneAt = (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
const world = {map: {...map, getSceneAt}};
const {events} = draft(2027);
const scene = new SeasonalScene(world, events);
const packet = date => scene.packet({holidayPreview: {date}});
const art = date => packet(date).rendererExtensions.find(e => e.id === 'seasonal-decorations')?.data.decorations || [];

test('Amsterdam cutovers, including both clock changes and a single New Year handoff', () => {
    const expected = [
        ['2027-03-25T23:00:00Z', '2027-03-29T22:00:00Z'],
        ['2027-10-24T22:00:00Z', '2027-11-01T23:00:00Z'],
        ['2027-12-17T23:00:00Z', '2027-12-28T23:00:00Z'],
        ['2027-12-28T23:00:00Z', '2028-01-03T23:00:00Z']
    ];
    for (const [i, range] of expected.entries()) {
        const [start, end] = range.map(Date.parse);
        expect(art(start - 1)).toEqual(i === 3 ? events[2].decorations : []);
        expect(art(start)).toEqual(events[i].decorations);
        expect(art(end - 1)).toEqual(events[i].decorations);
        expect(art(end)).toEqual(i === 2 ? events[3].decorations : []);
    }
    expect(art(Date.parse('2027-12-31T23:00:00Z'))).toEqual(events[3].decorations);
    expect(packet(Date.parse('2027-06-01T00:00:00Z'))).toEqual({rendererExtensions: [], ambientSounds: []});
    expect(art(Date.parse('2028-12-24T12:00:00Z'))).toEqual([]);
});

test('the installed calendar switches on one running world and repeats each spring', () => {
    const {WorldDefinitions} = require('../server/js/worlddefinitions');
    const registry = new WorldDefinitions();
    require('../server/world-definitions/seasons').register(require('path').resolve(__dirname, '..'), registry);
    const scenes = registry.create({id: 'world_burrwood', map: world.map});
    const player = {};
    const active = (viewer = player) => scenes.packet(viewer).rendererExtensions.find(layer => layer.id === 'seasonal-decorations')?.data.decorations || [];
    const at = date => {jest.setSystemTime(new Date(date)); scenes.tick(); return active();};
    const [spring, autumn, christmas, newYear] = events.map(event => event.decorations);
    jest.useFakeTimers();
    try {
        expect(at('2026-12-17T22:59:59Z')).toEqual([]);
        expect(at('2026-12-17T23:00:00Z')).toEqual(christmas);
        expect(at('2026-12-28T22:59:59Z')).toEqual(christmas);
        expect(at('2026-12-28T23:00:00Z')).toEqual(newYear);
        expect(at('2027-01-03T22:59:59Z')).toEqual(newYear);
        expect(at('2027-01-03T23:00:00Z')).toEqual([]);
        expect(at('2027-03-25T22:59:59Z')).toEqual([]);
        expect(at('2027-03-25T23:00:00Z')).toEqual(spring);
        expect(at('2027-03-29T21:59:59Z')).toEqual(spring);
        expect(at('2027-03-29T22:00:00Z')).toEqual([]);
        expect(at('2027-10-24T21:59:59Z')).toEqual([]);
        expect(at('2027-10-24T22:00:00Z')).toEqual(autumn);
        expect(at('2027-11-01T22:59:59Z')).toEqual(autumn);
        expect(at('2027-11-01T23:00:00Z')).toEqual([]);
        expect(at('2027-12-24T12:00:00Z')).toEqual(christmas);
        expect(at('2028-01-01T00:00:00Z')).toEqual(newYear);
        expect(at('2028-03-26T12:00:00Z')).toEqual([]);
        expect(at('2028-04-13T22:00:00Z')).toEqual(spring);
        expect(active({holidayPreview: {date: Date.parse('2027-10-31T12:00:00Z')}})).toEqual(autumn);
        expect(active()).toEqual(spring);
    } finally {jest.useRealTimers();}
});

test.each([
    [2008, '03-20T23:00', '03-24T23:00'],
    [2024, '03-28T23:00', '04-01T22:00'],
    [2025, '04-17T22:00', '04-21T22:00'],
    [2028, '04-13T22:00', '04-17T22:00'],
    [2038, '04-22T22:00', '04-26T22:00']
])('Good Friday through Easter Monday in %i', (year, from, to) => {
    const utc = date => year + '-' + date + ':00.000Z';
    expect(draft(year).events[0].availability).toEqual({startsAt: utc(from), endsAt: utc(to)});
});

test.each(events)('$id draws only in available Burrwood scenes with no gameplay changes', async event => {
    const date = Date.parse(event.availability.startsAt);
    const {rendererExtensions, ambientSounds} = packet(date);
    const [layer, ...others] = rendererExtensions;
    expect(ambientSounds).toEqual([]);
    expect(others.map(e => e.data)).toEqual([{scenes: []}, {scenes: []}]);
    expect(event.actors).toEqual([]);
    expect(layer.data.tiles).toEqual([]);
    const renderer = worker({loadImage: async source => ({source})});
    for (const [cameraX, cameraY, sceneId] of [[72, 102, 4], [31, 744, 599], [0, 0, 1]]) {
        const view = {cameraX: cameraX * 16, cameraY: cameraY * 16, viewportWidth: 448, viewportHeight: 320, scale: 1};
        const expected = event.decorations.filter(d => getSceneAt(d.x, d.y)?.id === sceneId);
        renderer.entries(layer.data, view);
        await new Promise(resolve => setImmediate(resolve));
        expect(renderer.entries(layer.data, view)).toHaveLength(expected.length);
        expect(renderer.entries({}, view)).toEqual([]);
    }
    expect(event.decorations.filter(d => getSceneAt(d.x, d.y)?.id === 4)).toHaveLength(3);
    for (const d of event.decorations) expect([4, 599]).toContain(getSceneAt(d.x, d.y)?.id);
    for (const d of event.decorations) {
        const x = d.x * 16 + d.offsetX, y = d.y * 16 + d.offsetY;
        expect(map.doors.some(p => x < (p.x + 1) * 16 && x + d.width > p.x * 16 &&
            y < (p.y + 1) * 16 && y + d.height > p.y * 16)).toBe(false);
    }
});

test.each([...events.map(e => Date.parse(e.availability.startsAt)), Date.UTC(2027, 5, 1)])(
    'the same public decorations are sent to visitors and holders at %i', date => {
        for (const walletId of ['visitor', 'holder']) {
            const player = {walletId, x: 86, y: 117, holidayPreview: {date}};
            expect(scene.packet(player)).toEqual(packet(date));
        }
    });

test.each(['easter', 'halloween', 'christmas', 'new-year'])('%s keeps the public draft independent of the clubhouse', id => {
    const square = {scenes: [getSceneAt(86, 117)], doors: []};
    const room = {id: 599, name: 'The Long Table', x: 0, y: 732, w: 86, h: 60};
    const scenes = [...square.scenes, room];
    const door = {tx: 43, ty: 767, tcollection: 'Woodland Folk'};
    const outdoor = decorations(id, square);
    expect(outdoor).toHaveLength(3);
    expect(decorations(id, {scenes, doors: []})).toEqual(outdoor);
    expect(decorations(id, {scenes: [{...room, x: 1}], doors: [door]})).toEqual(outdoor);
    expect(decorations(id, {scenes, doors: [{...door, tcollection: 'Other'}]})).toEqual(outdoor);
    expect(decorations(id, {scenes, doors: [{...door, ty: 117}]})).toEqual(outdoor);
    const all = decorations(id, {scenes, doors: [door]});
    expect(all.slice(0, 3)).toEqual(outdoor);
    expect(all.slice(3)).toHaveLength(id === 'christmas' ? 5 : 4);
    for (const d of all.slice(3)) {
        const x = d.x * 16 + d.offsetX, y = d.y * 16 + d.offsetY;
        expect(x >= room.x * 16 && x + d.width <= (room.x + room.w) * 16).toBe(true);
        expect(y >= room.y * 16 && y + d.height <= (room.y + room.h) * 16).toBe(true);
    }
});
