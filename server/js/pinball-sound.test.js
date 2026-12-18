global.Types = {};
const relayPinballCue = require('./pinball-sound');
const {Messages} = require('../../shared/js/gametypes');

function fixture() {
    const lounge = {};
    const world = {id: 'world_duckville', players: {}, map: {
        triggers: {1358: {minigame: 'pinball.lunaria-orbit', x: 142, y: 137, w: 1, h: 1}},
        getSceneAt: x => x >= 140 ? lounge : null
    }};
    const playerAt = (x, y, status = {}) => {
        const player = {server: world, x, y, hasEnteredGame: true, isBot: () => false, send: jest.fn(), ...status};
        world.players[Object.keys(world.players).length] = player;
        return player;
    };
    return {world, playerAt, source: playerAt(142, 137)};
}

test('a cabinet cue reaches nearby world players in the same room once and excludes its source', () => {
    const {playerAt, source} = fixture();
    const nearby = playerAt(143, 139);
    const farSameRoom = playerAt(155, 146);
    const excluded = [source, playerAt(139, 137),
        playerAt(142, 139, {isDead: true}), playerAt(142, 139, {disconnected: true}),
        playerAt(142, 139, {isBot: () => true})];
    relayPinballCue(source, 1358, 'launch', 0, 1000);
    relayPinballCue(source, 1358, 'target', 2, 1100);
    expect(nearby.send.mock.calls).toEqual([[[Messages.PINBALL_CUE, 1358, 'launch', 0]]]);
    relayPinballCue(source, 1358, 'target', 4, 1150);
    expect(nearby.send).toHaveBeenLastCalledWith([Messages.PINBALL_CUE, 1358, 'target', 4]);
    expect(nearby.send).toHaveBeenCalledTimes(2);
    expect(farSameRoom.send.mock.calls).toEqual(nearby.send.mock.calls);
    excluded.forEach(player => expect(player.send).not.toHaveBeenCalled());
});

test('relay requires a known cue, a player at a pinball trigger and the Duckville world', () => {
    const {world, playerAt, source} = fixture();
    const nearby = playerAt(143, 139);
    relayPinballCue(source, 1358, 'button', 0, 1000);
    relayPinballCue(source, 1358, 'launch', 5, 1200);
    relayPinballCue(source, 1336, 'launch', 0, 1400);
    relayPinballCue(playerAt(142, 138), 1358, 'launch', 0, 1600);
    relayPinballCue(playerAt(142, 137, {hasEnteredGame: false}), 1358, 'launch', 0, 1800);
    world.id = 'world_m88n2';
    relayPinballCue(source, 1358, 'launch', 0, 2000);
    expect(nearby.send).not.toHaveBeenCalled();
});

test('manual flipper, ball contact and bumper have independent bounded room streams', () => {
    const {playerAt, source} = fixture();
    const listener = playerAt(143, 139);
    for (const [type, time] of [['launch', 1000], ['bumper', 1001], ['flipper', 1002],
        ['flip-hit', 1003], ['button', 1004], ['bumper', 1005], ['flipper', 1006],
        ['flip-hit', 1007], ['bumper', 1151]]) {
        relayPinballCue(source, 1358, type, 0, time);
    }
    expect(listener.send.mock.calls.map(([[, , type]]) => type))
        .toEqual(['launch', 'bumper', 'flipper', 'flip-hit', 'bumper']);
});

test('pinball crosses the arcade camera boundary only', () => {
    const {world, playerAt, source} = fixture();
    const west = {id:1184}, east = {id:1339}, street = {id:1};
    world.map.getSceneAt = x => x >= 140 ? east : x >= 90 ? west : street;
    const across = playerAt(110, 138), outside = playerAt(89, 138);
    relayPinballCue(source, 1358, 'launch', 0);
    expect(across.send).toHaveBeenCalledTimes(1);
    expect(outside.send).not.toHaveBeenCalled();
});
