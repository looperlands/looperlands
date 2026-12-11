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
    const excluded = [source, playerAt(133, 137), playerAt(139, 137), playerAt(145, 146),
        playerAt(142, 139, {isDead: true}), playerAt(142, 139, {disconnected: true}),
        playerAt(142, 139, {isBot: () => true})];
    relayPinballCue(source, 1358, 'launch', 0, 1000);
    relayPinballCue(source, 1358, 'bumper', 2, 1100);
    expect(nearby.send.mock.calls).toEqual([[[Messages.PINBALL_CUE, 1358, 'launch', 0]]]);
    relayPinballCue(source, 1358, 'target', 4, 1150);
    expect(nearby.send).toHaveBeenLastCalledWith([Messages.PINBALL_CUE, 1358, 'target', 4]);
    expect(nearby.send).toHaveBeenCalledTimes(2);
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
