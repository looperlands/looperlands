const fs = require('fs');
const vm = require('vm');

let MapAssets;
vm.runInNewContext(fs.readFileSync(require.resolve('./mapassets'), 'utf8'), {
    define: (_, factory) => {MapAssets = factory('{}');}
});

function landscape(mapId = 'main') {
    // Use the native sheet layout with just the pixels used in the test.
    const columns = {burrwood:64, taikotown:294, relaygate:80}[mapId] || 20;
    const tileset = {width: columns * 16, height: {burrwood:3312, taikotown:688, relaygate:320}[mapId] || 2608};
    const rgba = new Uint8ClampedArray(tileset.width * tileset.height * 4);
    let left = 0, top = 0;
    const read = jest.fn((x, y, width, height) => {
        if (width === tileset.width) return {data: rgba};
        const data = new Uint8ClampedArray(width * height * 4);
        for (let row = 0; row < height; row++) {
            const start = ((top + row) * tileset.width + left) * 4;
            data.set(rgba.subarray(start, start + width * 4), row * width * 4);
        }
        return {data};
    });
    const paint = jest.fn();
    class OffscreenCanvas {
        constructor(width, height) {Object.assign(this, {width, height});}
        getContext() {
            return {drawImage(sheet, x, y) {left = x; top = y;}, getImageData: read, putImageData: paint,
                createImageData: (width, height) => ({width, height, data: new Uint8ClampedArray(4 * width * height)})};
        }
    }
    const self = {};
    vm.runInNewContext(fs.readFileSync(require.resolve('./scenery-snow-worker'), 'utf8'), {self, OffscreenCanvas});
    const snow = self.createScenerySnow();
    const map = {mapId, width: 16, data: [], waterTrim: MapAssets.waterTrim(mapId)};
    const field = {x: 0, y: -64, width: 256, face: new Uint8Array(256 * 256)};
    function pixel(id, x, y, red, green, blue, alpha = 255) {
        const left = (id - 1) % columns * 16;
        const top = Math.floor((id - 1) / columns) * 16;
        rgba.set([red, green, blue, alpha], ((top + y) * tileset.width + left + x) * 4);
    }
    function stamp(col, row, id, red = 120, green = 75, draw = () => true, blue = 55) {
        const cell = row * map.width + col;
        (map.data[cell] ||= []).push(id);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
            if (draw(x, y)) pixel(id, x, y, red, green, blue);
        }
    }
    function slope(x, y, width, height) {
        for (let line = 0; line < height; line++) {
            const start = (y + line - field.y) * field.width + x;
            field.face.fill(40 - Math.floor(line / 2), start, start + width);
        }
    }
    function draw(cameraY = 0, depth = 1) {
        const layer = snow(field, 0, cameraY, 128, 96, depth, map, tileset);
        const {left, top, image, groundAt} = layer;
        return {groundAt, alpha: (x, y) => image.data[4 * ((y - top) * image.width + x - left) + 3]};
    }
    const materials = (x, y, world = map) => snow.materials(world, tileset, x, y, 128, 96);
    return {read, paint, stamp, pixel, slope, draw, materials};
}

test('snow reaches exposed quay paving under solid props but misses the lights, vertical faces and water', () => {
    const {draw, stamp, slope} = landscape('relaygate');
    stamp(0, 0, 44, 64, 59);
    stamp(0, 0, 1361, 25, 30, x => x >= 6 && x < 10);
    slope(6, 0, 4, 16);
    stamp(1, 0, 45, 70, 220);
    stamp(2, 0, 46, 245, 100);
    stamp(3, 0, 43);
    stamp(4, 0, 44 + 13 * 80);
    stamp(5, 0, 47, 225, 178, undefined, 141); // reflected lantern light
    stamp(6, 0, 48, 171, 142, undefined, 202); // platform lettering
    const {groundAt} = draw();
    expect(groundAt(2, 7, false)).toBe(true);
    expect(groundAt(7, 7, true)).toBe(false);
    expect(groundAt(23, 7, true)).toBe(false);
    expect(groundAt(39, 7, true)).toBe(false);
    expect(groundAt(55, 7, false)).toBe(false);
    expect(groundAt(71, 7, false)).toBe(false);
    expect(groundAt(87, 7, true)).toBe(true);
    expect(groundAt(103, 7, true)).toBe(false);
});

