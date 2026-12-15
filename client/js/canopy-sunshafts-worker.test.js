const {enabled, heightColumns, scatter} = require('./canopy-sunshafts-worker');

const sun = {x: -1.35, y: -.4, strength: .29, sun: true};
const grove = {id: 1, weatherExposure: 'outdoor'};
const bounds = {left: 100, top: 100, width: 176, height: 128};

function terrain() {
    return {x: 0, y: 0, width: 360, height: 300, casterHeight: 65,
        face: new Uint8Array(360 * 300), ground: new Uint8Array(360 * 300)};
}

function addTree(field) {
    for (let y = 124; y < 176; y++) {
        field.ground.fill(65, y * field.width + 196, y * field.width + 221);
    }
}

function alpha({image}) {
    return Array.from(image.data).filter((_, i) => i % 4 === 3);
}

test('runs only in the outdoor Burrwood grove with sun, shadows and enhanced lighting', () => {
    expect(enabled('burrwood', grove, sun, {}, true)).toBe(true);
    expect(enabled('main', grove, sun, {}, true)).toBe(false);
    expect(enabled('burrwood', {...grove, id: 2}, sun, {}, true)).toBe(false);
    expect(enabled('burrwood', {...grove, weatherExposure: 'indoor'}, sun, {}, true)).toBe(false);
    expect(enabled('burrwood', grove, {...sun, sun: false}, {}, true)).toBe(false);
    expect(enabled('burrwood', grove, {...sun, strength: .01}, {}, true)).toBe(false);
    expect(enabled('burrwood', grove, sun, {shadows: false}, true)).toBe(false);
    expect(enabled('burrwood', grove, sun, {inspectShadowProxies: true}, true)).toBe(false);
    expect(enabled('burrwood', grove, sun, {}, false)).toBe(false);
    expect(enabled('burrwood', grove, sun, {}, true, .1)).toBe(false);
});

test('native raised canopy strips are projected into the atmospheric height grid', () => {
    const field = terrain(), levels = [];
    levels[48] = [{x: 1, y: 0, width: 2, depth: 2}];
    field.raised = [{x: 22, y: 19, flip: true, stamp: {width: 8, elevated: {levels, bottom: 2}}}];
    const heights = heightColumns(field, 16, 16, 8, 8, 4);
    expect(heights[0 * 8 + 2]).toBe(48);
    expect(heights[1 * 8 + 3]).toBe(48);
    expect(heights[0]).toBe(0);
});

test('empty height field gives no shafts; a tree creates sunlit lanes beside shadow', () => {
    const field = terrain();
    expect(alpha(scatter(field, bounds, sun)).some(a => a > 0)).toBe(false);
    addTree(field);
    const lit = alpha(scatter(field, bounds, sun));
    expect(lit.some(a => a > 20)).toBe(true);
    expect(lit.some(a => a === 0)).toBe(true);
});

test('opposite sun directions shift the computed shafts across the same map', () => {
    const field = terrain();
    addTree(field);
    const west = alpha(scatter(field, bounds, sun));
    const east = alpha(scatter(field, bounds, {...sun, x: -sun.x}));
    expect(west).not.toEqual(east);
    const weightedX = image => image.reduce((sum, a, i) => sum + a * (i % 44), 0) /
        image.reduce((sum, a) => sum + a, 0);
    expect(weightedX(west)).toBeLessThan(weightedX(east));
});
