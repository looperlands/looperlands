const Art = require('./christmaspostcard-art');
const image = {width: 1440, height: 900};

test('zoom narrows the source frame, keeping the focus and whole-pixel boundaries', () => {
    const focus = {x: 730, y: 460};
    const normal = Art.framePhoto(image.width, image.height, focus, Art.defaultFraming);
    const detail = Art.framePhoto(image.width, image.height, focus, {...Art.defaultFraming, zoom: 3});
    expect(detail.crop[2]).toBeLessThan(normal.crop[2]);
    expect(detail.crop.every(Number.isInteger)).toBe(true);
    expect(detail.hero.x).toBeCloseTo(normal.hero.x, -1);
});

test('panning away from a player at the edge works immediately and cannot expose empty pixels', () => {
    const focus = {x: 10, y: 12};
    const settings = {...Art.defaultFraming, zoom: 2};
    const before = Art.framePhoto(image.width, image.height, focus, settings).crop;
    expect(before[0]).toBe(0);
    const eased = Art.panPhoto(image, focus, settings, .1, .1);
    expect(Art.framePhoto(image.width, image.height, focus, eased).crop[0]).toBeGreaterThan(0);
    const full = Art.panPhoto(image, focus, eased, 4, 4);
    const {crop: [left, top, width, height], hero} = Art.framePhoto(image.width, image.height, focus, full);
    expect(left + width).toBe(image.width);
    expect(top + height).toBe(image.height);
    expect(hero).toBeUndefined();
    const back = Art.panPhoto(image, focus, full, -.1, -.1);
    expect(Art.framePhoto(image.width, image.height, focus, back).crop[0]).toBeLessThan(left);
});

test('wide framing without a player stays inside a portrait source', () => {
    const [left, top, width, height] = Art.framePhoto(300, 900, null, {...Art.defaultFraming, zoom: 0}).crop;
    expect(left).toBe(0);
    expect(width).toBe(300);
    expect(top).toBeGreaterThan(0);
    expect(top + height).toBeLessThan(900);
});
