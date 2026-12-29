const fs = require('fs'), vm = require('vm'), zlib = require('zlib');

// Read the original, unfiltered RGBA rows so changes to the painted sheet
// exercise the rules rather than comparing them to a copy of the palette.
function originalSheet() {
    const png = fs.readFileSync(require.resolve('../img/1/tilesheet_burrwood.png'));
    const width = png.readUInt32BE(16), height = png.readUInt32BE(20), chunks = [];
    for (let offset = 8; offset < png.length;) {
        const size = png.readUInt32BE(offset);
        if (png.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
            chunks.push(png.subarray(offset + 8, offset + 8 + size));
        }
        offset += size + 12;
    }
    const source = zlib.inflateSync(Buffer.concat(chunks));
    const stride = 4 * width, pixels = new Uint8ClampedArray(stride * height);
    for (let y = 0; y < height; y++) {
        const start = y * (stride + 1);
        if (source[start] !== 0) throw new Error('Burrwood fixture now uses PNG row filters');
        pixels.set(source.subarray(start + 1, start + 1 + stride), y * stride);
    }
    return {width, height, pixels};
}

const self = {}, sheet = originalSheet();
class Canvas {
    getContext() { return this; }
    drawImage(source, x, y, width, height) {
        expect([x, y, width, height, this.imageSmoothingEnabled]).toEqual([0, 0, sheet.width, sheet.height, false]);
        this.data = source.pixels.slice();
    }
    getImageData() { return {data: this.data}; }
}
vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-surface-map'), 'utf8'), {self, OffscreenCanvas: Canvas});

const gpu = {
    allocate: (label, width, height) => ({width, height, destroy: jest.fn()}),
    device: {queue: {writeTexture: jest.fn(({texture}, pixels, layout, size) => {
        expect(layout.bytesPerRow).toBe(texture.width * 4);
        expect(size).toEqual([sheet.width, sheet.height]);
        texture.pixels = pixels;
    })}}
};
const materials = new self.BurrwoodSurfaceMap(gpu);
const atlas = materials.atlas(sheet);

test('ground light reaches the street and transparent corners but skips the Stump Square walls', () => {
    const map = require('../maps/world_client_burrwood.json');
    let sunlit;
    const RendererExtensions = {register: (_, extension) => {sunlit = extension;}};
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-sunlit-worker'), 'utf8'), {
        self: {...self, RendererExtensions, BurrwoodLight: require('./burrwood-light-worker')}
    });
    const tiles = [];
    for (let y = 114; y <= 116; y++) for (let x = 69; x <= 79; x++) {
        const cellid = y * map.width + x;
        for (const gid of [map.data[cellid]].flat()) {
            tiles.push({tileid: gid - 1, cellid, gridW: map.width});
        }
    }
    const sources = {tiles: tiles.reverse(), tileset: sheet};
    for (const cameraX of [66, 72]) {
        const ctx = {canvas: {width: 320, height: 224}, beginPath() {}, rect: jest.fn(), clip() {}};
        const view = {sources, cameraX: cameraX * 16 + .3, cameraY: 113 * 16 - .2};
        sunlit.clipGroundLight(ctx, view, '/img/parallax/burrwood-dapple.png');
        const covered = (x, y, dx = 8, dy = 8) => ctx.rect.mock.calls.some(([left, top, w, h]) => {
            const u = (x - cameraX) * 16 + dx, v = (y - 113) * 16 + dy;
            return u >= left && u < left + w && v >= top && v < top + h;
        });
        expect(covered(74, 114)).toBe(false);
        // The doorstep ends halfway through the tile. The next pixel is street.
        expect(covered(74, 115, 8, 7)).toBe(false);
        expect(covered(74, 115, 8, 8)).toBe(true);
        expect(covered(74, 116)).toBe(true);
        expect(covered(78, 114, 6)).toBe(false);
        expect(covered(78, 114, 7)).toBe(true);
        expect(covered(79, 114)).toBe(true);
        ctx.rect.mockClear();
        sunlit.clipGroundLight(ctx, view, '/img/parallax/mist.png');
        expect(ctx.rect).not.toHaveBeenCalled();
    }
});

function pixel(x, y) {
    const i = (y * atlas.width + x) * 4;
    const [material, luma, detail, alpha] = atlas.pixels.subarray(i, i + 4);
    return {material, luma, detail, alpha};
}
const centre = gid => pixel(((gid - 1) % 64) * 16 + 8, Math.floor((gid - 1) / 64) * 16 + 8);

test('a single material covers each floor pixel and only opaque portions hide lower tiles', () => {
    let mismatches = 0;
    for (let i = 3; i < sheet.pixels.length; i += 4) {
        if (atlas.pixels[i] !== (sheet.pixels[i] >= 128 ? 255 : 0)) mismatches++;
    }
    expect(mismatches).toBe(0);
    expect([1, 15, 113, 22, 29, 50, 92, 99, 36, 106, 12913, 12921, 13041].map(id => centre(id).material))
        .toEqual([1, 1, 1, 2, 2, 3, 4, 9, 10, 10, 3, 12, 4]);
    expect(centre(92).detail).toBe(0);
    expect(centre(50).detail).toBe(0);
});

test('the painted fishing platform stays flat wood across both rows, stopping at the parcel cart', () => {
    for (const id of [2016, 2017, 2018, 2019, 2080, 2081, 2082, 2083]) {
        expect(centre(id)).toMatchObject({material: 4, detail: 0, alpha: 255});
    }
    expect(centre(2020)).not.toMatchObject({material: 4, detail: 0});
});

test('one diagonal crossing contains water, a walkable deck, fasteners and transparent shadows', () => {
    expect(pixel(880, 2784).material).toBe(10);
    expect(pixel(883, 2787)).toMatchObject({material: 4, detail: 0});
    expect(pixel(893, 2791).material).toBe(7);
    expect(pixel(272, 3232)).toEqual({material: 0, luma: 0, detail: 0, alpha: 0});
    expect(pixel(285, 3232)).toMatchObject({material: 4, alpha: 255});
});

test('trees and ferns have a continuous bend gradient across tile boundaries', () => {
    expect(pixel(41, 117).material).toBe(5);
    expect(pixel(41, 117).detail).toBeGreaterThan(pixel(41, 161).detail);
    expect(pixel(40, 198)).toMatchObject({material: 11, detail: 0});
    expect(pixel(758, 473).material).toBe(6);
    expect(pixel(758, 473).detail).toBeGreaterThan(pixel(749, 491).detail);
});

test('workshop walls, teal doors and waterfall rocks stay distinct from walkable floors and water', () => {
    expect(pixel(267, 552).material).toBe(8);
    expect(pixel(304, 569)).toMatchObject({material: 4, detail: 255});
    expect(pixel(436, 312)).toMatchObject({material: 4, detail: 255});
    expect(pixel(1012, 2332).material).toBe(8);
    expect(pixel(1012, 2332).luma).toBeGreaterThan(pixel(1010, 2326).luma);
    expect(pixel(139, 1071).material).toBe(10);
    expect(pixel(170, 1075)).toMatchObject({material: 3, detail: 255});
    expect(pixel(918, 3273).material).toBe(12);
});

test('tileset changes release the previous texture and resample scaled sheets once at native size', () => {
    const other = new self.BurrwoodSurfaceMap(gpu);
    const first = other.atlas(sheet);
    expect(other.atlas(sheet)).toBe(first);
    const next = other.atlas({...sheet, width: sheet.width * 3, height: sheet.height * 3});
    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(next).not.toBe(first);
    other.destroy();
    other.destroy();
    expect(next.destroy).toHaveBeenCalledTimes(1);
});