test.each(['main','fhf'])('%s shares its material crop with the GPU, without painting snow on a canvas', mapId => {
    const {draw, materials, stamp, read, paint} = landscape(mapId);
    stamp(0, 0, 359);
    stamp(0, 0, 181, 203, 201, x => x >= 2 && x < 15);
    const crop = materials(0, 0);
    expect(crop).toMatchObject({left:0,top:-16,width:192,height:176});
    expect(crop.data[17*crop.width+1]).toBe(1);
    expect(crop.data[17*crop.width+8]).toBe(5);
    expect(crop.groundAt(1,1,false)).toBe(true);
    expect(crop.groundAt(8,1,true)).toBe(false);
    expect(materials(47,47)).toBe(crop);
    expect(materials(48,48).left).toBe(48);
    expect(paint).not.toHaveBeenCalled();
    const original = draw();
    expect(original.groundAt(8,1,true)).toBe(crop.groundAt(8,1,true));
    expect(read).toHaveBeenCalledTimes(1);
    expect(materials(0,0,{mapId:'m88n',width:16,data:[]})).toBeUndefined();
});

test('Taiko Town grass extends into the blocked border and shows through park tree cutouts', () => {
    const {draw, stamp, read} = landscape('taikotown');
    stamp(0, 0, 606);
    stamp(1, 0, 606);
    stamp(1, 0, 12059, 75, 43, x => x >= 5);
    stamp(2, 0, 607);
    const {groundAt} = draw();
    expect(groundAt(8, 8, false)).toBe(true);
    expect(groundAt(20, 8, false)).toBe(true);
    expect(groundAt(21, 8, false)).toBe(false);
    expect(groundAt(32, 8, false)).toBe(false);
    expect(groundAt(32, 8, true)).toBe(true);
    expect(read).toHaveBeenCalledTimes(1); // Only the overlay on grass.
});

test('Taiko Town keeps the HQ logo and hotel sign clear while the exposed roof catches snow', () => {
    const {draw, materials, stamp, pixel, slope} = landscape('taikotown');
    stamp(0, 0, 1983, 133, 154);
    pixel(1983, 6, 6, 232, 24, 153);
    stamp(1, 0, 6039, 0, 0, x => x > 4);
    slope(0, 0, 32, 16);
    const {alpha} = draw();
    expect(alpha(6, 6)).toBe(0);
    expect(alpha(9, 6)).toBeGreaterThan(0);
    expect(alpha(18, 6)).toBeGreaterThan(0);
    expect(alpha(24, 6)).toBe(0);
    const {data, top, width} = materials(0, 0);
    expect(data[(6 - top) * width + 6]).toBe(3);
});

test('Burrwood snow follows exposed soil through blocked roots, path blends and shrub cutouts', () => {
    const {draw, slope, stamp, read} = landscape('burrwood');
    stamp(0, 0, 120, 0, 0, () => false); // transparent collision marker
    stamp(0, 0, 113);
    stamp(0, 0, 7331); // edge blend
    slope(3, 0, 9, 12);
    stamp(1, 0, 23);
    stamp(1, 0, 1491, 30, 95, (x, y) => y < 12 && x >= 5);
    stamp(2, 0, 36); // channel
    stamp(3, 0, 43); // open sky
    stamp(4, 0, 92);
    stamp(4, 0, 2016);
    stamp(4, 0, 1687); // animated pennant above the planks
    const {groundAt} = draw();
    expect(groundAt(2, 8, false)).toBe(true);
    expect(groundAt(3, 8, false)).toBe(false);
    expect(groundAt(3, 13, false)).toBe(true);
    for (const walkable of [true, false]) {
        expect(groundAt(20, 6, walkable)).toBe(true);
        expect(groundAt(21, 6, walkable)).toBe(false);
        expect(groundAt(21, 12, walkable)).toBe(true);
    }
    expect(groundAt(32, 0, false)).toBe(false);
    expect(groundAt(32, 0, true)).toBe(false);
    expect(groundAt(48, 0, false)).toBe(false);
    expect(groundAt(64, 0, false)).toBe(true);
    draw(49);
    expect(read).toHaveBeenCalledTimes(1);
});

