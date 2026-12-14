global.Types = {};

const path = require('path');
const {WorldDefinitions} = require('../js/worlddefinitions');
const {createChristmasPostcardScene} = require('./christmas-postcards');
const {maps} = require('../config.json');

const root = path.resolve(__dirname, '../..');

test('every map receives the Christmas camera while Looporia stays dry', () => {
    const registry = require('./index').register(new WorldDefinitions(), {root, authored: false});
    jest.useFakeTimers();
    try {
        for (const mapId of maps) {
            const scene = registry.maps.get(mapId).find(entry => entry.id === 'christmas-postcards').createScene();
            const render = ([year, month, day, hour, minute, second]) => {
                jest.setSystemTime(Date.UTC(year, month - 1, day, hour, minute, second));
                return scene.packet();
            };
            expect(render([2026, 12, 14, 23, 59, 59])).toBeUndefined();
            const start = render([2026, 12, 15, 0, 0, 0]);
            expect(start.christmasPostcards).toBe(true);
            if (['oa', 'oaoverworld', 'oadungeon', 'oacity', 'oainteriors', 'oatenkai'].includes(mapId)) expect(start).not.toHaveProperty('christmasWeather');
            else expect(start.christmasWeather).toMatchObject({mapId, type: 'snow'});
            expect(render([2026, 12, 31, 23, 59, 59])).toMatchObject({christmasPostcards: true});
            expect(render([2027, 1, 1, 0, 0, 0])).toBeUndefined();
        }
    } finally {
        jest.useRealTimers();
    }
});

test('the holiday preview is per player and preserves outdoor and sheltered scene IDs', () => {
    jest.useFakeTimers().setSystemTime(Date.UTC(2026, 11, 3));
    try {
        const preview = {holidayPreview: {date: Date.UTC(2026, 11, 24)}};
        const main = createChristmasPostcardScene(root, 'main');
        expect(main.packet(preview).christmasWeather).toMatchObject({
            outdoorSceneIds: expect.arrayContaining(['624']),
            indoorSceneIds: expect.arrayContaining(['637', '638'])
        });
        expect(main.packet({})).toBeUndefined();
        const legacy = createChristmasPostcardScene(root, 'taikotown');
        expect(legacy.packet(preview).christmasWeather.areas).toEqual([
            {x: 0, y: 125, width: 172, height: 212}
        ]);
        expect(legacy.packet({})).toBeUndefined();
        const indoor = createChristmasPostcardScene(root, 'oainteriors').packet(preview);
        expect(indoor.christmasPostcards).toBe(true);
        expect(indoor).not.toHaveProperty('christmasWeather');
    } finally {
        jest.useRealTimers();
    }
});

test.each([
    ['m88n', '2020', '1892'],
    ['m88n2', '2065', '1970']
])('%s opts Paradise Point in and keeps the underwater cave sheltered', (mapId, outdoor, indoor) => {
    const scene = createChristmasPostcardScene(root, mapId);
    const packet = scene.packet({holidayPreview: {date: Date.UTC(2026, 11, 24)}});
    expect(packet.christmasWeather).toMatchObject({
        mapId, type: 'snow',
        outdoorSceneIds: expect.arrayContaining([outdoor]),
        indoorSceneIds: expect.arrayContaining([indoor])
    });
});
