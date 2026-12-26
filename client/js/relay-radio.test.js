const fs = require('fs');
const vm = require('vm');
const Soundscape = require('./soundscape');

function setup() {
    let Radio;
    const fetch = jest.fn(async () => ({ok: true, arrayBuffer: async () => new ArrayBuffer(16)}));
    const document = {hidden: false, addEventListener() {}};
    vm.runInNewContext(fs.readFileSync(require.resolve('./relay-radio'), 'utf8'), {
        define(factory) {Radio = factory();}, fetch, document, AbortController
    });
    const node = () => ({connect: jest.fn(), disconnect: jest.fn(), gain: {setTargetAtTime: jest.fn()}});
    const context = {
        state: 'running', currentTime: 0,
        createGain: node,
        createBufferSource: () => Object.assign(new EventTarget(), node(), {start: jest.fn(), stop: jest.fn()}),
        decodeAudioData: jest.fn(async () => ({duration: 7}))
    };
    const soundscape = new Soundscape({AudioContext: jest.fn(() => context)}, document);
    const audio = {
        soundscape, volumes: {sound: 1}, ambienceActive: () => soundscape.enabled,
        setMusicDucking(value) {this.musicDucking = value;}
    };
    const game = {map: {}, audioManager: audio};
    const ended = jest.fn();
    return {radio: new Radio(game, ended), audio, context, soundscape, game, fetch, document, ended};
}

test('radio speech uses the effects mix and restores the previous music level when the recording ends', async () => {
    const {radio, audio, soundscape, fetch, ended} = setup();
    audio.setMusicDucking(.8);
    expect(await radio.play('reactor')).toBe(true);
    expect(fetch.mock.calls[0][0]).toBe('audio/relay/reactor.mp3');
    expect(radio.playing).toBe('reactor');
    const [voice] = soundscape.cues;
    expect(voice.gain.connect).toHaveBeenCalledWith(soundscape.effectsBus);
    expect(audio.musicDucking).toBeLessThan(.8);
    voice.source.dispatchEvent(new Event('ended'));
    expect(ended).toHaveBeenCalledWith('reactor');
    expect(audio.musicDucking).toBe(.8);
    expect(radio.playing).toBeNull();
});

test('a late decode or ended event cannot replace or silence the next recording', async () => {
    const {radio, context, soundscape, fetch, ended, audio} = setup();
    let finish;
    context.decodeAudioData.mockImplementationOnce(() => new Promise(resolve => {finish = resolve;}));
    const pending = radio.play('first');
    await new Promise(resolve => setImmediate(resolve));
    expect(await radio.play('second')).toBe(true);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    finish({duration: 4});
    expect(await pending).toBe(false);
    expect(soundscape.cues.size).toBe(1);
    const [second] = soundscape.cues;
    expect(await radio.play('third')).toBe(true);
    expect(second.source.stop).toHaveBeenCalled();
    second.source.dispatchEvent(new Event('ended'));
    expect(radio.playing).toBe('third');
    expect(audio.musicDucking).toBeLessThan(1);
    radio.stop();
    expect(ended).not.toHaveBeenCalled();
    expect(radio.playing).toBeNull();
    expect(audio.musicDucking).toBe(1);
});

test('disabled effects, a hidden tab or a muted game never start a download', async () => {
    const {radio, fetch, audio, soundscape, document} = setup();
    audio.volumes.sound = 0;
    expect(await radio.play('reactor')).toBe(false);
    audio.volumes.sound = 1;
    document.hidden = true;
    expect(await radio.play('reactor')).toBe(false);
    document.hidden = false;
    soundscape.setEnabled(false);
    expect(await radio.play('reactor')).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
});

test.each(['map', 'mute', 'stop', 'locked'])('%s while loading drops the recording without changing music', async reason => {
    const {radio, game, soundscape, context, audio} = setup();
    const pending = radio.play('reactor');
    if (reason === 'map') game.map = {};
    if (reason === 'mute') audio.volumes.sound = 0;
    if (reason === 'stop') radio.stop();
    if (reason === 'locked') context.state = 'suspended';
    expect(await pending).toBe(false);
    expect(soundscape.cues.size).toBe(0);
    expect(radio.playing).toBeNull();
    expect(audio.musicDucking).toBeUndefined();
});

test('invalid paths and missing or undecodable files fail quietly and allow replay', async () => {
    const {radio, fetch, context} = setup();
    expect(await radio.play('../music/x')).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValueOnce({ok: false});
    expect(await radio.play('reactor')).toBe(false);
    context.decodeAudioData.mockRejectedValueOnce(new Error('Unsupported codec'));
    expect(await radio.play('reactor')).toBe(false);
    expect(radio.playing).toBeNull();
    expect(await radio.play('reactor')).toBe(true);
});