test('Burrwood follows the painted bank across the channel without covering its face or foam', () => {
    const {draw, stamp, pixel} = landscape('burrwood');
    stamp(0, 0, 2);
    stamp(1, 0, 39);
    stamp(0, 0, 6887, 0, 0, () => false);
    stamp(1, 0, 6671, 0, 0, () => false);
    // The top half cuts into grass. Below the bend only a stippled edge
    // marks the strip of land extending into a blocked channel cell.
    for (let y = 0; y < 16; y++) {
        const edge = y < 8 ? 12 : 5;
        const id = y < 8 ? 6887 : 6671;
        if (y % 2) pixel(id, edge - 1, y, 123, 170, 75);
        pixel(id, edge, y, 214, 123, 58);
        pixel(id, edge + 1, y, 168, 247, 218);
        if (y < 8) for (let x = edge + 2; x < 16; x++) pixel(id, x, y, 24, 173, 173);
    }
    for (let x = 0; x < 5; x++) pixel(6671, x, 7, 18, 57, 72);
    const {groundAt} = draw();
    for (let x = 0; x < 32; x++) {
        expect(groundAt(x, 3, x < 16)).toBe(x < 12);
        expect(groundAt(x, 12, x < 16)).toBe(x < 21);
    }
});

test('Heron Steps snow follows the diagonal timber edge and the inlet beneath the crossing', () => {
    const {draw, stamp, pixel} = landscape('burrwood');
    stamp(0, 0, 24);
    stamp(0, 0, 11247, 73, 35);
    for (let y = 0; y < 12; y++) {
        for (let x = 0; x < 12 - y; x++) pixel(11247, x, y, 21, 33, 57);
    }
    stamp(1, 0, 25);
    stamp(1, 0, 11443, 0, 0, () => false);
    pixel(11443, 8, 14, 21, 33, 57);
    pixel(11443, 9, 14, 184, 124, 73);
    const {groundAt} = draw();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
        expect(groundAt(x, y, true)).toBe(x + y >= 12);
    }
    expect(groundAt(24, 14, true)).toBe(false);
    expect(groundAt(25, 14, true)).toBe(true);
    expect(groundAt(26, 14, false)).toBe(true); // Ground through transparent trim.
});

test('Burrwood boardwalk corners leave water and foam clear without masking overhead snow', () => {
    const {draw, stamp, pixel, slope} = landscape('burrwood');
    for (const [col, id] of [9446, 10311, 11885].entries()) {
        stamp(col, 0, 93);
        stamp(col, 0, id, 0, 0, () => false);
        pixel(id, 8, 14, 32, 22, 42);
        pixel(id, 9, 14, 16, 38, 55);
        pixel(id, 10, 14, 75, 189, 170);
        pixel(id, 11, 14, 17, 57, 74);
        slope(col * 16 + 11, 14, 1, 2);
    }
    const {groundAt, alpha} = draw();
    for (const x of [0, 16, 32]) {
        expect(groundAt(x + 8, 14, true)).toBe(true);
        expect(groundAt(x + 9, 14, true)).toBe(false);
        expect(groundAt(x + 10, 14, true)).toBe(false);
        expect(alpha(x + 11, 14)).toBeGreaterThan(0);
    }
});

