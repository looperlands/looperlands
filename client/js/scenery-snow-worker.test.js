const fs = require('fs');
const vm = require('vm');

let MapAssets;
vm.runInNewContext(fs.readFileSync(require.resolve('./mapassets'), 'utf8'), {
    define: (_, factory) => {MapAssets = factory('{}');}
});

function landscape(mapId = 'main', profile = false) {
    // Use the native sheet layout with just the pixels used in the test.
    const columns = {burrwood:64, taikotown:294}[mapId] || 20;
    const tileset = {width: columns * 16, height: {burrwood:3312, taikotown:688}[mapId] || 3000};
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
    if (profile) {
        for (const script of ['surface-material-style-worker', 'burrwood-surface-map']) {
            vm.runInNewContext(fs.readFileSync(require.resolve('./' + script), 'utf8'), {self, OffscreenCanvas});
        }
    }
    vm.runInNewContext(fs.readFileSync(require.resolve('./scenery-snow-worker'), 'utf8'), {self, OffscreenCanvas});
    const snow = self.createScenerySnow();
    const map = {mapId, width: 16, data: [], waterTrim: MapAssets.waterTrim(mapId)};
    const field = {x: 0, y: -64, width: 256, face: new Uint8Array(256 * 256)};
    function pixel(id, x, y, red, green, blue, alpha = 255) {
        const left = (id - 1) % columns * 16;
        const top = Math.floor((id - 1) / columns) * 16;
        rgba.set([red, green, blue, alpha], ((top + y) * tileset.width + left + x) * 4);
    }
    function stamp(col, row, id, red = 120, green = 75, draw = () => true) {
        const cell = row * map.width + col;
        (map.data[cell] ||= []).push(id);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
            if (draw(x, y)) pixel(id, x, y, red, green, 55);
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
    const materials = (x, y, world = map, width = 128) => snow.materials(world, tileset, x, y, width, 96);
    return {read, paint, stamp, pixel, slope, draw, materials, map};
}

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

test('Burrwood keeps snow on top rims, off the roof interior, door and spokes', () => {
    const {draw, slope, stamp} = landscape('burrwood');
    stamp(0, 0, 1425); // top centre of the wheel
    stamp(1, 0, 971); // centre of the bakery, across the arch
    stamp(2, 0, 970); // sloping turf to its left
    slope(0, 0, 48, 16);
    const {alpha} = draw();
    expect(alpha(8, 0)).toBeGreaterThan(0);
    expect(alpha(8, 7)).toBe(0);
    expect(alpha(24, 8)).toBe(0);
    expect(alpha(33, 8)).toBe(0);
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
    expect(alpha(3, 10)).toBe(0);
    expect(alpha(3, 12)).toBe(0);
    expect(alpha(14, 12)).toBe(0);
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


test('wood appearance is packed into the existing crop without changing snow geometry', () => {
    const {draw, materials, stamp, pixel} = landscape('burrwood', true);
    stamp(0, 0, 24);
    stamp(0, 0, 11822, 184, 124, () => false);
    pixel(11822, 3, 5, 184, 124, 73); // existing bridge palette
    pixel(11822, 4, 5, 75, 189, 170); // water
    pixel(11822, 5, 5, 159, 189, 68); // grass
    pixel(11822, 6, 5, 73, 35, 52, 184); // contact shadow
    const crop = materials(0, 0);
    expect([3,4,5,6].map(x => crop.materialAt(x, 5))).toEqual([4,0,0,2]);
    expect([3,4,5,6].map(x => crop.groundAt(x, 5, true))).toEqual([true,false,true,true]);
    expect(draw().groundAt(3,5,true)).toBe(true);
    expect(crop.data[(5-crop.top)*crop.width+3] & 15).toBe(1);
    expect(crop.data[(5-crop.top)*crop.width+3] >>> 4).toBe(4);
});

test('swept profile tags paths but never confuses bank grass or water with a cleared path', () => {
    const {materials,stamp,pixel}=landscape('burrwood',true);
    stamp(0,0,24);
    stamp(1,0,7);
    stamp(2,0,38);
    stamp(0,0,11822,184,124,()=>false);
    pixel(11822,3,5,184,124,73);
    pixel(11822,4,5,75,189,170);
    pixel(11822,5,5,159,189,68);
    const crop=materials(0,0);
    expect(crop.materialAt(1,1)).toBe(2);
    expect(crop.materialAt(3,5)).toBe(4);
    expect(crop.materialAt(4,5)).toBe(0);
    expect(crop.materialAt(5,5)).toBe(0);
    expect(crop.materialAt(20,1)).toBe(0);
    expect(crop.groundAt(33,1,true)).toBe(false);
    expect(crop.sweepAt(1,1)).toBeGreaterThan(0);
    expect(crop.sweepAt(20,1)).toBeLessThan(0);
});

test('canopy decks have a visual-only route tag in the three canopy regions, not the high rail or blocked fascia', () => {
    const current=landscape('burrwood',true), original=landscape('burrwood',false);
    for(const l of [current, original]){
        // Deck families are only enabled in canopy rows 160..259.
        l.stamp(0,160,3046);
        l.stamp(1,160,3110);
        l.stamp(2,160,3174);
        l.stamp(3,160,3238);
        l.stamp(4,160,3302); // outer fascia, not deck
        l.stamp(5,160,3062); // vertical family
        l.stamp(6,160,3127);
        l.stamp(7,160,9473); // high railing on its own
        l.stamp(0,159,3110); // same art outside canopy: no visual tag
        l.pixel(3062,5,5,120,75,55,0); // transparent pixel
    }
    const a=original.materials(0,160*16), b=current.materials(0,160*16);
    const y=160*16+8;
    expect([0,1,2,3,4,5,6,7].map(x=>b.materialAt(16*x+8,y))).toEqual([0,4,4,0,0,4,4,0]);
    expect(b.materialAt(8,160*16+12)).toBe(4);
    expect(b.materialAt(3*16+8,160*16+3)).toBe(4);
    expect(b.materialAt(5*16+5,160*16+5)).toBe(0);
    expect(b.materialAt(8,159*16+8)).toBe(0);
    for(let i=0;i<b.data.length;i++) expect(b.data[i]&15).toBe(a.data[i]);
    for(let x=0;x<128;x++) for(const walkable of [true,false]) {
        expect(b.groundAt(x,y,walkable)).toBe(a.groundAt(x,y,walkable));
    }
});

test('only the two light sand path families and matching shoreline pixels are cleared, not dark natural sand', () => {
    const {materials,stamp,pixel}=landscape('burrwood',true);
    stamp(0,0,15,199,143); stamp(1,0,21,199,143);
    stamp(2,0,22,237,185); stamp(3,0,29,236,193);
    stamp(4,0,24,237,185);
    stamp(4,0,6671,0,0,()=>false);
    pixel(6671,0,0,199,143,73); // dark sand
    pixel(6671,1,0,237,185,116); // path sand
    pixel(6671,2,0,236,193,117); // second path sand
    pixel(6671,3,0,168,247,218); // shore foam
    const crop=materials(0,0);
    expect([8,24,40,56].map(x=>crop.materialAt(x,8))).toEqual([0,0,2,2]);
    expect([64,65,66,67].map(x=>crop.materialAt(x,0))).toEqual([0,2,2,0]);
    expect([8,24,40,56,64,65,66].every(x=>crop.groundAt(x,0,true))).toBe(true);
    expect(crop.groundAt(67,0,true)).toBe(false);
});

test('Main snow clears authored Town routes, not the same sand in natural Desert, Graveyard or beach placements', () => {
    const current = landscape('main', true), original = landscape('main', false);
    for (const sample of [current, original]) {
        sample.map.sceneBounds = [
            {id:624,x:0,y:0,width:4,height:3}, {id:628,x:4,y:0,width:4,height:3},
            {id:630,x:8,y:0,width:2,height:3}, {id:627,x:10,y:0,width:2,height:3},
            {id:629,x:12,y:0,width:2,height:3}
        ];
        for (let x=0;x<14;x++) sample.stamp(x,0,15,222,193);
        sample.stamp(1,0,155,33,178,x=>x>=8); // opaque grass leaves exposed sand on one side
        sample.stamp(2,0,415,150,151); // paved courtyard
        sample.stamp(3,0,2135,130,130); // farm floor overrides natural pale sand
        sample.stamp(5,0,552,157,126); // intentional Forest trail
        sample.stamp(6,0,552,157,126);
        sample.stamp(6,0,117,25,158,x=>x>=8); // grass trim over brown trail
        sample.stamp(9,0,552,157,126); // same brown art in Desert
        sample.stamp(11,0,359,215,203); // natural beach sand
        sample.stamp(13,0,552,157,126); // same brown art in Graveyard
    }
    const before = original.materials(0,0,original.map,224), after = current.materials(0,0,current.map,224);
    expect([8,17,28,40,56,72,88,97,108,136,152,168,184,200,216].map(x=>after.materialAt(x,8)))
        .toEqual([2,2,0,2,0,0,3,3,0,0,0,0,0,0,0]);
    expect(after.sweepAt(8,8)).toBeGreaterThan(0);
    expect(after.sweepAt(136,8)).toBeLessThan(0);
    for(let i=0;i<before.data.length;i++) expect(after.data[i]&15).toBe(before.data[i]&15);
});

test('Main bridge planks and Beach pier interiors keep route tags off guardrails and posts', () => {
    const current = landscape('main',true), original = landscape('main',false);
    for (const sample of [current,original]) {
        sample.map.sceneBounds = [{id:627,x:0,y:0,width:16,height:4}];
        sample.stamp(0,0,7); // rail
        sample.stamp(1,0,8); sample.stamp(2,0,9); sample.stamp(3,0,10); // rail
        sample.stamp(4,0,3331); sample.stamp(5,0,3332); sample.stamp(6,0,3333);
        sample.stamp(7,0,3430); sample.stamp(8,0,3432); // sign vs deck
        sample.stamp(9,0,3452); sample.stamp(10,0,3469); // lower post
        sample.pixel(3332,6,6,160,91,61,0);
    }
    const before=original.materials(0,0),after=current.materials(0,0);
    expect([8,24,40,56,68,76,88,100,108].map(x=>after.materialAt(x,8))).toEqual([0,4,4,0,0,4,4,4,0]);
    expect(after.materialAt(7*16+8,4)).toBe(4); // the visible sign is not buried
    expect(after.materialAt(8*16+8,8)).toBe(4);
    expect(after.materialAt(9*16+8,8)).toBe(4);
    expect(after.materialAt(10*16+3,8)).toBe(0); // outer post rim
    expect(after.materialAt(10*16+8,14)).toBe(0);
    expect(after.materialAt(5*16+6,6)).toBe(0);
    for(let i=0;i<before.data.length;i++) expect(after.data[i]&15).toBe(before.data[i]&15);
});

test('Main snow classification is isolated from other worlds reusing its atlas', () => {
    const sample=landscape('fhf',true);
    sample.map.sceneBounds=[{id:624,x:0,y:0,width:16,height:16}];
    sample.stamp(0,0,15);
    sample.stamp(1,0,8);
    const crop=sample.materials(0,0);
    expect(crop.materialAt(8,8)).toBe(0);
    expect(crop.materialAt(24,8)).toBe(0);
    expect(crop.sweepAt).toBeUndefined();
});

test('Main raised roof and tree snow catches the upper ridge while classic shared-atlas maps retain the legacy profile', () => {
    const main=landscape('main',true), classic=landscape('fhf',true);
    for(const sample of [main,classic]){
        sample.stamp(0,0,45);
        sample.slope(0,0,16,16);
    }
    const a=main.draw(), b=classic.draw();
    expect(a.alpha(8,0)).toBeGreaterThan(0);
    expect(a.alpha(8,5)).toBeGreaterThan(0);
    expect(a.alpha(8,10)).toBe(0);
    expect(b.alpha(8,10)).toBeGreaterThan(0);
});
