const createPlacement = require('./wildlife-worker');
const water = require('./watersurfaces');

// One visible point near the left edge of an otherwise transparent animation.
function scene(areas = {}, points = [18, 12]) {
    let now = 0;
    const placement = createPlacement({WaterSurfaces: water});
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    return (e, capture = true) => {
        now += 20;
        const view = {scale: 2, viewportWidth: 320, viewportHeight: 240, cameraX: 0, cameraY: 0,
            waterArea: id => areas[id], photoSubjects: capture ? [] : undefined};
        const left = e.x - e.sprite.frameWidth / 2, top = e.y - e.sprite.frameHeight;
        const box = placement(e, view)?.(points, left * view.scale, top * view.scale);
        const x = box ? box.left / view.scale : left, y = box ? box.top / view.scale : top;
        return {x: x + 18, y: y + 12, subjects: view.photoSubjects};
    };
}

afterEach(() => jest.restoreAllMocks());

test('a sprite on the right of a scaled view stays in the camera frame', () => {
    const draw = scene();
    const bird = {id: 'robin', x: 288, y: 190, scale: 1, sprite: {frameWidth: 24, frameHeight: 24}};
    expect(draw(bird).subjects).toEqual([{id: 'fx:robin', points: [588, 356]}]);
    expect(draw({...bird, x: 400}).subjects).toEqual([]);
});

test.each(['swim', 'hop', 'scurry'])('%s moves away from the visible animal and the shutter follows it back', avoid => {
    const draw = scene();
    const actor = {id: 'friend', x: 120, y: 120, scale: 1, react: true, sprite: {frameWidth: 144, frameHeight: 96, avoid}};
    const origin = draw(actor, false);
    actor.visitor = {x: origin.x - 6, y: origin.y};
    const first = draw(actor);
    let moved;
    for (let i = 0; i < 15; i++) moved = draw(actor);
    expect(first.x).toBeGreaterThan(origin.x);
    expect(moved.x).toBeGreaterThan(first.x);
    expect(moved.subjects).toEqual([{id: 'fx:friend', points: [moved.x * 2, moved.y * 2]}]);
    if (avoid === 'hop') expect(first.y).toBeLessThan(origin.y);
    delete actor.visitor;
    expect(draw(actor).x).toBeGreaterThan(origin.x);
    for (let i = 0; i < 140; i++) draw(actor, false);
    expect(draw(actor, false)).toEqual(origin);
});

test('a swimmer next to the last duckling moves the whole family without separating them', () => {
    const draw = scene({pond: {x: 0, y: 0, width: 14, height: 8, shape: 'rect'}}, [18, 12, 48, 23, 86, 27]);
    const actor = {id: 'family', x: 120, y: 120, scale: 1, react: true, sprite: {frameWidth: 144, frameHeight: 96, avoid: 'swim'}};
    const before = draw(actor).subjects[0].points;
    actor.visitor = {x: 58, y: 36, waterArea: 'pond'};
    for (let i = 0; i < 15; i++) draw(actor, false);
    const after = draw(actor).subjects[0].points;
    const shift = after[0] - before[0];
    expect(shift).toBeGreaterThan(16);
    expect(shift).toBeLessThanOrEqual(32);
    expect(after).toEqual(before.map((v, i) => i % 2 ? v : v + shift));
});

test('a flock eases away inside three tiles and caps its extra travel at one tile', () => {
    const draw = scene({pond: {x: 0, y: 0, width: 14, height: 8, shape: 'rect'}});
    const actor = {id: 'family', x: 120, y: 120, scale: 1, react: true, sprite: {frameWidth: 144, frameHeight: 96, avoid: 'swim'}};
    const start = draw(actor);
    actor.visitor = {x: start.x - 56, y: start.y, waterArea: 'pond'};
    for (let i = 0; i < 10; i++) draw(actor);
    expect(draw(actor).x).toBe(start.x);
    actor.visitor.x = start.x - 10;
    for (let i = 0; i < 10; i++) draw(actor);
    expect(draw(actor).x).toBeGreaterThan(start.x + 8);
    for (let i = 0; i < 30; i++) expect(draw(actor).x).toBeLessThanOrEqual(start.x + 16);
});

test('a trailing wing approaching the bank slows the whole flock before the frame changes', () => {
    const place = createPlacement({WaterSurfaces: water});
    const pond = {x: 0, y: 0, width: 5, height: 6, shape: 'rect'};
    const view = {scale: 1, viewportWidth: 160, viewportHeight: 128, cameraX: 0, cameraY: 0, waterArea: () => pond};
    const actor = {id: 'duck', x: 120, y: 120, scale: 1, react: true, sprite: {frameWidth: 144, frameHeight: 96, avoid: 'swim'},
        visitor: {x: 52, y: 36, waterArea: 'pond'}};
    const current = [12, 12], coming = [12, 12, 30, 11];
    let ms = 0;
    jest.spyOn(performance, 'now').mockImplementation(() => ms += 16);
    for (let i = 0; i < 40; i++) {
        const moved = place(actor, view)(current, 48, 24, () => coming);
        expect(moved.left).toBeLessThanOrEqual(52);
        expect(moved.top).toBe(24);
    }
    expect(place(actor, view)(coming, 48, 24).left + 30).toBeLessThan(80);
});

test('the bank stops a fleeing flock', () => {
    const draw = scene({pond: {x: 0, y: 0, width: 5, height: 6, shape: 'rect'}});
    const actor = {id: 'duck', x: 120, y: 120, scale: 1, react: true, sprite: {frameWidth: 144, frameHeight: 96, avoid: 'swim'},
        visitor: {x: 58, y: 36, waterArea: 'pond'}};
    for (let i = 0; i < 60; i++) expect(draw(actor).x).toBeLessThanOrEqual(79);
});