test('a timber tip over the channel catches snow but its shadow leaves the surface underneath intact', () => {
    const {draw, stamp, pixel} = landscape('burrwood');
    stamp(0, 0, 38);
    stamp(1, 0, 24);
    for (const col of [0, 1]) stamp(col, 0, 12970, 0, 0, () => false);
    pixel(12970, 15, 12, 25, 48, 96, 184);
    pixel(12970, 15, 13, 73, 35, 52);
    const {groundAt} = draw();
    expect(groundAt(15, 12, false)).toBe(false);
    expect(groundAt(15, 13, false)).toBe(true);
    expect(groundAt(31, 12, false)).toBe(true);
});

test('the cap and planks catch snow around a post that crosses a tile boundary', () => {
    const {draw, stamp, pixel} = landscape('burrwood');
    stamp(0, 0, 11373);
    stamp(0, 1, 11437);
    pixel(11437, 11, 2, 76, 59, 74);
    pixel(11437, 5, 4, 159, 189, 68); // Foreground grass.
    const {groundAt} = draw();
    expect(groundAt(8, 12, true)).toBe(true);
    expect(groundAt(8, 15, true)).toBe(false);
    expect(groundAt(8, 16, true)).toBe(false);
    expect(groundAt(5, 20, true)).toBe(true);
    expect(groundAt(8, 23, true)).toBe(true);
    expect(groundAt(13, 16, true)).toBe(true);
});

test('the fallen log, trail map and road lamp catch snow only on their exposed upper edges', () => {
    const {draw, stamp, slope} = landscape('burrwood');
    stamp(0, 0, 1986);
    stamp(0, 1, 2050);
    stamp(1, 0, 9426);
    stamp(1, 1, 9490);
    stamp(2, 0, 9280); // lamp crossbeam
    stamp(2, 1, 9344);
    slope(0, 3, 48, 28);
    const {alpha} = draw();
    for (const x of [8, 24, 40]) {
        expect(alpha(x, 3)).toBeGreaterThan(0);
        expect(alpha(x, 5)).toBe(0);
        expect(alpha(x, 10)).toBe(0);
        expect(alpha(x, 18)).toBe(0);
    }
});

test('Burrwood keeps snow on roof turf and the top of a wheel, off the door and spokes', () => {
    const {draw, slope, stamp} = landscape('burrwood');
    stamp(0, 0, 1425); // top centre of the wheel
    stamp(1, 0, 971); // centre of the bakery, across the arch
    stamp(2, 0, 970); // sloping turf to its left
    slope(0, 0, 48, 16);
    const {alpha} = draw();
    expect(alpha(8, 0)).toBeGreaterThan(0);
    expect(alpha(8, 7)).toBe(0);
    expect(alpha(24, 8)).toBe(0);
    expect(alpha(33, 8)).toBeGreaterThan(0);
});

test('the workshop shingles cover ferns but leave the gable and exposed leaves bare', () => {
    const {draw, materials, slope, stamp} = landscape('burrwood');
    stamp(0, 0, 1903); // fern behind the right tool bay at (39, 109)
    stamp(0, 0, 9902, 120, 75, x => x >= 2);
    slope(0, 0, 16, 16);
    const {alpha} = draw();
    const {data, top, width} = materials(0, 0);
    const material = (x, y) => data[(y - top) * width + x];
    expect(material(0, 6)).toBe(3);
    expect(alpha(0, 6)).toBe(0);
    expect(material(3, 10)).toBe(0);
    expect(alpha(3, 10)).toBeGreaterThan(0);
    expect(alpha(3, 12)).toBe(0);
    expect(alpha(14, 12)).toBeGreaterThan(0);
});

