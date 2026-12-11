const fs = require('node:fs');
const vm = require('node:vm');
const tables = require('./pinball-tables');
const cues = require('../../shared/js/pinball-cues');

function fixture() {
    let RoomAudio;
    const audio = {attach: jest.fn(), play: jest.fn(), close: jest.fn()};
    const PinballAudio = jest.fn(() => audio);
    vm.runInNewContext(fs.readFileSync(require.resolve('./pinball-room-audio'), 'utf8'), {
        define: (_, factory) => { RoomAudio = factory(PinballAudio, tables, cues); }
    });
    const trigger = {id: 1358, x: 142, y: 137, minigame: 'pinball.lunaria-orbit'};
    const scene = {contains: player => player.gridX >= 140};
    const context = {state: 'running', currentTime: 1};
    const game = {
        mapId: 'duckville',
        map: {triggers: {tile: trigger}, getCurrentScene: () => scene},
        audioManager: {enabled: true, volumes: {sound: .8}, soundscape: {context}},
        player: {gridX: 140, gridY: 137}
    };
    return {room: new RoomAudio(game), PinballAudio, audio, context, game};
}

test('plays themed shared-context cues with cabinet pan and distance attenuation', () => {
    const {room, PinballAudio, audio, context, game} = fixture();
    room.receive(1358, 'bumper', 2);
    const [board, volume] = PinballAudio.mock.calls[0];
    expect(board).toBe('pinball.lunaria-orbit');
    expect(audio.attach).toHaveBeenCalledWith(context);
    expect(audio.play).toHaveBeenCalledWith({type: 'bumper', index: 2}, .32);
    expect(volume()).toBeCloseTo(.45 * .8 * (1 - 2 / 9));
    game.player.gridX = 147;
    expect(volume()).toBeCloseTo(.45 * .8 * (1 - 5 / 9));
    room.close();
    expect(audio.close).toHaveBeenCalledTimes(1);
});

test('drops stacked cues and suppresses muted, distant, out-of-room and out-of-map playback', () => {
    const {room, audio, context, game} = fixture();
    room.receive(1358, 'launch', 0);
    room.receive(1358, 'bumper', 0);
    context.currentTime = 2;
    game.player.gridX = 152;
    room.receive(1358, 'bumper', 0);
    game.player.gridX = 139;
    room.receive(1358, 'bumper', 0);
    game.player.gridX = 140;
    game.audioManager.volumes.sound = 0;
    room.receive(1358, 'bumper', 0);
    game.audioManager.volumes.sound = 1;
    game.arcadeSession = {};
    room.receive(1358, 'bumper', 0);
    game.arcadeSession = null;
    game.mapId = 'm88n2';
    room.receive(1358, 'bumper', 0);
    expect(audio.play).toHaveBeenCalledTimes(1);
});
