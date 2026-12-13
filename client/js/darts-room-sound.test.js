const play = require('./darts-room-sound');

function setup() {
    const room = {}, source = {x:138, y:135.5};
    const audioManager = {enabled: true, volumes: {sound: 1, music: 0},
        listenerPosition: () => ({x: game.player.gridX, y: game.player.gridY}), soundscape: {playCue: jest.fn()}};
    const game = {started: true, player: {gridX: 140, gridY: 136}, dartsBoard: {},
        map: {mapId: 'duckville', getCurrentScene: ({gridX}) => gridX < 151 ? room : {}}, audioManager};
    return {game, source, audioManager, cue: audioManager.soundscape.playCue};
}

test('nearby thunks are louder, still audible at the far wall and use the sound effects path', () => {
    const {game, source, cue} = setup();
    play(game, {source, miss: false});
    game.player.gridX = 150;
    play(game, {source, miss: true});
    const [[hit, near], [miss, far]] = cue.mock.calls;
    expect(near.pan).toBeLessThan(0);
    expect(near.gain).toBeGreaterThan(far.gain);
    expect(far.gain).toBeGreaterThan(.25);

    const context = {createBuffer(channels, count) {
        expect(channels).toBe(1);
        const samples = new Float32Array(count);
        return {getChannelData: () => samples};
    }};
    const h = hit(context).getChannelData(0), m = miss(context).getChannelData(0);
    expect(h.some(x => x !== 0)).toBe(true);
    expect(h.some((value, i) => value !== m[i])).toBe(true);
});

test('rejects other scenes, other maps, muted effects, open arcade sessions and bad cue data', () => {
    const {game, source, audioManager, cue} = setup();
    const event = {source, miss:false};
    game.player.gridX = 151;
    play(game, event);
    game.player.gridX = 140;
    game.arcadeSession = {};
    play(game, event);
    game.arcadeSession = null;
    audioManager.volumes.sound = 0;
    play(game, event);
    audioManager.volumes.sound = 1;
    game.map.mapId = 'cob';
    play(game, event);
    game.map.mapId = 'duckville';
    play(game, {source:{x: NaN, y:0}, miss:false});
    play(game, {source, miss:'false'});
    expect(cue).not.toHaveBeenCalled();
});
