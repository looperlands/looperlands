global.Types = {};
const relay = require('./skipping-stone');
const {Messages} = require('../../shared/js/gametypes');
const {Field} = require('../../client/js/watersurfaces');
const {StoneSkipping} = require('../../client/js/skipping-stone');

function shore() {
    const field = new Field([{kind: 'pond', shape: 'rect', depth: 'swim', x: 1, y: 1, width: 20, height: 10}]);
    const bank = {id: 5}, other = {id: 6};
    const world = {map: {waterSurfaces: field, getSceneAt: x => x < 10 ? bank : other}, players: {}};
    function player(id, x = 0, props = {}) {
        return world.players[id] = {id, x, y: 3, server: world, hasEnteredGame: true,
            isBot: () => false, send: jest.fn(), ...props};
    }
    return {player, bank, field};
}

test('an idle cast reaches a second client in the same scene without an echo or other-scene broadcast', () => {
    const {player, bank, field} = shore();
    const thrower = player(1), viewer = player(2, 1), neighbor = player(3, 10), disconnected = player(4, 1, {disconnected: true});
    const from = {sessionId: 'one', currentTime: 5000, player: {id: 1, x: 0, y: 48}, map: {waterSurfaces: field},
        client: {sendSkippingStone(x, y) {
            relay(thrower, x, y, 5000);
        }}};
    const to = {sessionId: 'two', currentTime: 5000, player: {id: 2},
        map: {waterSurfaces: field, getCurrentScene: () => bank}};
    const source = new StoneSkipping(from), target = new StoneSkipping(to);
    viewer.send.mockImplementation(([message, ...packet]) => {
        expect(message).toBe(Messages.SKIPPING_STONE);
        target.receive(...packet);
    });
    from.player.isMoving = from.player.isAttacking = from.player.hasTarget = () => false;
    from.renderer = {waterEffects: {}};
    from.worldFx = {enabled: () => true};
    source.update(0);
    source.update(5000);
    expect(viewer.send).toHaveBeenCalledTimes(1);
    expect(neighbor.send).not.toHaveBeenCalled();
    expect(disconnected.send).not.toHaveBeenCalled();
    expect(thrower.send).not.toHaveBeenCalled();
    const [[id, remoteArcs]] = target.forScene(5);
    expect(id).toBe(1);
    expect(remoteArcs.map(({endX, endY, height}) => ({endX, endY, height}))).toEqual(
        source.arcs.map(({endX, endY, height}) => ({endX, endY, height}))
    );
    expect(target.forScene(6)).toEqual([]);
    expect(target.forScene(5)).toEqual([]);
});

test('rejects dry and out-of-range throws and throttles repeat casts', () => {
    const {player} = shore();
    const thrower = player(1), viewer = player(2);
    relay(thrower, 8, 120, 0);
    relay(thrower, 400, 63, 750);
    relay(thrower, Infinity, 63, 1500);
    expect(viewer.send).not.toHaveBeenCalled();
    relay(thrower, 42, 63, 1500);
    relay(thrower, 42, 63, 1501);
    expect(viewer.send).toHaveBeenCalledTimes(1);
});
