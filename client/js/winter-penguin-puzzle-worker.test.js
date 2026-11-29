const board = require('./winter-penguin-board-worker');
const createWorldRink = require('./winter-penguin-puzzle-worker');

const images = {ice: 'tiles', birds: 'skater'};
const start = {level: 1, width: 4, height: 2, walls: [4], flag: 1, position: 0, moves: 0, status: 'playing', lastMove: null};
const passed = {...start, position: 3, moves: 1, lastMove: {from: 0, to: 3, direction: 'right', path: [0, 1, 2, 3]}};
const solved = {...start, position: 1, moves: 3, par: 3, status: 'solved', lastMove: {from: 5, to: 1, direction: 'up', path: [5, 1]}};

function canvas() {
    return {canvas: {width: 160, height: 96}, drawImage: jest.fn(), fillRect: jest.fn(), scale: jest.fn(),
        translate: jest.fn(), beginPath() {}, rect() {}, clip() {}, save() {}, restore() {}};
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
        board.draw(ctx, images, passed, {elapsed: progress * board.moveTiming(passed).duration});
        return inspect(ctx);
    }
    const startOfSlide = frame(0), crossing = frame(110 / board.moveTiming(passed).duration), stopped = frame(1);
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

test('the finish art appears on the flag after the slide stops', () => {
    function frame(options) {
        const ctx = canvas();
        board.draw(ctx, images, solved, options);
        return inspect(ctx);
    }
    expect(frame({elapsed: 40}).actor).toEqual([5]);
    expect(frame({elapsed: 40}).tiles).not.toContain(5);
    expect(frame({elapsed: board.moveTiming(solved).duration}).actor).toEqual([6]);
    expect(frame({}).tiles.at(-1)).toBe(12);
    const silver = canvas();
    board.draw(silver, images, {...solved, moves: 4});
    expect(inspect(silver).tiles.at(-1)).toBe(13);
});

test('the world rink draws feedback on the avatar clock and uses the penguin only when idle', async () => {
    const load = jest.fn(async () => images);
    let clock = 1000;
    const draw = createWorldRink(load, () => clock);
    const rink = {sceneId: '742', x: 1, y: 1};
    const view = {sceneId: 742, cameraX: 0, cameraY: 0, scale: 1};
    const render = (puzzle, data, overrides) => {
        const ctx = canvas();
        draw(ctx, {...rink, ...data, puzzle}, {...view, ...overrides});
        return inspect(ctx);
    };
    render(undefined); render(start, {}, {sceneId: 800}); render(start, {}, {cameraX: 300});
    expect(load).not.toHaveBeenCalled();
    render(start);
    await new Promise(resolve => setImmediate(resolve));
    expect(render(start).actor).toEqual([2]);
    const active = {active: true, moveStartedAt: clock};
    expect(render(solved, active).actor).toEqual([]);
    expect(render(solved, active).tiles).not.toContain(12);
    clock += board.moveTiming(solved).duration;
    expect(render(solved, active).tiles).toContain(12);
    expect(render(solved, {...active, moveStartedAt: clock}, {reducedMotion: true}).tiles).toContain(12);
    expect(render(start, {active: true}).tiles).not.toContain(12);
    expect(load).toHaveBeenCalledTimes(1);
});

test('the water impact grows into a splash and settles to ripples without leaving a penguin sprite in the hole', () => {
    const fallen = {...passed, status: 'fallen', holes: [passed.position]};
    const {contact, duration} = board.moveTiming(fallen);
    function frame(elapsed) {
        const ctx = canvas();
        board.draw(ctx, images, fallen, {elapsed});
        return inspect(ctx);
    }
    expect(frame(contact - 1).actor).toHaveLength(1);
    expect(frame(contact + 1)).toMatchObject({actor: [], tiles: expect.arrayContaining([9])});
    expect(frame(contact + 150).tiles.at(-1)).toBe(8);
    expect(frame(duration).tiles.at(-1)).toBe(10);
    expect(frame(undefined).tiles.at(-1)).toBe(10);
});

test('the camera recoil peaks at wall contact and stops before the next slide', () => {
    const wallStop = {...passed, lastMove: {...passed.lastMove, hitWall: true}};
    const {contact, duration} = board.moveTiming(wallStop);
    expect(board.wallRecoil(wallStop, contact - 20)).toBe(0);
    expect(board.wallRecoil(wallStop, contact + 10)).toBe(1);
    expect(board.wallRecoil(wallStop, undefined)).toBe(0);
    expect(board.wallRecoil(passed, contact + 10)).toBe(0);
    expect(board.wallRecoil(wallStop, duration)).toBe(0);
});

test('snow banks occupy the terrain while adjacent open tiles keep their ice surface', () => {
    const ctx = canvas();
    const puzzle = {...start, snowWalls: [4, 5], walls: [4, 5, 6]};
    board.draw(ctx, images, puzzle);
    const ground = ctx.drawImage.mock.calls
        .filter(call => call[0] === images.ice)
        .map(call => [call[1] / 16, call[5], call[6]]);
    expect(ground).toContainEqual([14, 0, 16]);
    expect(ground).toContainEqual([14, 16, 16]);
    expect(ground).toContainEqual([2, 32, 16]);
    expect(ground).toContainEqual([1, 0, 0]);
});

test('a rink without interior snow walls still has a snow rim and the original ice', () => {
    const ctx = canvas();
    board.draw(ctx, images, start);
    expect(ctx.fillRect).toHaveBeenCalledWith(-10, -6, 84, 44);
    expect(inspect(ctx).tiles).toEqual([1, 0, 0, 1, 0, 1, 0, 0, 2, 3, 4]);
});
