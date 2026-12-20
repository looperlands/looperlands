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

test('only the two matching lift doors cross the water after hand-in, including a rejoin', () => {
    const cache = new Map();
    const scene = createScene({map, server: {cache}});
    const player = {sessionId: 'pike', x: 50, y: 473};
    const quests = {COMPLETED: [{questKey: 'BURR_MILL'}], IN_PROGRESS: [{id: 'BURR_DOCK'}]};
    cache.set('pike', {gameData: {quests}});
    expect(scene.canTeleport(player, 17, 116)).toBe(false);
    expect(scene.canWalk({x: 27, y: 116}, 17, 116)).toBe(false);
    expect(scene.canTeleport({x: 19, y: 116, sessionId: 'pike'}, 50, 475)).toBe(false);
    cache.set('returning', {gameData: {quests: {FINISHED: [{id: 'BURR_MILL'}, {questKey: 'BURR_DOCK'}]}}});
    const returning = {...player, sessionId: 'returning'};
    expect(scene.canTeleport(returning, 17, 116)).toBe(true);
    expect(scene.canTeleport(returning, 16, 116)).toBe(false);
    expect(scene.canTeleport({...returning, y: 474}, 17, 116)).toBe(false);
    expect(scene.canWalk(returning, 17, 116)).toBe(false);
    const dock = {...returning, x: 19, y: 116};
    expect(scene.canWalk(dock, 9, 117)).toBe(true);
    expect(scene.canTeleport(dock, 50, 475)).toBe(true);
    expect(scene.canTeleport(dock, 50, 483)).toBe(false);
    expect(scene.canTeleport({...dock, x: 18}, 50, 475)).toBe(false);
    expect(scene.canTeleport(player, 17, 116)).toBe(false);
});

test.each([[59, 17, 116, true], [60, 50, 475, false]])(
    'a stale lift checkpoint %i cannot strand a player behind a locked door', (id, x, y, repaired) => {
        const session = {checkpointId: id, gameData: {quests: {COMPLETED: repaired ? [{id: 'BURR_MILL'}] : []}}};
        const scene = createScene({map: {...map, getCheckpoint: id => ({id})}, server: {cache: new Map([['old', session]])}});
        const player = {sessionId: 'old', x, y, lastCheckpoint: {id}, setPosition: jest.fn()};
        scene.checkSpawn(player);
        expect(player.setPosition).toHaveBeenCalledWith(38, 478);
        expect(player.lastCheckpoint.id).toBe(58);
        expect(session.checkpointId).toBe(58);
    });
