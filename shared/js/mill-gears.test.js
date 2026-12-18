const {levels, mesh, solvedAll} = require('./mill-gears');

const fit = (index, pieces) => mesh(index, {small: [], large: [], belt: [], cross: [], ...pieces});

test('only touching gears transmit, reversing at each contact regardless of placement order', () => {
    expect(fit(0, {small: [6, 7]}).turns).toEqual({0: 1});
    expect(fit(0, {large: [7, 6], small: [4]}).turns).toEqual({0: 1, 6: -1, 7: 1, 4: -1});
    expect(fit(0, {small: [4], large: [6, 7]}).turns).toEqual({0: 1, 6: -1, 7: 1, 4: -1});
});

test('a five-gear loop only jams under power, and clearing it still leaves a second stone to drive', () => {
    const small = [5, 6, 7];
    expect(fit(1, {small, large: [9, 10]})).toEqual({turns: {0: 1}, jammed: false, solved: false});
    expect(fit(1, {small, large: [8, 9, 10]})).toEqual({turns: {}, jammed: true, solved: false});
    const cleared = fit(1, {small, large: [8, 9]});
    expect(cleared.turns[1]).toBe(1);
    expect(cleared.turns[2]).toBeUndefined();
    expect(cleared.solved).toBe(false);
});

test('an open belt can be laid first and drive the mill in the wrong direction', () => {
    const parts = {large: [6, 8], belt: [0]};
    expect(fit(2, {...parts, small: [3]}).turns).toEqual({0: 1, 6: -1, 3: 1});
    const linked = fit(2, {...parts, small: [3, 4]});
    expect(linked.turns).toMatchObject({3: 1, 4: 1, 1: 1});
    expect(linked.solved).toBe(false);
});

test('crossing the belt reverses the far pulley and every downstream gear', () => {
    const train = {small: [4, 5], large: [3, 6]};
    expect(fit(3, {...train, belt: [0]}).turns).toMatchObject({4: 1, 5: 1, 6: -1, 2: 1});
    expect(fit(3, {...train, cross: [0]}).turns).toMatchObject({4: 1, 5: -1, 6: 1, 2: -1});
});

test('a conflicting shortcut locks a working belt drive until the extra gear is removed', () => {
    const bypass = {small: [10, 11, 12], belt: [1]};
    expect(fit(2, {...bypass, large: [6, 7, 8]})).toEqual({turns: {}, jammed: true, solved: false});
    expect(fit(2, {...bypass, large: [6, 8]}).solved).toBe(true);
});

test('invalid pin, route, stock and occupancy claims are rejected before turning', () => {
    for (const pieces of [
        {small: [0]}, {small: [1]}, {small: [3]}, {small: [2, 2]}, {small: [6], large: [6]},
        {small: [4], large: [5]}, {small: [2, 4, 6]}, {small: ['6']}, {large: [6.5]}, {small: [-1]},
        {large: [100]}, {large: null}, {belt: [0]}, {solved: true}
    ]) expect(fit(0, pieces)).toBeNull();

    for (const pieces of [
        {large: [4]}, {cross: [3]}, {belt: ['0']}, {belt: [0], cross: [0]}, {belt: [0, 1]}
    ]) expect(fit(3, pieces)).toBeNull();
    expect(fit(4, {belt: [0, 0]})).toBeNull();
});

test('a repair requires a real submission for every authored stage', () => {
    for (const pieces of [null, {}, [5, 6, 2], {small: [], large: []}]) expect(mesh(0, pieces)).toBeNull();
    for (const index of [-1, '0', 0.5, levels.length]) expect(fit(index, {})).toBeNull();
    for (const request of [null, [], [5, 6, 2], new Array(levels.length), levels.map(() => ({}))]) {
        expect(solvedAll(request)).toBe(false);
    }
});
