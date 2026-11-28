const board = require('./winter-penguin-board-worker');
const createWorldRink = require('./winter-penguin-puzzle-worker');

const images = {ice: 'tiles', birds: 'birds'};
const start = {
    level: 1, width: 3, height: 2, flag: 5, shore: [1, 5], holes: [4], remaining: 2, status: 'playing',
    birds: [{bib: 1, tile: 0, rescued: false, canMove: true}, {bib: 7, tile: 3, rescued: false, canMove: false}]
};
const path = [0, 1, 2, 5];
const moved = {...start, holes: [0, 2, 4], remaining: 1, lastMove: {bib: 1, path},
    birds: [{...start.birds[0], rescued: true}, start.birds[1]]};

function canvas() {
    return {canvas: {width: 160, height: 96}, drawImage: jest.fn(), fillRect: jest.fn(), scale() {}, translate() {}, save() {}, restore() {}};
}

function terrain(ctx) {
    return ctx.drawImage.mock.calls.filter(call => call[0] === images.ice).map(call => call[1] / 16);
}

test('the island and panel use the same shore, water, ice and flag atlas cells', () => {
    const ctx = canvas();
    board.draw(ctx, images, start, {tileSize: 32, selectedBib: 1, path});
    expect(terrain(ctx)).toEqual([0, 5, 0, 0, 3, 5, 4]);
    expect(ctx.drawImage.mock.calls.filter(call => call[0] === images.birds).map(call => call[2] / 16)).toEqual([0, 6]);
});

test('a moving bird leaves cracking floes while permanent shore stays intact, and reduced motion draws the completed rescue', () => {
    const terrainAt = options => {
        const ctx = canvas();
        board.draw(ctx, images, moved, options);
        return {tiles: terrain(ctx), birdCount: ctx.drawImage.mock.calls.filter(call => call[0] === images.birds).length};
    };
    expect(terrainAt({moveProgress: 50 / board.moveDuration(path)})).toEqual({tiles: [1, 5, 0, 0, 3, 5, 4], birdCount: 2});
    expect(terrainAt({moveProgress: .5, reducedMotion: true})).toEqual({tiles: [3, 5, 3, 0, 3, 5, 4], birdCount: 1});
});

test('a rink waits for a visible snapshot, animates a new move, and drops stale animation on undo, re-entry or level change', async () => {
    const load = jest.fn(async () => images);
    let clock = 100;
    const draw = createWorldRink(load, () => clock);
    const rink = {sceneId: '742', x: 0, y: 0};
    const view = {sceneId: 742, cameraX: 0, cameraY: 0, scale: 1};
    const render = (puzzle, overrides) => {
        const ctx = canvas();
        draw(ctx, {...rink, puzzle}, {...view, ...overrides});
        return terrain(ctx);
    };
    render(undefined); render(start, {sceneId: 800}); render(start, {cameraX: 300});
    expect(load).not.toHaveBeenCalled();
    render(start);
    await new Promise(resolve => setImmediate(resolve));
    expect(render(start)[0]).toBe(0);
    expect(render(moved)[0]).toBe(0);
    clock += 60;
    expect(render(moved)[0]).toBe(1);
    expect(render(start)[0]).toBe(0);
    expect(render({...moved, level: 2})[0]).toBe(3);
    render(start); render(start, {cameraX: 300});
    expect(render(moved)[0]).toBe(3);
    render(start);
    expect(render(moved, {reducedMotion: true})[0]).toBe(3);
    expect(load).toHaveBeenCalledTimes(1);
});
