const {patterns, solved, StitchBoard} = require('./stitch-board');

test.each(patterns)('$name can be threaded in either direction by dragging or tapping', pattern => {
    for (const tap of [false, true]) {
        const board = new StitchBoard(pattern);
        for (const [color, route] of pattern.routes.entries()) {
            const [start, ...steps] = tap ? route.slice().reverse() : route;
            expect(board.hint()).toBe(color);
            expect(board.press(start)).toBe(true);
            for (const peg of steps) expect(tap ? board.press(peg) : board.trace(peg)).toBe(true);
            expect(board.linked(color)).toBe(true);
        }
        expect(board.covered).toBe(pattern.width * pattern.height);
        expect(board.solved).toBe(true);
    }
});

test('each pattern after level six covers more pegs and adds more turns', () => {
    const turns = ({routes}) => routes.reduce((count, path) => count + path.filter((peg, i) =>
        i > 1 && peg - path[i - 1] !== path[i - 1] - path[i - 2]).length, 0);
    expect(patterns).toHaveLength(10);
    for (let i = 6; i < patterns.length; i++) {
        const previous = patterns[i - 1], current = patterns[i];
        expect(current.width * current.height).toBeGreaterThan(previous.width * previous.height);
        expect(turns(current)).toBeGreaterThan(turns(previous));
    }
});

const square = {width: 3, height: 3, routes: [[0, 1, 2, 5, 4, 3, 6, 7, 8]]};

test('a different complete route between the same spools is a valid solution', () => {
    expect(solved(square, [[0, 3, 6, 7, 4, 1, 2, 5, 8]])).toBe(true);
});

test.each([
    ['empty', []],
    ['extra thread', [...square.routes, []]],
    ['missing thread', [null]],
    ['bare pegs', [[0, 1, 2, 5, 8]]],
    ['repeated peg', [[0, 1, 0, 1, 2, 5, 4, 3, 6, 7, 8]]],
    ['wrong endpoint', [[0, 1, 2, 5, 8, 7, 6, 3, 4]]],
    ['diagonal', [[0, 4, 1, 2, 5, 3, 6, 7, 8]]],
    ['wrapped row', [[0, 1, 2, 3, 4, 5, 6, 7, 8]]],
    ['fractional', [[0, 1, 2, 5, 4.5, 3, 6, 7, 8]]],
    ['string', [[0, 1, '2', 5, 4, 3, 6, 7, 8]]],
    ['outside', [[0, 1, -2, 5, 4, 3, 6, 7, 8]]]
])('a malformed board cannot pass validation (%s)', (_, lines) => {
    expect(solved(square, lines)).toBe(false);
});

test('dragging fills straight gaps, refuses collisions and backtracks with undo', () => {
    const board = new StitchBoard(patterns[0]);
    expect(board.press(1)).toBe(false);
    board.press(2);
    expect(board.trace(4)).toBe(false);
    expect(board.trace(6)).toBe(false);
    expect(board.trace(-1)).toBe(false);
    expect(board.trace(0)).toBe(true);
    board.trace(15);
    expect(board.lines[0]).toEqual([2, 1, 0, 5, 10, 15]);
    board.trace(5);
    expect(board.lines[0]).toEqual([2, 1, 0, 5]);
    board.undo();
    board.press(11);
    expect(board.trace(10)).toBe(false);
    board.press(5);
    expect(board.active).toBe(0);
    expect(board.lines[0]).toEqual([2, 1, 0, 5]);
});

test('matching all spools without covering every peg suggests a thread to unpick', () => {
    const board = new StitchBoard(square);
    board.press(0);
    board.trace(2);
    board.trace(8);
    expect(board.joined).toBe(1);
    expect(board.solved).toBe(false);
    expect(board.hint()).toBe(0);
    board.press(8);
    expect(board.lines).toEqual([[8]]);
    board.undo();
    expect(board.joined).toBe(1);
});
