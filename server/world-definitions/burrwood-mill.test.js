const {mesh, pegs} = require('../../shared/js/mill-gears');
const {createScene} = require('./burrwood-mill');
const map = require('../maps/world_server_burrwood.json');

test('three distinct pegs must transmit torque along the four cardinal edges', () => {
    for (const invalid of [[5, 5, 6], [4], [3], [1], ['5'], null, [2, 5, 6, 7]]) expect(mesh(invalid)).toBeNull();
    expect(mesh([0, 2, 5]).turns).toEqual({4: 1, 0: -1, 5: -1});
    const solutions = [];
    for (const i of pegs) for (const j of pegs) for (const k of pegs) {
        if (i < j && j < k && mesh([i, j, k]).solved) solutions.push([i, j, k]);
    }
    expect(solutions).toEqual([[2, 5, 6]]);
    expect(mesh([5, 6, 2]).turns).toEqual({4: 1, 5: -1, 6: 1, 2: -1, 3: 1});
});

test('the same hatch admits the repaired player only, including a new session', () => {
    const cache = new Map();
    const scene = createScene({map, server: {cache}});
    const visitor = {x: 39, y: 478, sessionId: 'river'};
    const returning = {...visitor, sessionId: 'rejoined'};
    cache.set('river', {gameData: {quests: {COMPLETED: [{id: 'BURR_RUN'}]}}});
    cache.set('rejoined', {gameData: {quests: {FINISHED: [{questKey: 'BURR_MILL'}]}}});
    expect(scene.packet(visitor).mill.jammed).toBe(true);
    expect(scene.packet(returning).mill.open).toBe(true);
    expect(scene.canTeleport(visitor, 50, 483)).toBe(false);
    expect(scene.canTeleport(returning, 50, 483)).toBe(true);
    expect(scene.canTeleport(returning, 50, 477)).toBe(false);
    expect(scene.canWalk(visitor, 50, 483)).toBe(false);
    expect(scene.canWalk(returning, 50, 483)).toBe(false);
    expect(scene.canWalk({x: 50, y: 483}, 50, 482)).toBe(true);
    expect(scene.canTeleport({x: 50, y: 485}, 38, 478)).toBe(true);
    const stale = {...visitor, x: 50, y: 481, setPosition: jest.fn()};
    scene.checkSpawn(stale);
    expect(stale.setPosition).toHaveBeenCalledWith(38, 478);
});
