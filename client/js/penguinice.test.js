const puzzle = require('./penguinice');
const solutions = [
    ['up', 'right', 'down'],
    ['up', 'right', 'up', 'left', 'down', 'right'],
    ['down', 'left', 'up', 'left', 'up', 'left', 'up', 'right', 'down'],
    ['up', 'left', 'down', 'left', 'up', 'right', 'down', 'left', 'up', 'left', 'down'],
    ['down', 'right', 'down', 'right', 'down', 'right', 'up', 'right', 'up', 'left', 'up', 'right', 'down'],
    ['up', 'left', 'down', 'right', 'down', 'left', 'up', 'left', 'down', 'right', 'down', 'right', 'up', 'left', 'up']
];

test('a slide crosses the flag and keeps going until the blocker or board edge', () => {
    const start = puzzle.create();
    const pastFlag = puzzle.slide(start, 'right');
    expect(puzzle.snapshot(pastFlag)).toMatchObject({flag: 45, position: 49, moves: 1, status: 'playing',
        lastMove: {from: 41, to: 49, direction: 'right', path: [41, 42, 43, 44, 45, 46, 47, 48, 49]}});
    expect(puzzle.slide(pastFlag, 'right')).toBe(pastFlag);
    const atWall = puzzle.slide(start, 'up');
    expect(puzzle.snapshot(atWall).lastMove).toMatchObject({path: [41, 31, 21], hitWall: true});
    expect(puzzle.snapshot(pastFlag).lastMove.hitWall).toBe(false);
    expect(puzzle.slide(atWall, 'up')).toBe(atWall);
    for (const invalid of ['up-left', 'constructor', undefined, 1]) expect(puzzle.slide(start, invalid)).toBe(start);
    expect(puzzle.snapshot(start)).toMatchObject({position: 41, moves: 0, lastMove: null, canUndo: false});
});

test('undo restores the actual stop and count, including after a win; restart and next start with a fresh history', () => {
    let state = puzzle.create();
    for (const [index, route] of solutions.entries()) {
        const entry = puzzle.snapshot(state);
        expect(entry).toMatchObject({level: index + 1, moves: 0, canUndo: false, status: 'playing'});
        expect(puzzle.advance(state)).toBe(state);
        expect(puzzle.undo(state)).toBe(state);
        expect(puzzle.restart(state)).toBe(state);
        const beforeWin = route.slice(0, -1).reduce(puzzle.slide, state);
        const solved = puzzle.slide(beforeWin, route[route.length - 1]);
        expect(puzzle.snapshot(solved)).toMatchObject({position: entry.flag, moves: entry.par, status: 'solved'});
        expect(puzzle.slide(solved, 'left')).toBe(solved);
        expect(puzzle.undo(solved)).toBe(beforeWin);
        expect(puzzle.snapshot(puzzle.undo(solved)).status).toBe('playing');
        expect(puzzle.snapshot(puzzle.restart(solved))).toEqual(entry);
        state = puzzle.advance(solved);
        if (index === puzzle.levels - 1) expect(state).toBe(solved);
    }

    // Par is a target. A longer route is still a valid finish.
    const longer = ['up', 'right', 'left', 'right', 'down'].reduce(puzzle.slide, puzzle.create());
    expect(puzzle.snapshot(longer)).toMatchObject({moves: 5, par: 3, status: 'solved'});
});

// An independent solver connects every square in each free row/column segment to its
// two ends. It neither calls slide nor uses the engine's step-by-step direction table.
function stoppingPlaces(board) {
    const {width, height, walls} = board;
    const open = Array.from({length: width * height}, (_, tile) => !walls.includes(tile));
    const graph = open.map(() => new Set());
    function connect(line) {
        let run = [];
        for (const tile of [...line, -1]) {
            if (open[tile]) {
                run.push(tile);
                continue;
            }
            for (const cell of run) {
                if (cell !== run[0]) graph[cell].add(run[0]);
                if (cell !== run[run.length - 1]) graph[cell].add(run[run.length - 1]);
            }
            run = [];
        }
    }
    for (let y = 0; y < height; y++) connect(Array.from({length: width}, (_, x) => y * width + x));
    for (let x = 0; x < width; x++) connect(Array.from({length: height}, (_, y) => y * width + x));
    return graph;
}