test('snow stays on the upper edge of the Burrwood gate above the envelope', () => {
    const {draw, slope, stamp} = landscape();
    stamp(0, 0, 3242);
    slope(0, 0, 16, 16);
    const {alpha} = draw();
    expect(alpha(8, 0)).toBeGreaterThan(0);
    expect(alpha(8, 5)).toBe(0);
    expect(alpha(8, 14)).toBe(0);
});

test('snow caps the halls, Owl Post, bunting, oil can and flags without blanketing their fronts', () => {
    const {draw, slope, stamp} = landscape('burrwood');
    const caps = [5236, 9434, 9154, 9272, 9409, 10393, 10657];
    for (const [col, id] of caps.entries()) stamp(col, 0, id);
    slope(0, 0, 16 * caps.length, 16);
    const {alpha} = draw();
    for (const col of caps.keys()) {
        const x = col * 16 + 8;
        expect(alpha(x, 0)).toBeGreaterThan(0);
        expect(alpha(x, 7)).toBe(0);
    }
});

test('Burrwood distinguishes exposed rims from the glider face, hanging bat and moving water', () => {
    const {draw, slope, stamp, pixel} = landscape('burrwood');
    stamp(0, 0, 3521); // glider
    stamp(1, 0, 5386); // bat
    stamp(2, 0, 4225); // rock
    pixel(4225, 9, 0, 23, 194, 216); // stream
    stamp(3, 0, 4929); // pool
    slope(0, 0, 64, 16);
    const {alpha} = draw();
    for (const x of [8, 40]) {
        expect(alpha(x, 0)).toBeGreaterThan(0);
        expect(alpha(x, 7)).toBe(0);
    }
    for (const x of [24, 41, 56]) expect(alpha(x, 0)).toBe(0);
});

test('snow stays on the decking between rope posts and leaves hanging pennants clear', () => {
    const {draw, slope, stamp} = landscape('burrwood');
    stamp(0, 0, 3046);
    stamp(0, 0, 3054, 115, 65, x => x < 5);
    stamp(1, 0, 3364);
    slope(0, 0, 5, 16);
    slope(16, 0, 16, 16);
    const {alpha, groundAt} = draw();
    expect(groundAt(3, 10, true)).toBe(false);
    expect(groundAt(8, 10, true)).toBe(true);
    expect(alpha(3, 0)).toBeGreaterThan(0);
    expect(alpha(3, 10)).toBe(0);
    expect(alpha(21, 0)).toBe(0);
});

test('the mill roof catches snow above a river bend while its round window and facade stay clear', () => {
    const {draw, stamp, pixel, slope} = landscape('burrwood');
    stamp(0, 0, 36);
    stamp(0, 0, 6601, 0, 0, () => false);
    pixel(6601, 4, 1, 33, 165, 171);
    stamp(0, 0, 2012);
    stamp(1, 0, 2076);
    stamp(2, 0, 2137);
    slope(0, 0, 48, 16);
    const {alpha} = draw();
    expect(alpha(4, 1)).toBeGreaterThan(0);
    expect(alpha(24, 9)).toBe(0);
    expect(alpha(38, 6)).toBe(0);
});

test('the windmill catches snow on its upper rail without filling the lattice or hub', () => {
    const {draw, slope, stamp, read, paint} = landscape();
    stamp(0, 0, 3161);
    stamp(1, 0, 3163);
    slope(0, 0, 32, 16);
    const {alpha} = draw();
    expect(alpha(8, 1)).toBeGreaterThan(0);
    expect(alpha(8, 7)).toBe(0);
    expect(alpha(12, 14)).toBe(0);
    expect(alpha(30, 3)).toBe(0);
    draw(1);
    expect(paint).toHaveBeenCalledTimes(1);
    draw(1, .2);
    expect(paint).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledTimes(1);
});

