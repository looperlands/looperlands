const fs = require('fs');
const os = require('os');
const path = require('path');
const {execFileSync, spawnSync} = require('child_process');
const {deflateSync} = require('zlib');
let root;
beforeEach(() => {root = fs.mkdtempSync(path.join(os.tmpdir(), 'looperlands-converter-'));});
afterEach(() => fs.rmSync(root, {recursive: true, force: true}));
function conversion(source) {
    const file = path.join(root, 'map.tmx'), output = path.join(root, 'map.json');
    fs.writeFileSync(file, source);
    const converter = fs.readFileSync(path.join(__dirname, 'tmx2json.py'), 'utf8')
        .replace('from lxml import etree', 'import xml.etree.ElementTree as etree');
    return {command: ['-c', converter, file, output], output};
}
function convert(source) {
    const {command, output} = conversion(source);
    execFileSync('python3', command);
    return JSON.parse(fs.readFileSync(output, 'utf8'));
}
function reject(source, reason) {
    const {command, output} = conversion(source);
    const result = spawnSync('python3', command, {encoding: 'utf8'});
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Tile layer 'reef':");
    expect(result.stderr).toContain(reason);
    expect(fs.existsSync(output)).toBe(false);
}
test('preserves empty maps, single children, attributes and CSV normalization', () => {
    expect(convert('<map width="5" height="6"/>')).toEqual({map: {width: 5, height: 6}});
    expect(convert('<map width="5"><layer name="tiles"><data encoding="csv">1,0,2</data></layer></map>'))
        .toEqual({map: {width: 5, layer: {name: 'tiles', data: {tile: [{gid: 1}, {gid: 0}, {gid: 2}]}}}});
});
test('groups repeated and interleaved children without changing nested object shapes', () => {
    const result = convert(`<map width="2" height="2"><layer name="tiles"><data><tile gid="1"/><tile gid="0"/></data></layer>
        <objectgroup name="doors"><object id="7" x="16" y="32"><properties><property name="map" value="one"/></properties></object></objectgroup>
        <layer name="entity"><data encoding="csv">0, 0, 1, 0</data></layer></map>`);
    expect(result.map.layer).toHaveLength(2);
    expect(result.map.layer[0].data.tile).toEqual([{gid: 1}, {gid: 0}]);
    expect(result.map.layer[1].data.tile).toEqual([{gid: 0}, {gid: 0}, {gid: 1}, {gid: 0}]);
    expect(result.map.objectgroup).toEqual([{name: 'doors', object: {id: 7, x: 16, y: 32,
        properties: {property: {name: 'map', value: 'one'}}}}]);
});

function compress(gids) {
    const grid = Buffer.alloc(gids.length * 4);
    gids.forEach((gid, index) => grid.writeUInt32LE(gid, index * 4));
    return deflateSync(grid);
}
function layer(payload, {width = 2, height = 1, compression = 'zlib'} = {}) {
    return '<layer name="reef" width="' + width + '" height="' + height + '">' +
        '<data encoding="base64" compression="' + compression + '">' + payload + '</data></layer>';
}

test('reads wrapped zlib layers as ordered, unsigned little-endian GIDs, including flip bits', () => {
    const gids = [0, 7, 0x80000012, 0xe0000065, 0xffffffff];
    const payload = compress(gids).toString('base64').match(/.{1,9}/g).join('\n  ');
    const compressed = layer(payload, {width: gids.length});
    const csv = '<layer name="reef" width="5" height="1"><data encoding="csv">' + gids.join(',') + '</data></layer>';
    const object = '<objectgroup name="doors"><object id="4" x="16"><properties><property name="map" value="reef"/></properties></object></objectgroup>';
    function source(tileLayer) {
        return '<map width="5" height="1">' + object + tileLayer + '<layer name="visible"><data><tile/></data></layer></map>';
    }
    const result = convert(source(compressed));
    expect(result).toEqual(convert(source(csv)));
    expect(result.map.layer[0].data.tile).toEqual(gids.map(gid => ({gid})));
});

test.each([
    ['malformed base64', 'AA!!', 'invalid base64 tile data'],
    ['non-zlib bytes', Buffer.from('not zlib').toString('base64'), 'invalid zlib tile data'],
    ['truncated stream', compress([0, 1]).subarray(0, -2).toString('base64'), 'truncated zlib tile data'],
    ['trailing stream', Buffer.concat([compress([0, 1]), compress([2])]).toString('base64'), 'trailing bytes'],
    ['short grid', compress([0]).toString('base64'), 'expected 8 decompressed tile bytes, got 4'],
    ['oversized grid', compress(Array(4096).fill(0)).toString('base64'), 'exceeds the expected 8 bytes']
])('rejects %s without writing an export', (_name, payload, reason) => {
    reject('<map>' + layer(payload) + '</map>', reason);
});

test('rejects unknown compression, chunks, missing dimensions, and oversized declared grids', () => {
    const payload = compress([1, 0]).toString('base64');
    reject('<map>' + layer(payload, {compression: 'gzip'}) + '</map>', 'use XML, CSV, or base64 with zlib compression');
    reject('<map>' + layer(payload).replace(' encoding="base64"', '') + '</map>', 'use XML, CSV, or base64 with zlib compression');
    reject('<map>' + layer('<chunk x="0" y="0">' + payload + '</chunk>') + '</map>', 'finite layer');
    reject('<map>' + layer(payload, {width: ''}) + '</map>', 'positive layer width and height');
    reject('<map>' + layer(payload, {width: 1001, height: 1000}) + '</map>', 'exceeds 1,000,000 tiles');
});
