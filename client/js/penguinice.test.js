const puzzle = require('./penguinice');

test('the selected shortest crossing collapses the starting floe and its trail but preserves the shared shore', () => {
    const start = puzzle.create(), before = puzzle.snapshot(start);
    const short = puzzle.route(start, 1);
    expect(short).toEqual([45, 46, 47, 48, 49, 39]);
    const after = puzzle.move(start, 1), broken = puzzle.snapshot(after);
    expect(broken.lastMove).toEqual({bib: 1, path: short});
    expect(broken.holes.filter(tile => !before.holes.includes(tile))).toEqual([45, 46, 47, 48]);
    expect(broken.shore.filter(tile => broken.holes.includes(tile))).toEqual([]);
    expect(broken.remaining).toBe(2);
    expect(broken.status).toBe('stuck');
    expect(broken.birds.find(bird => bird.bib === 3).canMove).toBe(false);
    expect(puzzle.route(after, 3)).toEqual([]);
    expect(puzzle.move(after, 3)).toBe(after);
    expect(puzzle.move(after, 1)).toBe(after);
    expect(puzzle.snapshot(start)).toEqual(before);
    expect(puzzle.undo(after)).toBe(start);

    // #3 needs the narrow crossing. Once it is gone, #1 can take the longer southern loop.
    const oneLeft = [2, 3].reduce(puzzle.move, start);
    expect(puzzle.route(oneLeft, 1)).toEqual([45, 55, 56, 57, 58, 59, 49, 39]);
    for (const invalid of [0, -1, 4, 2.5, '1', undefined]) expect(puzzle.move(start, invalid)).toBe(start);
});

test('restart rebuilds the current board and advance opens only the next board after a full rescue', () => {
    const rescues = [[2, 3, 1], [1, 2, 5, 3, 4], [1, 2, 3, 5, 6, 7, 4, 8]];
    let current = puzzle.create();
    expect(puzzle.levels).toBe(rescues.length);
    for (let index = 0; index < rescues.length; index++) {
        const first = puzzle.snapshot(current);
        expect(first.level).toBe(index + 1);
        expect(first.birds.length).toBe(rescues[index].length);
        expect(puzzle.undo(current)).toBe(current);
        expect(puzzle.restart(current)).toBe(current);
        expect(puzzle.advance(current)).toBe(current);
        const solved = rescues[index].reduce(puzzle.move, current);
        expect(puzzle.snapshot(solved)).toMatchObject({level: index + 1, status: 'solved', remaining: 0});
        expect(puzzle.snapshot(puzzle.restart(solved))).toEqual(first);
        expect(puzzle.snapshot(puzzle.undo(solved)).remaining).toBe(1);
        current = puzzle.advance(solved);
        if (index === rescues.length - 1) expect(current).toBe(solved);
    }
});

// Count complete move orders. Different orders that already created the same holes
// and rescued the same birds have the same possible endings.
function solutions(state, memo = new Map()) {
    const snap = puzzle.snapshot(state);
    if (snap.status === 'stuck') return 0;
    if (snap.status === 'solved') return 1;
    const remaining = snap.birds.filter(bird => !bird.rescued);
    const key = remaining.map(bird => bird.bib).join() + ':' + snap.holes.sort((a, b) => a - b).join();
    if (!memo.has(key)) {
        const count = remaining.reduce((total, bird) => total + solutions(puzzle.move(state, bird.bib), memo), 0);
        memo.set(key, count);
    }
    return memo.get(key);
}

test('all three authored layouts have viable orders and genuinely losing orders', () => {
    expect([1, 2, 3].map(level => solutions(puzzle.create(level)))).toEqual([3, 20, 1680]);
});
