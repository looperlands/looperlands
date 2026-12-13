const vm = require('vm');
const fs = require('fs');
const Stage = require('../../shared/js/taiko-stage');
const songs = require('../../shared/js/band-songs');

function setup() {
    let Audio, now = 0;
    const play = jest.fn(), pulse = jest.fn();
    const context = {state: 'running', currentTime: 1};
    const bus = {context, connect: jest.fn(), disconnect: jest.fn(), gain: {setTargetAtTime: jest.fn()}};
    context.createGain = () => bus;
    const audioManager = {soundscape: {context}, volumes: {piano: .8, sound: .5}, enabled: true,
        setMusicDucking(value) { this.musicDucking = value; }};
    const player = {gridX: 79, gridY: 310};
    const clearInterval = jest.fn();
    vm.runInNewContext(fs.readFileSync(require.resolve('./band-audio'), 'utf8'), {
        define: (_, factory) => { Audio = factory(Stage, songs, play); },
        setInterval: () => 1, clearInterval
    });
    const audio = new Audio({audioManager, player}, pulse, () => now);
    function advance(ms) { now += ms; context.currentTime += ms / 1000; audio.tick(); }
    const sync = (elapsed, own = 0, auto = false) => audio.sync({song: 0, elapsed, own, members: [{auto}, null, null, null]});
    return {audio, audioManager, context, player, bus, play, pulse, clearInterval, advance, sync};
}

test('count-in is private and a live melody remains silent until the player taps', () => {
    const {audio, sync, play, advance} = setup();
    sync(-songs[0].countIn);
    expect(play.mock.calls.map(call => call[2])).toEqual([2]);
    play.mockClear();
    advance(songs[0].countIn);
    expect(play.mock.calls.map(call => call[2])).toEqual([1, 2]);
    audio.sound(0, songs[0].parts[0][0]);
    expect(play.mock.calls.at(-1)[2]).toBe(0);
    sync(0, 0, true);
    expect(play).toHaveBeenCalledTimes(3);
    advance(500);
    expect(play.mock.calls.filter(call => call[2] === 0)).toHaveLength(2);
});

test('audience hears relayed notes on the buffered timeline, with independent effects and piano volumes', () => {
    const {audio, audioManager, player, play, sync, advance, bus, clearInterval} = setup();
    sync(-songs[0].countIn, -1);
    expect(play).not.toHaveBeenCalled();
    sync(0, -1);
    audio.sound(0, songs[0].parts[0][0], 0);
    expect(play.mock.calls[0][5]).toBeCloseTo(1.11);
    expect(bus.gain.value).toBeCloseTo(.4);
    expect(audioManager.musicDucking).toBeLessThan(1);
    player.gridY = 350;
    advance(110);
    expect(play).toHaveBeenCalledTimes(1);
    expect(bus.gain.setTargetAtTime).toHaveBeenLastCalledWith(0, expect.any(Number), expect.any(Number));
    expect(audioManager.musicDucking).toBe(1);
    audio.quiet();
    expect(bus.disconnect).toHaveBeenCalled();
    expect(clearInterval).toHaveBeenCalledWith(1);
});

test('muted listeners still see stage pulses, then resume at the current phrase with no backlog', () => {
    const {audioManager, sync, play, pulse, advance, audio} = setup();
    audioManager.enabled = false;
    sync(0, 0, true);
    expect(pulse).toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
    advance(5000);
    audioManager.enabled = true;
    const note = songs[0].parts[0].find(n => n.at >= 5400);
    advance(note.at - 5000);
    expect(play.mock.calls.filter(call => call[2] === 0)).toEqual([
        [expect.anything(), expect.anything(), 0, note.pitches, note.length, expect.any(Number)]
    ]);
    audio.sync({own: 0, song: -1, elapsed: 0});
    expect(audioManager.musicDucking).toBe(1);
});

test('free jam briefly ducks the town music and uses full performer volume', () => {
    const {audioManager, audio, bus, advance} = setup();
    audio.sync({own: 1, song: -1, elapsed: 0});
    audio.sound(1, Stage.hit(null, 1, 2));
    advance(35);
    expect(audioManager.musicDucking).toBeLessThan(1);
    expect(bus.gain.value).toBe(.8);
    advance(1600);
    expect(audioManager.musicDucking).toBe(1);
});
