const board = require('./winter-penguin-board-worker');
const createWorldRink = require('./winter-penguin-puzzle-worker');

const images = {ice: 'tiles', birds: 'skater'};
const start = {level: 1, width: 4, height: 2, walls: [4], flag: 1, position: 0, moves: 0, status: 'playing', lastMove: null};
const passed = {...start, position: 3, moves: 1, lastMove: {from: 0, to: 3, direction: 'right', path: [0, 1, 2, 3]}};
const solved = {...start, position: 1, moves: 3, status: 'solved', lastMove: {from: 5, to: 1, direction: 'up', path: [5, 1]}};

function canvas() {
    return {canvas: {width: 160, height: 96}, drawImage: jest.fn(), fillRect: jest.fn(), scale: jest.fn(),
        translate: jest.fn(), save() {}, restore() {}};
}

function inspect(ctx) {
    return {
        tiles: ctx.drawImage.mock.calls.filter(call => call[0] === images.ice).map(call => call[1] / 16),
        actor: ctx.drawImage.mock.calls.filter(call => call[0] === images.birds).map(call => call[1] / 16),
        position: ctx.translate.mock.calls.at(-1)
    };
}

test('ice stays intact under one penguin as it glides over a flag to its actual stopping point', () => {
    function frame(progress) {
        const ctx = canvas();
        board.draw(ctx, images, passed, {tileSize: 32, moveProgress: progress});
        return inspect(ctx);
    }
    const startOfSlide = frame(0), crossing = frame(200 / board.moveDuration(passed.lastMove.path)), stopped = frame(1);
    expect(startOfSlide.position).toEqual([0, 0]);
    expect(crossing.position[0]).toBeGreaterThan(16);
    expect(crossing.position[0]).toBeLessThan(48);
    expect(crossing.actor).toEqual([1]);
    expect(stopped.position).toEqual([48, 0]);
    expect(stopped.actor).toEqual([0]);
    expect(crossing.tiles).toEqual(stopped.tiles);
    expect(stopped.tiles.filter(frame => frame === 2)).toHaveLength(1);
    expect(stopped.tiles.slice(-2)).toEqual([3, 4]);
});

test('the penguin celebrates on the flag after it stops; quiet mode shows the final pose immediately', () => {
    function frame(options) {
        const ctx = canvas();
        board.draw(ctx, images, solved, options);
        return inspect(ctx);
    }
    expect(frame({moveProgress: .1}).actor).toEqual([5]);
    expect(frame({moveProgress: .1}).tiles).not.toContain(5);
    expect(frame({moveProgress: 1}).actor).toEqual([6]);
    expect(frame({moveProgress: .1, reducedMotion: true})).toEqual(frame({}));
    expect(frame({}).tiles.at(-1)).toBe(5);
});

test('the world rink animates newly observed moves; undo, re-entry, quiet play and level changes render the saved position', async () => {
    const load = jest.fn(async () => images);
    let clock = 1000;
    const draw = createWorldRink(load, () => clock);
    const rink = {sceneId: '742', x: 1, y: 1};
    const view = {sceneId: 742, cameraX: 0, cameraY: 0, scale: 1};
    const render = (puzzle, overrides) => {
        const ctx = canvas();
        draw(ctx, {...rink, puzzle}, {...view, ...overrides});
        return inspect(ctx).position;
    };
    render(undefined); render(start, {sceneId: 800}); render(start, {cameraX: 300});
    expect(load).not.toHaveBeenCalled();
    render(start);
    await new Promise(resolve => setImmediate(resolve));
    expect(render(start)).toEqual([0, 0]);
    expect(render(passed)).toEqual([0, 0]);
    clock += 200;
    expect(render(passed)[0]).toBeGreaterThan(16);
    expect(render(start)).toEqual([0, 0]);
    expect(render({...passed, level: 2})).toEqual([48, 0]);
    render(start); render(start, {cameraX: 300});
    expect(render(passed)).toEqual([48, 0]);
    render(start);
    expect(render(passed, {reducedMotion: true})).toEqual([48, 0]);
    expect(load).toHaveBeenCalledTimes(1);
});