test('exposed sand fills the blocked parts of a tent tile but the seam and flap stay legible', () => {
    const {draw, slope, stamp} = landscape();
    stamp(0, 0, 359);
    stamp(0, 0, 181, 203, 201, x => x >= 2 && x < 15);
    slope(2, 0, 13, 16);
    const {alpha, groundAt} = draw();
    expect(groundAt(1, 1, false)).toBe(true);
    expect(groundAt(8, 1, true)).toBe(false);
    expect(alpha(8, 1)).toBeGreaterThan(0);
    expect(alpha(14, 11)).toBe(0);
    expect(alpha(15, 11)).toBe(0);
});

test.each([257, 259])('snow reaches all four grass-backed corners of stone %i without covering its base', first => {
    const {draw, slope, stamp} = landscape();
    // The stone and its grass occupy the same four blocked tiles. Some placements
    // also have a ground tile underneath the fully opaque artwork.
    for (let row = 0; row < 2; row++) for (let col = 0; col < 2; col++) {
        if (row === 0) stamp(col, row, 179);
        stamp(col, row, first + row * 20 + col, 48, 180);
    }
    slope(5, 4, 22, 24);
    const {groundAt, alpha} = draw();
    for (const x of [1, 31]) for (const y of [1, 31]) {
        expect(groundAt(x, y, false)).toBe(true);
    }
    expect(groundAt(16, 25, false)).toBe(false);
    expect(alpha(16, 4)).toBeGreaterThan(0);
    expect(groundAt(35, 1, false)).toBe(false);
});

test.each(['fhf', 'wk', 'crimsonspace', 'kbb'])('%s shares the rock backing but keeps its own later artwork', mapId => {
    const {draw, stamp} = landscape(mapId);
    stamp(0, 0, 257);
    stamp(1, 0, 2118);
    const {groundAt} = draw();
    expect(groundAt(1, 1, false)).toBe(true);
    expect(groundAt(17, 1, false)).toBe(false);
});

test.each(['main', 'fhf', 'wk', 'crimsonspace', 'kbb'])('%s clips snow to the rock outline across Lavaland cliff tiles', mapId => {
    const {draw, stamp} = landscape(mapId);
    // Gravel is transparent at the outside corner, exposing the dirt below.
    // The diagonal wall continues from a blocked tile into an open one.
    stamp(0, 0, 419);
    stamp(0, 0, 1652, 145, 118, x => x >= 4);
    stamp(0, 0, 1344, 82, 79, (x, y) => y >= 4 + (x >> 1));
    stamp(1, 0, 1715);
    stamp(1, 0, 1345, 82, 79, (x, y) => y >= 12 - (x >> 1));
    stamp(2, 0, 1847);
    stamp(2, 0, 1765, 22, 22, (x, y) => x > 2 && y < 10);
    const {groundAt, alpha} = draw();
    for (let x = 0; x < 32; x++) {
        const edge = x < 16 ? 4 + (x >> 1) : 12 - ((x - 16) >> 1);
        expect(groundAt(x, edge - 1, x >= 16)).toBe(true);
        expect(groundAt(x, edge, x >= 16)).toBe(false);
        expect(alpha(x, edge)).toBeGreaterThan(0);
        expect(alpha(x, edge + 2)).toBe(0);
    }
    expect(groundAt(33, 5, false)).toBe(true);
    expect(groundAt(40, 5, true)).toBe(false);
    expect(groundAt(40, 12, false)).toBe(true);
});

test('cliff rims stay anchored across camera cache boundaries and the wall stays bare', () => {
    const {draw, stamp} = landscape();
    stamp(0, 2, 155);
    stamp(0, 3, 155);
    stamp(0, 3, 934, 80, 72, x => x < 8);
    const before = draw(47), rim = before.alpha(1, 48);
    const after = draw(48);
    expect(rim).toBeGreaterThan(0);
    expect(after.alpha(1, 48)).toBe(rim);
    expect(after.alpha(1, 54)).toBe(0);
    expect(after.groundAt(1, 54, true)).toBe(false);
    expect(after.groundAt(9, 54, false)).toBe(true);
});
