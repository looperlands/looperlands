const fs = require('node:fs');
const path = require('node:path');
const addChessChairs = require('./chesschairtriggers');
const clientMap = require('../../client/maps/world_client_duckville.json');
const serverMap = require('../../server/maps/world_server_duckville.json');

const isChess = entry => entry.minigame === 'chess';

test('both current Duckville map formats regenerate the same two walkable chairs', () => {
    const clientWorker = fs.readFileSync(path.join(__dirname, '../../client/maps/world_client_duckville.js'), 'utf8');
    expect(JSON.parse(clientWorker.replace(/^var mapData = /, ''))).toEqual(clientMap);
    for (const map of [clientMap, serverMap]) {
        const bare = {...map, triggers: map.triggers.filter(entry => !isChess(entry))};
        expect(addChessChairs(bare, 'duckville')).toEqual(map);
        expect(addChessChairs(bare, 'other')).toBe(bare);
    }
    const chairs = clientMap.triggers.filter(isChess);
    expect(chairs).toEqual(serverMap.triggers.filter(isChess));
    expect(chairs.map(({x, y, w, h}) => [x, y, w, h])).toEqual([[144, 140, 1, 2], [147, 140, 1, 2]]);
});

test('export fails rather than silently overlapping or blocking a chair', () => {
    const bare = {...clientMap, triggers: clientMap.triggers.filter(entry => !isChess(entry))};
    const blocked = {...bare, collisions: [...bare.collisions, 141 * bare.width + 144]};
    const overlapping = {...bare, triggers: [...bare.triggers, {id: 3, x: 147, y: 141, w: 1, h: 1}]};
    expect(() => addChessChairs(blocked, 'duckville')).toThrow(/blocked or overlaps/);
    expect(() => addChessChairs(overlapping, 'duckville')).toThrow(/blocked or overlaps/);
});