function shortestStops(graph, start) {
    const queue = [start], distance = new Map([[start, 0]]), paths = new Map([[start, 1]]);
    for (let index = 0; index < queue.length; index++) {
        const from = queue[index], nextDistance = distance.get(from) + 1;
        for (const to of graph[from]) {
            if (!distance.has(to)) {
                queue.push(to);
                distance.set(to, nextDistance);
                paths.set(to, paths.get(from));
            } else if (distance.get(to) === nextDistance) {
                paths.set(to, paths.get(to) + paths.get(from));
            }
        }
    }
    return {distance, paths};
}

test('each par is the unique shortest solution and every reachable stop permits recovery', () => {
    expect(puzzle.levels).toBe(13);
    const pars = [];
    solutions.forEach((_, index) => {
        const board = puzzle.snapshot(puzzle.create(index + 1)), graph = stoppingPlaces(board);
        const fromStart = shortestStops(graph, board.start);
        expect(fromStart.distance.get(board.flag)).toBe(board.par);
        expect(fromStart.paths.get(board.flag)).toBe(1);
        for (const stop of fromStart.distance.keys()) {
            expect(shortestStops(graph, stop).distance.has(board.flag)).toBe(true);
        }
        pars.push(board.par);
    });
    expect(pars).toEqual([3, 6, 9, 11, 13, 15]);
});

test('Ribbon Cove can be solved after sliding past the flag without undo or restart', () => {
    const state = ['right', 'up', 'left', 'down'].reduce(puzzle.slide, puzzle.create());
    expect(puzzle.snapshot(state)).toMatchObject({moves: 4, status: 'solved'});
});

test('open water ends a slide, while snow brings the penguin to a safe stop', () => {
    const start = puzzle.create(7);
    const fallen = puzzle.slide(start, 'right');
    expect(puzzle.snapshot(fallen)).toMatchObject({status: 'fallen', position: 3, moves: 1, lastMove: {hitWall: false}});
    expect(puzzle.slide(fallen, 'down')).toBe(fallen);
    expect(puzzle.undo(fallen)).toBe(start);
    expect(puzzle.restart(fallen)).toEqual(start);
    const snowy = ['down', 'right', 'up', 'left', 'down', 'left', 'up', 'right'].reduce(puzzle.slide, puzzle.create(8));
    expect(puzzle.snapshot(snowy)).toMatchObject({status: 'playing', position: 17, lastMove: {hitWall: false}});
});

test.each([
    [7, 'LDRDRUR'], [8, 'DRULDLURRU'], [9, 'RULULULDLDLURU'], [10, 'RURDLURULD'],
    [11, 'ULDLULDLDRULURD'], [12, 'DRDRULUULDLDLLURD'], [13, 'RDLDLULUULDRURDRRDR']
])('maze %i is solvable at par', (level, route) => {
    const directions = {L: 'left', D: 'down', R: 'right', U: 'up'};
    const start = puzzle.create(level);
    const finish = [...route].reduce((state, key) => puzzle.slide(state, directions[key]), start);
    expect(puzzle.snapshot(finish)).toMatchObject({moves: route.length, par: route.length, status: 'solved'});
});

test('a snow wall stops a slide on the preceding tile and records contact', () => {
    const state = puzzle.slide(puzzle.create(10), 'right');
    expect(puzzle.snapshot(state)).toMatchObject({position: 35, lastMove: {hitWall: true}});
    expect(puzzle.snapshot(state).snowWalls).toContain(36);
});
