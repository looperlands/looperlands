const fs = require('node:fs');
const vm = require('node:vm');
const rules = require('../../shared/js/midway');
const {triggers} = require('../maps/world_client_duckville.json');

function fixture(id = 1339) {
    let Midway, now = 0;
    const lounge = {id}, grove = {id: 743};
    const views = Object.fromEntries(Object.keys(rules.games).map(key => [key, {accent: '#fff'}]));
    const draw = jest.fn(), project = jest.fn(), play = jest.fn();
    vm.runInNewContext(fs.readFileSync(require.resolve('./midway'), 'utf8'), {
        define: (_, factory) => { Midway = factory(rules, {views, draw, project}, null, play); },
        performance: {now: () => now}, OffscreenCanvas: class {}
    });
    const renderer = {registerExtension: jest.fn(), setExtensionData: jest.fn()};
    const game = {
        renderer, player: {id: 1, gridX: 126, gridY: 145},
        map: {triggers, getCurrentScene: p => p.gridY >= 170 ? grove : lounge},
        app: {settings: {getReducedMotion: () => false}}, getEntityById: playerId => ({id: playerId})
    };
    const host = new Midway(game);
    const advance = ms => { now += ms; host.update(); };
    return {host, game, renderer, draw, project, play, advance};
}

test.each([1339, '1339'])('lounge ID %p projects all three games independently across the room', id => {
    const {host, renderer, draw, project, advance} = fixture(id);
    const ids = [1358, 1359, 1361];
    const [, cabinets] = renderer.setExtensionData.mock.lastCall;
    expect(cabinets.map(c => c.column).sort()).toEqual([0, 1, 2]);
    for (const station of ids) {
        host.receive(station, station + 10, 7, 0, []);
        host.receive(station, station + 10, 7, 6, []);
    }
    advance(210);
    const [layer, screens] = renderer.setExtensionData.mock.lastCall;
    expect(layer).toBe('midway-screens');
    expect(screens.map(s => s.id)).toEqual(ids);
    for (const [left, right] of [[screens[0], screens[1]], [screens[1], screens[2]]]) {
        // Leave space for both two-pixel borders.
        expect(left.x + left.w + 4).toBeLessThan(right.x);
    }
    expect(project.mock.calls.map(([, station]) => station)).toEqual(ids);
    expect(new Set(project.mock.calls.map(([, , canvas]) => canvas)).size).toBe(3);
    expect(draw.mock.calls.map(([, , , actor]) => actor.id)).toEqual(ids.map(station => station + 10));
    host.destroy();
    for (const station of ids) expect(project).toHaveBeenCalledWith(renderer, station, null);
    expect(renderer.setExtensionData).toHaveBeenCalledWith('midway-screens', null);
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('midway', null);
});

test('late spectators see prior controls silently, then hear only new actions once', () => {
    const {host, game, draw, play, advance} = fixture();
    host.receive(1358, 2, 99, 0, []);
    host.receive(1358, 2, 99, 30, [[0, [1]]]);
    advance(210);
    expect(draw.mock.lastCall[2]).toMatchObject({tick: 30, phase: 'power'});
    expect(play).not.toHaveBeenCalled();
    host.receive(1358, 2, 99, 36, [[30, [0]]]);
    advance(210);
    advance(100);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith(game, 'skeeball.nexus', ['launch'], expect.objectContaining({id: 1358}));
});

test('wrong player, stale seed and self echoes cannot update or stop a projection', () => {
    const {host, project, renderer, advance} = fixture();
    host.receive(1359, 2, 7, 0, []);
    host.receive(1359, 1, 8, 0, []);
    host.receive(1359, 3, 7, 6, []);
    host.receive(1359, 2, 8, -1, []);
    advance(210);
    expect(project).not.toHaveBeenCalled();
    host.receive(1359, 2, 7, 6, []);
    advance(210);
    expect(project).toHaveBeenCalledTimes(1);
    host.receive(1359, 2, 7, -1, []);
    advance(10);
    expect(project).toHaveBeenLastCalledWith(renderer, 1359, null);
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('midway-screens', null);
});

test('dock projection waits for a nearby listener and expires without a stop message', () => {
    const {host, game, project, renderer, advance} = fixture();
    host.receive(910078, 2, 7, 0, []);
    host.receive(910078, 2, 7, 6, []);
    advance(210);
    Object.assign(game.player, {gridX: 43, gridY: 192});
    advance(10);
    expect(project).not.toHaveBeenCalled();
    game.player.gridX = 42;
    advance(10);
    expect(project).toHaveBeenCalledTimes(1);
    advance(2600);
    expect(project).toHaveBeenLastCalledWith(renderer, 910078, null);
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('midway-screens', null);
});
