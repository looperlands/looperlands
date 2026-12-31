global.Types = {};
const fs = require('fs');
const path = require('path');
const config = require('../../client/js/ambientconfig');
const assets = require('../../server/js/localambientassets');
const root = path.resolve(__dirname, '../..');

test('Main ambience and the weather recording are playable by the positional mixer', () => {
    const map = require('../../client/maps/world_client_main.json');
    const {ambientSounds} = require('../worlds/main.json');
    config.validate(ambientSounds, map);
    assets.validateReferences(root, ambientSounds);
    const rain = fs.readFileSync(path.join(root, 'client/audio/ambient', config.presets.rain.file));
    expect(assets.inspect(rain)).toBeGreaterThan(10);
});

test.each([
    ['main', 'market-square', 38, 213], // Burrwood portal
    ['main', 'smithy', 151, 443],
    ['main', 'potion-kettle', 153, 418],
    ['main', 'jetty', 60, 299],
    ['main', 'jetty', 52, 466],
    ['burrwood', 'paddling-ducks', 39, 143],
    ['burrwood', 'paddling-ducks', 14, 509],
    ['burrwood', 'serving-table', 149, 480],
    ['burrwood', 'serving-table', 147, 439]
])('%s %s is audible from the approach at (%i, %i)', (mapId, recording, x, y) => {
    const map = require('../../client/maps/world_client_' + mapId + '.json');
    const {ambientSounds} = require('../worlds/' + mapId + '.json');
    const cell = y * map.width + x;
    expect(map.collisions.includes(cell) || map.blocking.includes(cell)).toBe(false);
    const nearby = ambientSounds.filter(row => row.preset.startsWith('upload:' + mapId + '-' + recording + '--'));
    expect(nearby.some(row => config.spatial(row, {x, y}).gain > .1)).toBe(true);
});

test.each([
    ['main', 'first checkpoint', 'water', [{x: 14, y: 210}, {x: 22, y: 211}]],
    ['burrwood', 'west path through Stump Square', 'upload:burrwood-oak-canopy--', [{x: 56, y: 98}, {x: 61, y: 98}]]
])('%s ambience reaches both ends of the %s', (mapId, route, preset, listeners) => {
    const {ambientSounds} = require('../worlds/' + mapId + '.json');
    const sources = ambientSounds.filter(row => row.preset.startsWith(preset));
    for (const listener of listeners) {
        expect(sources.some(row => config.spatial(row, listener).gain > .05)).toBe(true);
    }
});
