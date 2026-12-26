const fs = require('node:fs');
const vm = require('node:vm');
const tables = require('./pinball-tables');
const cues = require('../../shared/js/pinball-cues');

function fixture() {
    let RoomAudio;
    const audio = {updateVolume: jest.fn(), attach: jest.fn(), play: jest.fn(), close: jest.fn()};
    const PinballAudio = jest.fn(() => audio);
    vm.runInNewContext(fs.readFileSync(require.resolve('./pinball-room-audio'), 'utf8'), {
        define: (_, factory) => { RoomAudio = factory(PinballAudio, tables, cues, require('../../shared/js/cabinet-cues')); }
    });
    const trigger = {id: 1358, x: 142, y: 137, minigame: 'pinball.lunaria-orbit'};
    const scene = {contains: player => player.gridX >= 140};
    const context = {state: 'running', currentTime: 1};
    const game = {
        mapId: 'duckville',
        map: {triggers: {tile: trigger}, getCurrentScene: entity => scene.contains(entity) ? scene : null},
        audioManager: {enabled: true, volumes: {sound: .8}, soundscape: {context}},
        player: {gridX: 140, gridY: 137}
    };
    return {RoomAudio, room: new RoomAudio(game), PinballAudio, audio, context, game};
}

test('plays themed shared-context cues with cabinet pan and distance attenuation', () => {
    const {room, PinballAudio, audio, context, game} = fixture();
    room.receive(1358, 'bumper', 2);
    const [board, volume] = PinballAudio.mock.calls[0];
    expect(board).toBe('pinball.lunaria-orbit');
    expect(audio.attach).toHaveBeenCalledWith(context);
    expect(audio.play).toHaveBeenCalledWith({type: 'bumper', index: 2}, .32);
    expect(volume()).toBeCloseTo(.8 * (.25 + .20 / 1.4));
    game.player.gridX = 147;
    expect(volume()).toBeCloseTo(.8 * (.25 + .20 / 2));
    room.close();
    expect(audio.close).toHaveBeenCalledTimes(1);
});

test('drops stacked cues and suppresses muted, out-of-room and out-of-map playback', () => {
    const {room, audio, context, game} = fixture();
    room.receive(1358, 'launch', 0);
    room.receive(1358, 'target', 0);
    context.currentTime = 2;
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

test('plays for a far same-scene listener but not a close listener in a different scene', () => {
    const {room, PinballAudio, audio, context, game} = fixture();
    game.player.gridX = 156;
    room.receive(1358, 'launch', 0);
    expect(audio.play).toHaveBeenCalledWith({type: 'launch', index: 0}, -.8);
    expect(PinballAudio.mock.calls[0][1]()).toBeGreaterThan(.8 * .25);
    context.currentTime = 2;
    game.player.gridX = 139;
    room.receive(1358, 'launch', 0);
    expect(audio.play).toHaveBeenCalledTimes(1);
});

test('plays launch, bumper, manual flipper and ball hit in one burst, but coalesces rapid repeats', () => {
    const {room, audio} = fixture();
    for (const type of ['launch', 'bumper', 'flipper', 'flip-hit', 'bumper', 'flipper', 'flip-hit']) {
        room.receive(1358, type, 0);
    }
    expect(audio.play.mock.calls.map(([cue]) => cue.type))
        .toEqual(['launch', 'bumper', 'flipper', 'flip-hit']);
});

test('the opposite arcade section hears the table and leaving disconnects ringing notes', () => {
    const {game, RoomAudio, PinballAudio, audio} = fixture();
    const east = {id:1339}, west = {id:1184};
    game.map.getCurrentScene = entity => entity.gridX >= 125 ? east : west;
    const room = new RoomAudio(game);
    game.player.gridX = 110;
    room.receive(1358, 'launch', 0);
    expect(audio.play).toHaveBeenCalledTimes(1);
    audio.updateVolume.mockImplementation(() => PinballAudio.mock.calls[0][1]() > 0);
    game.map.getCurrentScene = () => null;
    room.updateVolume();
    expect(audio.close).toHaveBeenCalledTimes(1);
});
