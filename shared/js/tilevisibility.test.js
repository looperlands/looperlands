const {clearTileLine} = require('./tilevisibility');

const walkable = (...walls) => (x, y) => !walls.some(([wx, wy]) => wx === x && wy === y);

test('rejects walls between clear endpoints in both directions', () => {
    const room = walkable([4, 3]);
    expect(clearTileLine(2, 3, 6, 3, room)).toBe(false);
    expect(clearTileLine(6, 3, 2, 3, room)).toBe(false);
    expect(clearTileLine(2, 2, 6, 2, room)).toBe(true);
});

test('rejects diagonal corner clipping and blocking tiles on a shallow line', () => {
    expect(clearTileLine(1, 1, 3, 3, walkable([2, 1]))).toBe(false);
    expect(clearTileLine(1, 1, 3, 3, walkable([1, 2]))).toBe(false);
    expect(clearTileLine(1, 1, 6, 3, walkable([2, 2]))).toBe(false);
    expect(clearTileLine(1, 1, 6, 3, walkable())).toBe(true);
});

test('accepts a straight open doorway and rejects its closed tile and non-tile coordinates', () => {
    expect(clearTileLine(3, 2, 3, 6, walkable([2, 4], [4, 4]))).toBe(true);
    expect(clearTileLine(3, 2, 3, 6, walkable([2, 4], [3, 4], [4, 4]))).toBe(false);
    expect(clearTileLine(3, 2, 3.5, 6, walkable())).toBe(false);
});
