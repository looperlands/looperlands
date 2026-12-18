const {createScene} = require('./burrwood-mill');
const map = require('../maps/world_server_burrwood.json');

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
