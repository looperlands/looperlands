const fs = require('fs');
const vm = require('vm');
const crystalSites = require('../../shared/js/burrwood-crystals');
const WorldTime = require('./worldtime-worker');
const beachShow = require('./new-year-showtime-worker');

function setup({safari = true, webAudio = true, howler = true, local = true, mp3 = true, mobile = true, crystals} = {}) {
    const media = [], effects = [], timers = [];
    const documentListeners = new Map();
    const intervals = new Set();
    function element() {
        const listeners = {};
        const sound = {
            paused: true, ended: false, duration: 3, readyState: 4, currentTime: 0, volume: 1,
            addEventListener: jest.fn((event, callback) => {listeners[event] = callback;}),
            removeEventListener: jest.fn(), removeAttribute: jest.fn(), load: jest.fn(),
            play: jest.fn(() => {sound.paused = false; return Promise.resolve();}),
            pause: jest.fn(() => {sound.paused = true;}),
            cloneNode: jest.fn(element), listeners,
        };
        media.push(sound);
        return sound;
    }
    function Howl(options) {
        this.options = options;
        this.load = jest.fn();
        this.unload = jest.fn();
        this.play = jest.fn();
        this.rate = jest.fn();
        this.volume = jest.fn();
        this.stop = jest.fn();
        this.duration = jest.fn(() => 3);
        effects.push(this);
    }
    const origin = local ? 'http://127.0.0.1:8013' : 'https://game.looperlands.io';
    const sandbox = {
        URL,
        window: {
            location: {origin, href: origin + '/'},
            ...(howler ? {Howl, Howler: {usingWebAudio: webAudio}} : {}),
        },
        Detect: {canPlayMP3: () => mp3, isSafari: () => safari, isWindows: () => false},
        document: {
            createElement: jest.fn(element), hidden: false, baseURI: origin + '/',
            addEventListener: (event, callback, capture = false) => {
                if (!documentListeners.has(event)) documentListeners.set(event, new Map());
                documentListeners.get(event).set(callback, capture);
            },
            removeEventListener: (event, callback, capture = false) => {
                const listeners = documentListeners.get(event);
                if (listeners?.get(callback) === capture) listeners.delete(callback);
            },
        },
        _: {
            size: value => value.length,
            each: (values, callback) => Object.values(values).forEach(callback),
            times: (count, callback) => {for (let index = 0; index < count; index++) callback();},
            detect: (values, callback) => values.find(callback),
        },
        console: {log: jest.fn(), debug: jest.fn(), error: jest.fn()},
        setTimeout: (callback, delay) => timers.push({callback, delay}),
        setInterval: (callback, delay) => {
            const interval = {callback, delay};
            intervals.add(interval);
            return interval;
        },
        clearInterval: interval => intervals.delete(interval),
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(require.resolve('./lib/class'), 'utf8'), sandbox);
    sandbox.define = factory => {sandbox.Area = factory();};
    vm.runInContext(fs.readFileSync(require.resolve('./area'), 'utf8'), sandbox);
    sandbox.define = factory => {sandbox.MusicPlayer = factory();};
    vm.runInContext(fs.readFileSync(require.resolve('./musicplayer'), 'utf8'), sandbox);
    sandbox.define = Object.assign(factory => {sandbox.AmbientConfig = factory();}, {amd: true});
    vm.runInContext(fs.readFileSync(require.resolve('./ambientconfig'), 'utf8'), sandbox);
    sandbox.define = Object.assign((deps, factory) => {sandbox.Soundscape = factory(sandbox.AmbientConfig);}, {amd: true});
    vm.runInContext(fs.readFileSync(require.resolve('./soundscape'), 'utf8'), sandbox);
    sandbox.define = factory => {sandbox.FishingSounds = factory();};
    vm.runInContext(fs.readFileSync(require.resolve('./fishingsounds'), 'utf8'), sandbox);
    sandbox.define = Object.assign((_, factory) => {sandbox.BowlingClatter = factory(require('../apps/bowling/rules'));}, {amd: true});
    vm.runInContext(fs.readFileSync(require.resolve('./bowling-clatter'), 'utf8'), sandbox);
    sandbox.define = factory => {sandbox.thunderSound = factory();};
    vm.runInContext(fs.readFileSync(require.resolve('./thunder-sound'), 'utf8'), sandbox);
    sandbox.define = factory => {sandbox.FootstepSounds = factory();};
    vm.runInContext(fs.readFileSync(require.resolve('./footstep-sounds'), 'utf8'), sandbox);
    sandbox.define = (_, factory) => {
        sandbox.CrystalSounds = factory(sandbox.AmbientConfig, crystals || crystalSites, require('./burrwood-light-worker'));
    };
    vm.runInContext(fs.readFileSync(require.resolve('./burrwood-crystal-sounds'), 'utf8'), sandbox);
    sandbox.define = (_, factory) => {sandbox.BeachSounds = factory(sandbox.AmbientConfig, WorldTime, beachShow);};
    vm.runInContext(fs.readFileSync(require.resolve('./new-year-beach-sounds'), 'utf8'), sandbox);
    sandbox.define = (dependencies, factory) => {sandbox.AudioManager = factory(sandbox.Area, sandbox.MusicPlayer, sandbox.AmbientConfig,
        sandbox.Soundscape, sandbox.FishingSounds, sandbox.BowlingClatter, require('../../shared/js/cabinet-cues'), sandbox.thunderSound,
        sandbox.CrystalSounds, sandbox.FootstepSounds, sandbox.BeachSounds);};
    vm.runInContext(fs.readFileSync(require.resolve('./audio'), 'utf8'), sandbox);
    const manager = new sandbox.AudioManager({renderer: {mobile}, playerPositionReady: true, player: {gridX: 1, gridY: 1}});
    const dispatch = (event, stopped = false) => documentListeners.get(event)?.forEach((capture, callback) => {
        if (!stopped || capture) callback();
    });
    return {manager, media, effects, timers, intervals, sandbox, dispatch};
}

test('Safari combat effects reuse decoded sound objects without querying or playing HTML media', () => {
    const {manager, effects, sandbox} = setup();
    const kill = manager.soundEffects.kill1;
    const getSound = jest.spyOn(manager, 'getSound');
    manager.playSound('kill1');
    manager.playSound('kill1');
    manager.playSound('hit1');
    expect(kill.play).toHaveBeenCalledTimes(2);
    expect(manager.soundEffects.hit1.play).toHaveBeenCalledTimes(1);
    expect(effects).toHaveLength(manager.soundNames.length);
    expect(getSound).not.toHaveBeenCalled();
    expect(sandbox.document.createElement).not.toHaveBeenCalled();
});

test('server sound indices select the same effects on the Safari path', () => {
    const {manager} = setup();
    manager.playSound(9);
    manager.playSound('10');
    expect(manager.soundEffects.kill1.play).toHaveBeenCalledTimes(1);
    expect(manager.soundEffects.kill2.play).toHaveBeenCalledTimes(1);
});

test('the short join chime uses the effects mix and respects mute and hidden tabs', () => {
    const {manager, sandbox} = setup();
    manager.soundscape.context = {state: 'running', createBuffer: (_, length, rate) => {
        const samples = new Float32Array(length);
        return {duration: length / rate, getChannelData: () => samples};
    }};
    const connect = manager.soundscape.connect = jest.fn(() => ({}));
    manager.soundscape.effectsBus = {gain: {}};
    manager.playPlayerJoin();
    const [buffer, loop, gain, pan, bus] = connect.mock.lastCall;
    expect(buffer.duration).toBeLessThan(.5);
    const peak = Math.max(...buffer.getChannelData(0).map(Math.abs)) * gain;
    expect(peak).toBeGreaterThan(.1);
    expect(peak).toBeLessThan(.4);
    expect(loop).toBe(false);
    expect(pan).toBe(0);
    expect(bus).toBe(manager.soundscape.effectsBus);
    manager.setVolumes({sound: 0});
    manager.playPlayerJoin();
    manager.setVolumes({sound: 1});
    sandbox.document.hidden = true;
    manager.playPlayerJoin();
    sandbox.document.hidden = false;
    manager.enabled = false;
    manager.playPlayerJoin();
    expect(connect).toHaveBeenCalledTimes(1);
});

test('a nearby geyser pops then decays on the effects channel, with silence when distant or muted', () => {
    const {manager} = setup();
    Object.assign(manager.game, {started: true, map: {isLoaded: true}, player: {gridX: 2, gridY: 3}});
    manager.soundscape.context = {state: 'running', createBuffer: (_, length) => {
        const samples = new Float32Array(length);
        return {getChannelData: () => samples};
    }};
    const connect = manager.soundscape.connect = jest.fn(() => ({}));
    const vent = {x: 4, y: 3, width: 2, height: 2};
    manager.playGeyser(vent);
    const [buffer, loop, gain, pan] = connect.mock.lastCall;
    const samples = buffer.getChannelData(0);
    expect(Math.max(...samples.map(Math.abs))).toBeGreaterThan(.4);
    expect(Math.abs(samples.at(-1))).toBeLessThan(.001);
    expect(loop).toBe(false);
    expect(gain).toBeGreaterThan(0);
    expect(pan).toBeGreaterThan(0);
    manager.playGeyser({...vent, x: 30});
    manager.volumes.sound = 0;
    manager.playGeyser(vent);
    expect(connect).toHaveBeenCalledTimes(1);
});

test('fishing cues use audible, cached one-shots within earshot and honor mute', () => {
    const {manager} = setup();
    manager.game.started = true;
    const context = manager.soundscape.context = {state: 'running', createBuffer: jest.fn((channels, length) => {
        const samples = new Float32Array(length);
        return {getChannelData: () => samples};
    })};
    const connect = manager.soundscape.connect = jest.fn(() => ({}));
    const shore = {gridX: 3, gridY: 1};
    const cues = ['cast', 'land', 'sizzle', 'bite', 'reel'];
    for (const cue of cues) {
        manager.playFishingSound(cue, shore);
        const [buffer, loop, gain, pan] = connect.mock.lastCall;
        const peak = Math.max(...buffer.getChannelData(0).map(Math.abs));
        expect(peak).toBeGreaterThan(.15); expect(peak).toBeLessThanOrEqual(1);
        expect(loop).toBe(false); expect(gain).toBeGreaterThan(0); expect(pan).toBeGreaterThan(0);
    }
    for (const cue of cues) manager.playFishingSound(cue, shore);
    expect(context.createBuffer).toHaveBeenCalledTimes(cues.length);
    manager.playFishingSound('land', {gridX: 20, gridY: 20});
    manager.enabled = false;
    manager.playFishingSound('bite', shore);
    expect(connect).toHaveBeenCalledTimes(2 * cues.length);
});

function installWebAudio(sandbox) {
    const node = () => ({
        gain: {setTargetAtTime: jest.fn()}, pan: {setTargetAtTime: jest.fn()}, connect: jest.fn(), disconnect: jest.fn()
    });
    const context = {
        state: 'running', currentTime: 0, createGain: node, createStereoPanner: node,
        resume: jest.fn(async () => {context.state = 'running';}), close: jest.fn(async () => {}),
        createBufferSource: jest.fn(() => ({...node(), playbackRate: {}, start: jest.fn(), stop: jest.fn()})),
        createBuffer: jest.fn((channels, length, sampleRate) => {
            const samples = new Float32Array(length);
            return {length, sampleRate, getChannelData: () => samples};
        })
    };
    sandbox.window.AudioContext = jest.fn(() => context);
    return context;
}

test('game audio requests media playback for Web Audio and releases only its own session on mute', () => {
    const {manager, sandbox} = setup();
    const audioSession = {type: 'auto'};
    sandbox.window.navigator = {audioSession, maxTouchPoints: 5};
    manager.enable();
    expect(audioSession.type).toBe('playback');
    manager.enable();
    manager.disable();
    expect(audioSession.type).toBe('auto');
    audioSession.type = 'play-and-record';
    manager.enable();
    expect(audioSession.type).toBe('play-and-record');
    manager.destroy();
    expect(audioSession.type).toBe('play-and-record');
});

test('a refused session change leaves browser audio available', () => {
    const {manager, sandbox, dispatch} = setup();
    sandbox.window.navigator = {maxTouchPoints: 5, audioSession: {
        get type() {return 'auto';},
        set type(value) {throw new Error('Unsupported session ' + value);}
    }};
    const scene = installWebAudio(sandbox);
    manager.enable();
    manager.playSound('loot');
    expect(manager.soundEffects.loot.play).toHaveBeenCalled();
    scene.state = 'interrupted';
    dispatch('touchend');
    expect(scene.state).toBe('running');
});

test('desktop Safari keeps its existing audio session', () => {
    const {manager, sandbox} = setup({mobile: false});
    const audioSession = {type: 'auto'};
    sandbox.window.navigator = {audioSession, maxTouchPoints: 0};
    manager.enable();
    expect(audioSession.type).toBe('auto');
});

function setupFixedMediaVolume({audioSession = {type: 'auto'}, hidden = false, howler = true} = {}) {
    const audio = setup({howler});
    const {manager, sandbox} = audio;
    sandbox.window.navigator = {audioSession, maxTouchPoints: 5};
    sandbox.document.hidden = hidden;
    const context = installWebAudio(sandbox);
    const source = {connect: jest.fn(), disconnect: jest.fn()};
    context.createMediaElementSource = jest.fn(() => source);
    manager.enable();
    return {...audio, context, source};
}

test('fixed-volume iPhone music follows the game mix and fades across local tracks, leaving streams independent', () => {
    const {manager, media, context, source} = setupFixedMediaVolume();
    manager.playMusicByName('village');
    expect(context.createMediaElementSource).toHaveBeenCalledWith(media[0]);
    expect(media[0].volume).toBe(1); // The gain node alone applies the mix.
    const [output] = source.connect.mock.calls[0];
    expect(output.connect).toHaveBeenCalledWith(context.destination);
    expect(output.gain.value).toBeCloseTo(.035);
    manager.setVolumes({music: .5, ambient: 0, sound: 0});
    manager.musicPlayer.setLevel(.3);
    expect(output.gain.value).toBeCloseTo(.035 * .5 * .3, 6);
    manager.playMusicByName('forest');
    expect(output.gain.value).toBeCloseTo(.035 * .5, 6);
    expect(media[0].src).toBe('audio/music/forest.mp3');
    expect(media[0].volume).toBe(1);
    manager.setVolumes({music: 0});
    expect(output.gain.value).toBe(0);
    manager.playStreamMusic('https://example.com/radio.mp3');
    expect(media[1].play).toHaveBeenCalled();
    expect(context.createMediaElementSource).toHaveBeenCalledTimes(1);
    manager.destroy();
    expect(source.disconnect).toHaveBeenCalled();
    expect(output.disconnect).toHaveBeenCalled();
});

test.each([null, {type: 'playback'}])('music gain works without owning the audio session (%j)', audioSession => {
    const {manager, context, source, dispatch} = setupFixedMediaVolume({audioSession});
    manager.setVolumes({music: 0});
    manager.playMusicByName('village');
    const [output] = source.connect.mock.calls[0];
    expect(output.gain.value).toBe(0);
    dispatch('touchend');
    manager.setVolumes({music: .25});
    expect(output.gain.value).toBeCloseTo(.035 * .25, 6);
    expect(context.createMediaElementSource).toHaveBeenCalledTimes(1);
    manager.destroy();
    if (audioSession) expect(audioSession.type).toBe('playback');
});

test('a late unlock applies the saved gain to an already requested track without restarting it', () => {
    const {manager, sandbox, dispatch, context, source, media} = setupFixedMediaVolume({hidden: true});
    manager.setVolumes({music: 0});
    manager.playMusicByName('forest');
    expect(media[0].muted).toBe(true);
    expect(context.createMediaElementSource).not.toHaveBeenCalled();
    sandbox.document.hidden = false;
    dispatch('touchend');
    const [output] = source.connect.mock.calls[0];
    expect(output.gain.value).toBe(0);
    manager.setVolumes({music: .5});
    expect(output.gain.value).toBeCloseTo(.035 * .5, 6);
    expect(media[0].muted).toBe(false);
    expect(media[0].play).toHaveBeenCalledTimes(1);
    manager.destroy();
});

test('same-origin streams use music gain and switching to a remote stream restores native playback and mute', () => {
    const {manager, context, source, media} = setupFixedMediaVolume();
    manager.playStreamMusic('http://127.0.0.1:8013/audio/live.mp3');
    const [output] = source.connect.mock.calls[0];
    manager.setVolumes({music: .5});
    expect(output.gain.value).toBeCloseTo(.035 * .5, 6);
    manager.playStreamMusic('https://example.com/radio.mp3');
    expect(source.disconnect).toHaveBeenCalled();
    expect(media[0].paused).toBe(true);
    expect(media[1].play).toHaveBeenCalled();
    manager.setVolumes({music: 0});
    expect(media[1].muted).toBe(true);
    manager.setVolumes({music: 1});
    expect(media[1].muted).toBe(false);
    expect(context.createMediaElementSource).toHaveBeenCalledTimes(1);
    manager.playStreamMusic('audio/live.mp3');
    expect(context.createMediaElementSource).toHaveBeenLastCalledWith(media[1]);
    manager.destroy();
});

test('a local stream unlocks and recovers independently while Game audio stays off', () => {
    const {manager, sandbox, context, source, dispatch} = setupFixedMediaVolume({hidden: true});
    manager.disable();
    const session = sandbox.window.navigator.audioSession;
    expect(session.type).toBe('auto');
    const effects = sandbox.window.Howler.ctx = {state: 'suspended', resume: jest.fn()};
    sandbox.document.hidden = false;
    manager.setVolumes({music: .25});
    manager.playStreamMusic('audio/live.mp3');
    manager.disable();
    expect(session.type).toBe('playback');
    const [output] = source.connect.mock.calls[0];
    expect(output.gain.value).toBeCloseTo(.035 * .25, 6);
    context.state = 'interrupted';
    dispatch('visibilitychange');
    expect(context.state).toBe('running');
    expect(effects.resume).not.toHaveBeenCalled();
    manager.playStreamMusic(null);
    expect(session.type).toBe('auto');
    context.state = 'suspended';
    dispatch('touchend');
    expect(context.state).toBe('suspended');
    manager.playStreamMusic('audio/live.mp3');
    manager.destroy();
    expect(session.type).toBe('auto');
});

test('HTML effects on touch Safari follow the live effects bus when Howler is unavailable', () => {
    const {manager, context, source} = setupFixedMediaVolume({howler: false});
    manager.playSound('hit1');
    const sound = manager.sounds.hit1[0];
    expect(context.createMediaElementSource).toHaveBeenCalledWith(sound);
    expect(source.connect).toHaveBeenCalledWith(manager.soundscape.effectsBus);
    manager.setVolumes({sound: 0});
    expect(manager.soundscape.effectsBus.gain.value).toBe(0);
    manager.setVolumes({sound: .25});
    expect(manager.soundscape.effectsBus.gain.value).toBeCloseTo(.09 * .25, 6);
    expect(sound.volume).toBe(1);
    manager.destroy();
});

test('a browser refusing a media source can still play the area track directly', () => {
    const {manager, media, context} = setupFixedMediaVolume();
    context.createMediaElementSource.mockImplementation(() => {throw new Error('Unsupported');});
    manager.playMusicByName('village');
    expect(media[0].play).toHaveBeenCalled();
    expect(media[0].paused).toBe(false);
    manager.setVolumes({music: 0});
    expect(media[0].muted).toBe(true);
    manager.setVolumes({music: .25});
    expect(media[0].muted).toBe(false);
    manager.destroy();
});

test.each(['touchend', 'click'])('a %s consumed by a game control unlocks Safari effects and ambience', event => {
    const {manager, sandbox, dispatch} = setup();
    const scene = installWebAudio(sandbox);
    const effects = sandbox.window.Howler.ctx = {state: 'suspended', resume: jest.fn(async () => {effects.state = 'running';})};
    scene.state = 'suspended';
    dispatch(event, true);
    expect(scene.state).toBe('running');
    expect(effects.state).toBe('running');
    dispatch(event, true);
    expect(effects.resume).toHaveBeenCalledTimes(1);
    expect(scene.resume).toHaveBeenCalledTimes(1);
});

test('interrupted Web Audio retries on return and on the next tap without waking muted or destroyed audio', async () => {
    const {manager, sandbox, dispatch} = setup();
    const scene = installWebAudio(sandbox);
    const effects = sandbox.window.Howler.ctx = {state: 'running', resume: jest.fn(async () => {effects.state = 'running';})};
    manager.enable();
    sandbox.document.hidden = true;
    scene.state = effects.state = 'interrupted';
    dispatch('visibilitychange');
    dispatch('touchend');
    expect(effects.resume).not.toHaveBeenCalled();
    expect(scene.resume).not.toHaveBeenCalled();
    scene.resume.mockRejectedValueOnce(new Error('Gesture required'));
    sandbox.document.hidden = false;
    dispatch('visibilitychange');
    await Promise.resolve();
    expect(effects.state).toBe('running');
    expect(scene.resume).toHaveBeenCalledTimes(1);
    dispatch('touchend', true);
    expect(scene.state).toBe('running');
    manager.disable();
    scene.state = effects.state = 'interrupted';
    dispatch('touchend');
    dispatch('visibilitychange');
    expect(effects.state).toBe('interrupted');
    expect(scene.state).toBe('interrupted');
    manager.destroy();
    dispatch('click');
    expect(effects.state).toBe('interrupted');
    expect(scene.state).toBe('interrupted');
});

function beach() {
    const {manager, sandbox, dispatch} = setup();
    const context = installWebAudio(sandbox), game = manager.game;
    const scene = {id: '633'}, shore = {sceneId: 633, x: 58, y: 466};
    game.started = true;
    game.map = {mapId: 'main', isLoaded: true};
    game.renderer = {getWidth: () => 960, getHeight: () => 448, scale: 2};
    game.player = {gridX: 63, gridY: 465, getScene: () => scene};
    game.worldFx = {enabled: (name, animated = true) => name === 'ambience' && !game.quiet && !(animated && game.reduced)};
    game.worldAmbience = {config: {rendererExtensions: [{id: 'new-year-fireworks', data: shore}]}};
    sandbox.window.AbortController = AbortController;
    sandbox.window.fetch = jest.fn(async url => ({ok: true, arrayBuffer: async () => ({url})}));
    context.decodeAudioData = async ({url}) => ({url, duration: url.includes('launch') ? .9 : 2});
    dispatch('pointerdown');
    const tick = time => {
        game.getWorldTime = () => WorldTime.duration * 20 / 24 + time;
        manager.updateAmbience();
    };
    return {manager, game, scene, tick, audio: manager.soundscape, fetch: sandbox.window.fetch, document: sandbox.document};
}

test('Party Beach preloads nearby and pans the flight and burst on the ambience channel in show time', async () => {
    const {manager, tick, audio, fetch, scene} = beach();
    manager.setVolumes({sound: 0});
    const [palm, shell] = beachShow.shots;
    tick(palm.at - 50);
    await new Promise(resolve => setImmediate(resolve));
    expect(fetch).toHaveBeenCalledTimes(3);
    tick(palm.at);
    tick(palm.at);
    const [launch] = audio.cues;
    expect(launch.source.buffer.url).toBe('audio/sounds/firework-launch.mp3');
    expect(launch.source.buffer.duration / launch.source.playbackRate.value).toBeCloseTo(palm.burstAt / 1000);
    expect(launch.pan.connect).toHaveBeenCalledWith(audio.ambientBus);
    expect(launch.pan.pan.value).toBeLessThan(0);
    for (let t = 100; t < palm.burstAt; t += 100) tick(palm.at + t);
    tick(palm.at + palm.burstAt);
    expect(audio.cues.size).toBe(2);
    const [, boom] = audio.cues;
    expect(boom.source.buffer.url).toBe('audio/sounds/firework-boom.mp3');
    expect(boom.gain.gain.value).toBeGreaterThan(launch.gain.gain.value);
    expect(boom.pan.pan.value).toBeLessThan(launch.pan.pan.value);
    launch.source.onended();
    boom.source.onended();
    tick(shell.at + shell.burstAt - 20);
    tick(shell.at + shell.burstAt);
    const [crackle] = audio.cues;
    expect(crackle.source.buffer.url).toBe('audio/sounds/firework-crackle.mp3');
    expect(crackle.pan.pan.value).toBeGreaterThan(0);
    scene.id = 1;
    tick(shell.at + shell.burstAt + 20);
    expect(crackle.source.stop).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(3);
});

test('the phone mix follows the narrower fan when a shell moves to the other side of a listener', async () => {
    const {tick, game, audio} = beach();
    game.renderer = {getWidth: () => 480, getHeight: () => 224, scale: 2};
    game.player.gridX = 59;
    const left = beachShow.shots.find(shot => shot.x < 0);
    const burst = left.at + left.burstAt;
    tick(burst - 50);
    await new Promise(resolve => setImmediate(resolve));
    tick(burst);
    const [voice] = audio.cues;
    expect(voice.pan.pan.value).toBeGreaterThan(0);
});

test('the beach stays silent outside the local show and skips missed cues on decode, late arrival and clock jumps', async () => {
    const {manager, game, tick, audio, fetch, document} = beach();
    const [first, second] = beachShow.shots;
    tick(-1);
    tick(beachShow.duration);
    game.player.gridX = 12;
    tick(0);
    game.player.gridX = 63;
    game.reduced = true;
    tick(0);
    game.reduced = false;
    game.quiet = true;
    tick(0);
    game.quiet = false;
    manager.setVolumes({ambient: 0});
    tick(0);
    manager.setVolumes({ambient: 1});
    document.hidden = true;
    tick(0);
    document.hidden = false;
    expect(fetch).not.toHaveBeenCalled();
    tick(first.at - 10);
    tick(first.at);
    await new Promise(resolve => setImmediate(resolve));
    tick(first.at + 10);
    tick(second.at + second.burstAt);
    tick(first.at);
    game.worldAmbience.config = null;
    tick(first.at + first.burstAt - 10);
    tick(first.at + first.burstAt);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(audio.cues.size).toBe(0);
});

function walking() {
    const {manager, sandbox, dispatch} = setup();
    const context = installWebAudio(sandbox);
    const bytes = fs.readFileSync(require.resolve('../audio/sounds/bootsteps.wav'));
    const recording = {duration: bytes.readUInt32LE(40) / bytes.readUInt32LE(28)};
    sandbox.window.AbortController = AbortController;
    sandbox.window.fetch = jest.fn(async () => ({ok: true, arrayBuffer: async () => bytes}));
    context.decodeAudioData = jest.fn(async () => recording);
    dispatch('pointerdown');
    return {manager, context, host: sandbox.window, recording, bytes};
}

test('footsteps load once during active play, with no delayed sounds when decoding finishes', async () => {
    const {manager, context, host, recording} = walking();
    manager.playFootstep('wood');
    Object.assign(manager.game, {started: true, map: {isLoaded: true}});
    manager.setVolumes({sound: 0});
    manager.playFootstep('wood');
    manager.setVolumes({sound: .5, ambient: 0});
    manager.game.minigameLoaded = true;
    manager.playFootstep('wood');
    expect(host.fetch).not.toHaveBeenCalled();
    manager.game.minigameLoaded = false;
    manager.playFootstep('wood');
    manager.playFootstep('wood');
    await new Promise(resolve => setImmediate(resolve));
    expect(context.createBufferSource).not.toHaveBeenCalled();
    manager.playFootstep('wood');
    expect(host.fetch).toHaveBeenCalledTimes(1);
    const base = 'https://game.looperlands.io/_client/revision/';
    expect(new URL(host.fetch.mock.calls[0][0], base).href).toBe(base + 'audio/sounds/bootsteps.wav');
    const [footstep] = manager.soundscape.cues;
    expect(footstep.source.buffer).toBe(recording);
    expect(footstep.pan.connect).toHaveBeenCalledWith(manager.soundscape.effectsBus);
    expect(manager.soundscape.effectsBus.gain.value).toBe(.045);
    expect(footstep.source.loop).toBe(false);
    manager.disable();
    expect(footstep.source.stop).toHaveBeenCalled();
});

test('a sustained walk stays audible and paced across alternating tiles even after a short clip ends', () => {
    const {manager, context, recording} = walking();
    Object.assign(manager.game, {started: true, map: {isLoaded: true}});
    manager.soundscape.buffers.set('bootsteps', recording);
    const steps = [];
    for (let tick = 0; tick < 100; tick++) {
        context.currentTime = tick / 10;
        manager.playFootstep(tick % 2 ? 'wood' : 'stone');
        const [step] = manager.soundscape.cues;
        if (!step) continue;
        steps.push(step);
        step.source.onended();
    }
    expect(steps.length).toBeGreaterThanOrEqual(24);
    expect(steps.length).toBeLessThanOrEqual(30);
    const gains = steps.map(step => step.gain.gain.value);
    expect(Math.min(...gains)).toBeGreaterThan(.3);
    expect(Math.max(...gains)).toBeLessThan(.55);
    expect(new Set(steps.map(step => step.source.playbackRate.value)).size).toBeGreaterThan(1);
    expect(new Set(gains).size).toBeGreaterThan(1);
});

test('each surface draws distinct, tapered clips and excludes its last four footfalls', () => {
    const {manager, context, recording, bytes} = walking();
    Object.assign(manager.game, {started: true, map: {isLoaded: true}});
    manager.soundscape.buffers.set('bootsteps', recording);
    const sampleRate = bytes.readUInt32LE(24);
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset + 44, (bytes.length - 44) / 2);
    const played = new Set();
    for (const surface of ['ground', 'grass', 'soil', 'stone', 'sand', 'wood', 'rug', 'water', 'snow']) {
        const offsets = [];
        for (let i = 0; i < 24; i++) {
            context.currentTime += .4;
            manager.playFootstep(surface);
            const [step] = manager.soundscape.cues;
            const [, offset, duration] = step.source.start.mock.calls[0];
            expect(offsets.slice(-4)).not.toContain(offset);
            offsets.push(offset);
            if (i < 8) {
                const start = Math.round(offset * sampleRate);
                const clip = pcm.slice(start, start + Math.round(duration * sampleRate));
                expect(clip.length).toBe(Math.round(duration * sampleRate));
                expect(Math.abs(clip[0]) + Math.abs(clip.at(-1))).toBe(0);
                expect(Math.max(...clip.map(Math.abs))).toBeGreaterThan(1000);
                played.add(start);
            }
            step.source.onended();
        }
    }
    expect(played.size).toBe(72);
});

test('a missing footstep asset stays silent without retrying on every stride', async () => {
    const {manager, context, host} = walking();
    Object.assign(manager.game, {started: true, map: {isLoaded: true}});
    host.fetch.mockResolvedValue({ok: false});
    manager.playFootstep('grass');
    await new Promise(resolve => setImmediate(resolve));
    context.currentTime = 1;
    manager.playFootstep('stone');
    expect(host.fetch).toHaveBeenCalledTimes(1);
    expect(context.createBufferSource).not.toHaveBeenCalled();
});

test('thunder varies by strike, runs once on the ambience bus and stops with the game', () => {
    const {manager, sandbox, dispatch} = setup();
    Object.assign(manager.game, {started: true, map: {isLoaded: true}});
    const context = installWebAudio(sandbox);
    const strike = {intensity: .5, seed: 87};
    manager.playThunder(strike);
    dispatch('pointerdown');
    manager.setVolumes({ambient: 0});
    manager.playThunder(strike);
    manager.setVolumes({ambient: .7, sound: 0});
    sandbox.document.hidden = true;
    manager.playThunder(strike);
    sandbox.document.hidden = false;
    manager.game.minigameLoaded = true;
    manager.playThunder(strike);
    manager.game.minigameLoaded = false;
    manager.playThunder({...strike, intensity: NaN});
    expect(context.createBuffer).not.toHaveBeenCalled();

    manager.playThunder(strike);
    manager.playThunder(strike);
    expect(context.createBuffer).toHaveBeenCalledTimes(1);
    const [first] = manager.soundscape.cues;
    expect(first.source.loop).toBe(false);
    expect(first.pan.connect).toHaveBeenCalledWith(manager.soundscape.ambientBus);
    const samples = first.source.buffer.getChannelData(0);
    const peak = values => values.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    expect(peak(samples)).toBeLessThan(1);
    expect(peak(samples.subarray(0, samples.length / 2))).toBeGreaterThan(.4);
    expect(peak(samples.subarray(-1000))).toBeLessThan(.01);
    first.source.onended();
    manager.playThunder({intensity: 1, seed: 88});
    const [next] = manager.soundscape.cues;
    expect(next.source.buffer.getChannelData(0)[1000]).not.toBe(samples[1000]);
    expect(next.gain.gain.value).toBeGreaterThan(first.gain.gain.value);
    manager.setVolumes({ambient: 0});
    expect(manager.soundscape.ambientBus.gain.value).toBe(0);
    manager.disable();
    expect(next.source.stop).toHaveBeenCalled();
    manager.setVolumes({ambient: 1});
    manager.playThunder(strike);
    expect(context.createBuffer).toHaveBeenCalledTimes(2);
});

function crystalCave() {
    const sites = [{x: 12, y: 8, note: 0}, {x: 35, y: 8, note: 0, nightOnly: true}];
    const {manager, sandbox, dispatch} = setup({crystals: {...crystalSites, sites}});
    const context = installWebAudio(sandbox), game = manager.game;
    game.started = true;
    game.map = {mapId: 'burrwood', isLoaded: true, authoringActions: {'12.10': {action: 'singCopper'}}};
    game.player = {gridX: 2, gridY: 8};
    dispatch('pointerdown');
    const move = (time, x, y = 8) => {
        context.currentTime = time;
        game.player.gridX = x;
        game.player.gridY = y;
        manager.updateAmbience();
    };
    return {manager, game, context, move, audio: manager.soundscape};
}

test('only the nearest in-room crystal tinkles, follows the listener and rests between strikes', () => {
    const {manager, game, context, move, audio} = crystalCave();
    move(0, 2);
    manager.setVolumes({ambient: 0});
    move(.2, 10);
    manager.setVolumes({ambient: 1, sound: 0});
    game.player.getScene = () => ({contains: tile => tile.gridX < 11});
    move(.4, 10);
    expect(context.createBuffer).not.toHaveBeenCalled();
    game.player.getScene = () => null;
    move(.6, 10);
    const [near] = audio.cues;
    expect(near.pan.connect).toHaveBeenCalledWith(audio.ambientBus);
    expect(near.pan.pan.value).toBeGreaterThan(0);
    move(.8, 15);
    expect(near.pan.pan.setTargetAtTime.mock.lastCall[0]).toBeLessThan(0);
    expect(near.gain.gain.setTargetAtTime.mock.lastCall[0]).toBeLessThan(near.gain.gain.value);
    near.source.onended();
    move(3, 12);
    expect(audio.cues.size).toBe(0);
    move(10, 12);
    const [again] = audio.cues;
    expect(again.source.buffer).toBe(near.source.buffer);
    move(10.2, 25);
    expect(again.source.stop).toHaveBeenCalled();
    again.source.onended();
    game.map = {mapId: 'duckville', isLoaded: true};
    move(22, 12);
    expect(audio.cues.size).toBe(0);
});

test('a playable outcrop and its approach tile share a single ambient source and cooldown', () => {
    const {move, audio} = crystalCave();
    move(0, 12, 14); // Within range of the action tile, but too far from the crystal.
    expect(audio.cues.size).toBe(0);
    move(.2, 12, 10);
    const [tinkle] = audio.cues;
    expect(tinkle.gain.gain.value).toBeGreaterThan(0);
    move(.4, 12, 8);
    expect(tinkle.gain.gain.setTargetAtTime.mock.lastCall[0]).toBeGreaterThan(tinkle.gain.gain.value);
    tinkle.source.onended();
    move(2, 12, 8);
    expect(audio.cues.size).toBe(0);
});

test('decorative crystal shards start at the night garden switch and stop at dawn', () => {
    const {game, move, audio} = crystalCave();
    game.getWorldTime = () => WorldTime.previewTime(null, 0, 17.99);
    move(0, 35);
    expect(audio.cues.size).toBe(0);
    game.getWorldTime = () => WorldTime.previewTime(null, 0, 18);
    move(.2, 35);
    const [shard] = audio.cues;
    expect(shard.pan.connect).toHaveBeenCalledWith(audio.ambientBus);
    game.getWorldTime = () => WorldTime.previewTime(null, 0, 6.01);
    move(.4, 35);
    expect(shard.source.stop).toHaveBeenCalled();
});

test('the puzzle replaces tinkles with simultaneous pitched effects, restoring the mix and stopping on exit', () => {
    const {manager, audio, move, context} = crystalCave();
    move(0, 12);
    const [near] = audio.cues;
    const music = manager.musicPlayer.volume;
    manager.setCrystalPuzzleOpen(true);
    expect(near.source.stop).toHaveBeenCalled();
    near.source.onended();
    expect(manager.musicPlayer.volume).toBeLessThan(music);
    manager.setVolumes({sound: 0});
    manager.playCrystalChord([0]);
    move(15, 12);
    expect(audio.cues.size).toBe(0);
    manager.setVolumes({ambient: 0, sound: 1});
    manager.playCrystalChord([0]);
    const [key] = audio.cues;
    expect(key.pan.connect).toHaveBeenCalledWith(audio.effectsBus);
    expect(key.source.buffer).toBe(near.source.buffer);
    manager.playCrystalChord([0, 1, 2]);
    expect(key.source.stop).toHaveBeenCalled();
    key.source.onended();
    const [chord] = audio.cues;
    const buffer = chord.source.buffer, samples = buffer.getChannelData(0);
    // Measure the first part of the strike to distinguish a chord from an arpeggio.
    const amplitude = hz => {
        let sum = 0;
        for (let i = 0; i < 4410; i++) sum += samples[i] * Math.sin(2 * Math.PI * hz * i / buffer.sampleRate);
        return Math.abs(sum * 2 / 4410);
    };
    for (const pitch of [293.665, 349.228, 440]) expect(amplitude(pitch)).toBeGreaterThan(.1);
    for (const pitch of [523.251, 659.255]) expect(amplitude(pitch)).toBeLessThan(.02);
    expect(samples.at(-1)).toBe(0);
    manager.setCrystalPuzzleOpen(false);
    expect(chord.source.stop).toHaveBeenCalled();
    expect(manager.musicPlayer.volume).toBe(music);
    manager.playCrystalChord([3]);
    expect(context.createBufferSource).toHaveBeenCalledTimes(3);
});

test('confirmed combo audio caps pitch and respects the existing audio switch', () => {
    const {manager} = setup();
    manager.playConfirmedImpact(5, false);
    expect(manager.soundEffects.hit1.rate).toHaveBeenCalledWith(1.24, undefined);
    manager.playConfirmedImpact(50, true);
    expect(manager.soundEffects.hit2.rate).toHaveBeenCalledWith(1.24 * .88, undefined);
    manager.disable();
    manager.playConfirmedImpact(3, true);
    expect(manager.soundEffects.hit1.play).toHaveBeenCalledTimes(1);
});

test('preview bass context is unlocked by a gesture, reused, suspended and closed with game audio', () => {
    const {manager,sandbox} = setup();
    const context={state:'suspended',resume:jest.fn(()=>Promise.resolve()),suspend:jest.fn(()=>Promise.resolve()),close:jest.fn(()=>Promise.resolve())};
    sandbox.window.AudioContext=jest.fn(()=>context);
    manager.prepareImpactAudio();manager.prepareImpactAudio();
    expect(sandbox.window.AudioContext).toHaveBeenCalledTimes(1);expect(context.resume).toHaveBeenCalledTimes(2);
    manager.disable();manager.prepareImpactAudio();expect(context.resume).toHaveBeenCalledTimes(2);
    expect(context.suspend).toHaveBeenCalledTimes(1);manager.destroy();expect(context.close).toHaveBeenCalledTimes(1);
});

test.each([true, false])('repeating sounds vary subtly on each play (Web Audio: %s)', safari => {
    const {manager, sandbox} = setup({safari});
    sandbox.Math = Object.create(Math);
    sandbox.Math.random = jest.fn().mockReturnValueOnce(0).mockReturnValueOnce(1);
    const sound = safari ? manager.soundEffects.hit1 : manager.sounds.hit1[0];
    if (safari) sound.play.mockReturnValueOnce(21).mockReturnValueOnce(22);
    manager.playSound('hit1');
    if (safari) expect(sound.rate).toHaveBeenLastCalledWith(0.92, 21);
    else {
        expect(sound.playbackRate).toBe(0.92);
        expect(sound.preservesPitch).toBe(false);
    }
    manager.playSound(6); // hit1, as sent by the server
    if (safari) expect(sound.rate).toHaveBeenLastCalledWith(1.08, 22);
    else {
        expect(manager.sounds.hit1[1].playbackRate).toBe(1.08);
        expect(sound.playbackRate).toBe(0.92);
    }
    manager.playSound('achievement');
    expect(sandbox.Math.random).toHaveBeenCalledTimes(2);
    if (safari) expect(manager.soundEffects.achievement.rate).not.toHaveBeenCalled();
    else expect(manager.sounds.achievement[0].playbackRate).toBe(1);
});

test('rapid HTML effects overlap up to the channel limit and reuse finished channels', () => {
    const {manager} = setup({safari: false});
    const channels = manager.sounds.loot;
    manager.setVolumes({sound: .5});
    for (let i = 0; i <= channels.length; i++) manager.playSound('loot');
    for (const channel of channels) {
        expect(channel.play).toHaveBeenCalledTimes(1);
        expect(channel.volume).toBeCloseTo(.045);
    }

    const finished = channels[2];
    finished.ended = true;
    finished.currentTime = finished.duration;
    manager.playSound('loot');
    expect(finished.currentTime).toBe(0);
    expect(finished.play).toHaveBeenCalledTimes(2);
});

test('a new HTML effect starts at the beginning after audio was disabled mid-play', () => {
    const {manager} = setup({safari: false});
    manager.playSound('chest');
    const sound = manager.sounds.chest[0];
    sound.currentTime = .2;
    manager.disable();
    manager.playSound('chest');
    expect(sound.play).toHaveBeenCalledTimes(1);
    manager.enable();
    manager.playSound('chest');
    expect(sound.currentTime).toBe(0);
    expect(sound.play).toHaveBeenCalledTimes(2);
});

test('disabling audio stops current effects and prevents playback until enabled again', () => {
    const {manager, effects} = setup();
    manager.playSound('kill1');
    manager.disable();
    for (const sound of effects) expect(sound.stop).toHaveBeenCalledTimes(1);
    manager.playSound('kill1');
    expect(manager.soundEffects.kill1.play).toHaveBeenCalledTimes(1);
    manager.enable();
    manager.playSound('kill1');
    expect(manager.soundEffects.kill1.play).toHaveBeenCalledTimes(2);
});

test.each([true, false])('Safari area music starts without waiting for sound effects (mobile: %s)', mobile => {
    const {manager, media} = setup({mobile});
    expect(media).toHaveLength(0);
    manager.addArea(0, 0, 10, 10, 'village');
    manager.updateMusic();
    expect(media).toHaveLength(1);
    expect(media[0].src).toBe('audio/music/village.mp3');
    expect(media[0].loop).toBe(true);
    expect(media[0].play).toHaveBeenCalledTimes(1);
});

test.each([
    {safari: false}, {webAudio: false}, {howler: false},
])('keeps HTML playback available when Web Audio effects are not selected: %j', options => {
    const {manager, effects} = setup(options);
    manager.playSound('kill1');
    expect(effects).toHaveLength(0);
    expect(manager.sounds.kill1).toHaveLength(4);
    expect(manager.sounds.kill1[0].play).toHaveBeenCalledTimes(1);
});

test('a failed Web Audio load releases its resources and falls back to the same asset', () => {
    const {manager} = setup({local: false, mp3: false});
    const effect = manager.soundEffects.kill1;
    effect.options.onloaderror();
    expect(effect.unload).toHaveBeenCalledTimes(1);
    expect(manager.soundEffects.kill1).toBeUndefined();
    expect(manager.sounds.kill1[0].src).toBe(effect.options.src[0]);
    expect(manager.sounds.kill1[0].src).toBe('audio/sounds/kill1.ogg');
    manager.playSound('kill1');
    expect(manager.sounds.kill1[0].play).toHaveBeenCalledTimes(1);
});

test('the Nexus Arcade soundtrack and UFO effects resolve inside the active client release', () => {
    const {manager} = setup({local: false});
    const base = 'https://game.looperlands.io/_client/revision/';
    const map = require('../maps/world_client_duckville.json');
    for (const area of map.musicAreas) manager.addArea(area.x, area.y, area.w, area.h, area.id);
    manager.game.player = {gridX: 97, gridY: 138};
    manager.updateMusic();
    expect(new URL(manager.musicPlayer.source, base).href).toBe(base + 'audio/music/pixelparty.mp3');
    expect(new URL(manager.soundEffects['ufo-coin'].options.src[0], base).href).toBe(base + 'audio/sounds/ufo-coin.mp3');
});

test('music ducking uses Web Audio duration and restores volume at the existing time', () => {
    const {manager, timers} = setup();
    manager.currentMusic = {sound: {}};
    const lower = jest.spyOn(manager, 'lowerCurrentMusicVolume').mockImplementation(() => {});
    const raise = jest.spyOn(manager, 'raiseCurrentMusicVolume').mockImplementation(() => {});
    manager.playSound('npc', true);
    expect(lower).toHaveBeenCalledTimes(1);
    expect(timers).toHaveLength(1);
    expect(timers[0].delay).toBe(2000);
    timers[0].callback();
    expect(raise).toHaveBeenCalledTimes(1);
});

test('area changes reuse the permitted media element and cancel an old fade', async () => {
    const {manager, media, intervals} = setup();
    manager.addArea(0, 0, 10, 10, 'village');
    manager.addArea(10, 0, 10, 10, 'forest');
    manager.updateMusic();
    await Promise.resolve();
    const originalVolume = media[0].volume;
    manager.fadeOutCurrentMusic();
    expect(intervals.size).toBe(1);
    manager.game.player.gridX = 11;
    manager.updateMusic();
    expect(media).toHaveLength(1);
    expect(media[0].src).toBe('audio/music/forest.mp3');
    expect(media[0].play).toHaveBeenCalledTimes(2);
    expect(intervals.size).toBe(0);
    expect(media[0].volume).toBe(originalVolume);
});

test('a blocked area track retries on interaction without requiring player movement', async () => {
    const {manager, dispatch} = setup();
    const sound = manager.musicPlayer.getSound();
    sound.play.mockRejectedValueOnce(new Error('NotAllowedError'));
    manager.addArea(0, 0, 10, 10, 'village');
    manager.updateMusic();
    await Promise.resolve();
    dispatch('click');
    expect(sound.play).toHaveBeenCalledTimes(2);
    expect(manager.currentMusic.name).toBe('village');
});

test('disabling game audio cancels fades and blocked retries, then enabling restarts the area', async () => {
    const {manager, intervals, dispatch} = setup();
    manager.addArea(0, 0, 10, 10, 'village');
    const sound = manager.musicPlayer.getSound();
    sound.play.mockRejectedValueOnce(new Error('NotAllowedError'));
    manager.updateMusic();
    manager.lowerCurrentMusicVolume();
    manager.disable();
    await Promise.resolve();
    dispatch('keydown');
    expect(sound.play).toHaveBeenCalledTimes(1);
    expect(intervals.size).toBe(0);
    manager.enable();
    expect(sound.play).toHaveBeenCalledTimes(2);
});

test('server music selections accept names and stable zero-based indices', () => {
    const {manager} = setup();
    manager.playMusicByName('0');
    expect(manager.musicPlayer.source).toBe('audio/music/village.mp3');
    manager.playMusicByName('forest');
    expect(manager.musicPlayer.source).toBe('audio/music/forest.mp3');
    manager.playMusicByName('missing');
    expect(manager.musicPlayer.source).toBe('audio/music/forest.mp3');
});

test('streams replace area music while effects remain enabled and area music returns when the stream ends', async () => {
    const {manager, media} = setup();
    manager.addArea(0, 0, 10, 10, 'village');
    manager.updateMusic();
    await Promise.resolve();
    manager.playStreamMusic('https://example.com/radio.mp3');
    expect(media[0].paused).toBe(true);
    expect(media[1].play).toHaveBeenCalledTimes(1);
    expect(manager.enabled).toBe(true);
    manager.playSound('kill1');
    expect(manager.soundEffects.kill1.play).toHaveBeenCalledTimes(1);
    manager.updateMusic();
    expect(media[0].play).toHaveBeenCalledTimes(1);
    manager.playStreamMusic(null);
    expect(media[1].paused).toBe(true);
    expect(media[0].play).toHaveBeenCalledTimes(2);
});

test('repeated stream polling does not restart a track and stream changes reuse its element', async () => {
    const {manager, media} = setup();
    manager.playStreamMusic('https://example.com/first.mp3');
    await Promise.resolve();
    manager.playStreamMusic('https://example.com/first.mp3');
    expect(media[0].play).toHaveBeenCalledTimes(1);
    manager.playStreamMusic('https://example.com/second.mp3');
    expect(media).toHaveLength(1);
    expect(media[0].src).toBe('https://example.com/second.mp3');
    expect(media[0].play).toHaveBeenCalledTimes(2);
});

test('stream and game-audio settings remain independent', async () => {
    const {manager, dispatch} = setup();
    manager.disable();
    manager.playStreamMusic('https://example.com/radio.mp3');
    const sound = manager.streamMusic.sound;
    await Promise.resolve();
    manager.disable();
    expect(sound.paused).toBe(false);
    manager.playStreamMusic(null);
    dispatch('click');
    expect(sound.paused).toBe(true);
    expect(sound.play).toHaveBeenCalledTimes(1);
});

test('replacing the audio manager removes gesture listeners and unloads active effects', () => {
    const {manager, effects, dispatch} = setup();
    manager.playStreamMusic('https://example.com/radio.mp3');
    const sound = manager.streamMusic.sound;
    manager.destroy();
    dispatch('click');
    expect(sound.play).toHaveBeenCalledTimes(1);
    expect(sound.removeAttribute).toHaveBeenCalledWith('src');
    for (const effect of effects) expect(effect.unload).toHaveBeenCalledTimes(1);
});

test('leaving a music area during dialogue ducking still fades out and stops the track', async () => {
    const {manager, intervals} = setup();
    manager.addArea(0, 0, 10, 10, 'village');
    manager.updateMusic();
    await Promise.resolve();
    manager.lowerCurrentMusicVolume();
    manager.game.player.gridX = 30;
    manager.updateMusic();
    expect(intervals.size).toBe(1);
    const fade = [...intervals][0];
    for (let index = 0; index < 60; index++) {
        if (intervals.has(fade)) fade.callback();
    }
    expect(manager.musicPlayer.sound.paused).toBe(true);
    expect(manager.musicPlayer.active).toBe(false);
    expect(intervals.size).toBe(0);
});

test('empty stream polls cannot restart a track deliberately faded out for death or a minigame', async () => {
    const {manager, intervals} = setup();
    manager.addArea(0, 0, 10, 10, 'village');
    manager.updateMusic();
    await Promise.resolve();
    manager.fadeOutCurrentMusic();
    manager.playStreamMusic(null);
    const sound = manager.musicPlayer.sound;
    expect(sound.play).toHaveBeenCalledTimes(1);
    const fade = [...intervals][0];
    for (let index = 0; index < 60; index++) {
        if (intervals.has(fade)) fade.callback();
    }
    manager.playStreamMusic(null);
    expect(sound.paused).toBe(true);
    expect(sound.play).toHaveBeenCalledTimes(1);
});

test('area music waits for the spawn tile before loading the first scene', () => {
    const {manager, media} = setup();
    manager.addArea(0, 0, 10, 10, 'forest');
    manager.addArea(10, 0, 10, 10, 'village');
    manager.game.playerPositionReady = false;
    manager.enable();
    expect(media).toHaveLength(0);

    manager.game.player = {gridX: 15, gridY: 5};
    manager.game.playerPositionReady = true;
    manager.updateMusic();
    expect(media[0].src).toBe('audio/music/village.mp3');
    expect(media[0].play).toHaveBeenCalledTimes(1);
});

test('scene music overrides ordinary areas, supports silence/inheritance and preserves scripted priority', () => {
    const {manager} = setup();
    const entity = {gridX: 2, gridY: 2};
    const ordinary = {contains: () => true, musicName: 'ordinary'};
    manager.areas = [ordinary];
    manager.getMusic = jest.fn(name => name ? {name} : null);
    let scene = {authoringMusic: 'forest'};
    manager.game.map = {getCurrentScene: () => scene};
    expect(manager.getSurroundingMusic(entity)).toEqual({name: 'forest'});
    scene.authoringMusic = '';
    expect(manager.getSurroundingMusic(entity)).toBeNull();
    scene.authoringMusic = null;
    expect(manager.getSurroundingMusic(entity)).toEqual({name: 'ordinary'});
    scene.authoringMusic = 'forest';
    manager.game.worldMusicAreas = [ordinary];
    expect(manager.getSurroundingMusic(entity)).toEqual({name: 'ordinary'});
});

test('ambience uses interpolated player tiles, clears map changes, and respects pause and mute', () => {
    const {manager} = setup();
    const update = jest.spyOn(manager.soundscape, 'update'), clear = jest.spyOn(manager.soundscape, 'clear');
    manager.game.started = true; manager.game.player = {x: 168, y: 320};
    manager.game.map = {tilesize: 16, isLoaded: true, ambientSounds: [{id: 'fire'}]};
    manager.updateAmbience();
    expect(update).toHaveBeenLastCalledWith([{id: 'fire'}], {x: 10.5, y: 20}, true, undefined);
    expect(clear).toHaveBeenCalledTimes(1);
    manager.updateAmbience(); expect(clear).toHaveBeenCalledTimes(1);
    manager.game.map = {isLoaded: true}; manager.updateAmbience(); expect(clear).toHaveBeenCalledTimes(2);
    manager.game.isStopped = true; manager.updateAmbience(); expect(update.mock.calls.at(-1)[2]).toBe(false);
    manager.game.isStopped = false; manager.disable(); manager.updateAmbience(); expect(update.mock.calls.at(-1)[2]).toBe(false);
});

test.each(['main', 'burrwood'])('rain in %s follows the listener, fades indoors and ignores stale weather', mapId => {
    const {manager, sandbox, dispatch} = setup();
    const game = manager.game;
    const scene = {id: 4};
    Object.assign(game, {started: true, map: {isLoaded: true, mapId}, rainfall: {mapId, sceneId: 4, intensity: .4}});
    game.player.getScene = () => scene;
    installWebAudio(sandbox);
    dispatch('pointerdown');
    manager.setVolumes({ambient: 0});
    manager.updateAmbience();
    expect(manager.soundscape.voices.size).toBe(0);
    manager.setVolumes({ambient: 1, sound: 0});
    manager.updateAmbience();
    const [rain] = manager.soundscape.voices.values();
    expect(rain.pan.connect).toHaveBeenCalledWith(manager.soundscape.ambientBus);
    const level = () => rain.gain.gain.setTargetAtTime.mock.calls.at(-1)[0];
    const drizzle = level();
    game.player.x = 390;
    game.rainfall.intensity = .8;
    manager.updateAmbience();
    expect(level()).toBeCloseTo(2 * drizzle);
    expect(rain.pan.pan.setTargetAtTime.mock.calls.at(-1)[0]).toBe(0);
    scene.id = 5;
    manager.updateAmbience();
    expect(level()).toBe(0);
    expect(rain.source.stop).toHaveBeenCalled();
    game.map = {isLoaded: true, mapId: mapId === 'main' ? 'burrwood' : 'main'};
    scene.id = 4;
    manager.updateAmbience();
    expect(manager.soundscape.voices.size).toBe(0);
});

test('scene sound sources join the map mix and expire without resetting existing map voices or saved volumes', () => {
    const {manager} = setup();
    const update = jest.spyOn(manager.soundscape, 'update'), clear = jest.spyOn(manager.soundscape, 'clear');
    const mapSound = {id: 'water', preset: 'water', x: 10, y: 20, radius: 10, volume: .3};
    const seasonal = {...mapSound, id: 'scene:halloween:water'};
    manager.game.started = true; manager.game.player = {x: 160, y: 320};
    manager.game.map = {tilesize: 16, isLoaded: true, ambientSounds: [mapSound]};
    manager.game.worldAmbience = {config: {ambientSounds: [seasonal]}};
    manager.setVolumes({ambient: .5}); manager.updateAmbience();
    expect(update).toHaveBeenLastCalledWith([mapSound, seasonal], {x: 10, y: 20}, true, undefined);
    expect(clear).toHaveBeenCalledTimes(1);
    manager.game.worldAmbience.config = {ambientSounds: []}; manager.updateAmbience();
    expect(update).toHaveBeenLastCalledWith([mapSound], {x: 10, y: 20}, true, undefined);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(manager.soundscape.ambientVolume).toBe(.5);
    manager.game.worldAmbience.config = null; manager.game.map = {isLoaded: true}; manager.updateAmbience();
    expect(update).toHaveBeenLastCalledWith([], {x: 10, y: 20}, true, undefined);
    expect(clear).toHaveBeenCalledTimes(2);
});

test('zero-based achievement sound IDs work and mute stops native samples too', () => {
    const {manager} = setup({safari: false});
    manager.playSound('0'); expect(manager.sounds.achievement[0].play).toHaveBeenCalled();
    manager.disable(); expect(manager.sounds.achievement[0].pause).toHaveBeenCalled();
});

test('separate volumes apply to existing and future effects, regular music and streams', () => {
    const {manager} = setup({safari: false}); manager.playMusicByName('village');
    const fullVolume = manager.musicPlayer.sound.volume;
    manager.setVolumes({music: .12, sound: 0, ambient: .6});
    manager.playSound('hit1'); expect(manager.sounds.hit1[0].volume).toBe(0);
    expect(manager.soundscape.effectsVolume).toBe(0); expect(manager.soundscape.ambientVolume).toBeCloseTo(.6);
    manager.playStreamMusic('https://example.com/music.mp3'); expect(manager.streamMusic.sound.volume).toBeCloseTo(.12 * fullVolume, 6);
    manager.setVolumes({music: 0}); expect(manager.streamMusic.sound.volume).toBe(0);
});
test('Safari effects follow the effects volume independently of music', () => {
    const {manager} = setup(); manager.setVolumes({sound: .35, music: .1});
    expect(manager.soundEffects.hit1.volume).toHaveBeenCalledWith(.35 * .09);
});
test('music fades use normalized levels and cannot restore full volume or get stuck at mute', () => {
    const {manager, intervals} = setup(); manager.playMusicByName('village');
    const fullVolume = manager.musicPlayer.sound.volume;
    manager.setVolumes({music: .2}); manager.lowerCurrentMusicVolume();
    for (let i = 0; i < 60; i++) for (const interval of [...intervals]) interval.callback();
    expect(manager.musicPlayer.sound.volume).toBeLessThan(.2 * fullVolume * .3);
    manager.setVolumes({music: .1}); manager.raiseCurrentMusicVolume();
    for (let i = 0; i < 60; i++) for (const interval of [...intervals]) interval.callback();
    expect(manager.musicPlayer.sound.volume).toBeCloseTo(.1 * fullVolume, 6);
    manager.setVolumes({music: 0}); manager.fadeOutCurrentMusic();
    for (let i = 0; i < 60; i++) for (const interval of [...intervals]) interval.callback();
    expect(intervals.size).toBe(0); expect(manager.musicPlayer.active).toBe(false);
    manager.playMusicByName('forest'); expect(manager.musicPlayer.sound.volume).toBe(0);
    manager.setVolumes({music: .15}); expect(manager.musicPlayer.sound.volume).toBeCloseTo(.15 * fullVolume, 6);
});

test('confirmed impact bass follows the effects slider and mute even on a shared context', () => {
    const {manager, sandbox} = setup();
    const param = () => ({value: 0, setValueAtTime: jest.fn(), linearRampToValueAtTime: jest.fn(), exponentialRampToValueAtTime: jest.fn()});
    const context = {state: 'running', currentTime: 1, destination: {},
        createGain: () => ({gain: param(), connect: jest.fn(), disconnect: jest.fn()}),
        createOscillator: () => ({frequency: param(), connect: jest.fn(), disconnect: jest.fn(), start: jest.fn(), stop: jest.fn()})};
    sandbox.window.Howler.ctx = context;
    manager.setVolumes({sound: .2}); manager.playConfirmedImpact(1, true);
    expect(manager.impactGain.gain.value).toBeCloseTo(.2 * .09);
    manager.setVolumes({sound: 0}); expect(manager.impactGain.gain.value).toBe(0);
    manager.setVolumes({sound: .4}); manager.disable(); expect(manager.impactGain.gain.value).toBe(0);
    manager.enable(); expect(manager.impactGain.gain.value).toBeCloseTo(.4 * .09);
});
test('full sliders keep music and streams behind ambience without boosting other effects', () => {
    const {manager} = setup({safari: false});
    expect(manager.volumes).toEqual({music: 1, sound: 1, ambient: 1, piano: 1});
    manager.playMusicByName('village');
    manager.playStreamMusic('https://example.com/music.mp3');
    expect(manager.musicPlayer.sound.volume).toBe(.035);
    expect(manager.streamMusic.sound.volume).toBe(.035);
    expect(manager.sounds.hit1[0].volume).toBe(.09);
    expect(manager.soundscape.effectsVolume).toBe(.09);
    expect(manager.soundscape.ambientVolume).toBe(1);
    manager.setVolumes({sound: .5, ambient: .5});
    manager.loadSound('new-effect');
    expect(manager.sounds['new-effect'][0].volume).toBeCloseTo(.045);
    expect(manager.sounds.hit1[0].volume).toBeCloseTo(.045);
    expect(manager.soundscape.effectsVolume).toBeCloseTo(.045);
    expect(manager.soundscape.ambientVolume).toBe(.5);
    manager.setVolumes({music: 2, sound: -1, ambient: NaN});
    expect(manager.musicPlayer.sound.volume).toBe(.035);
    expect(manager.sounds.hit1[0].volume).toBe(0);
    expect(manager.soundscape.ambientVolume).toBe(.5);
});

test('bowling spectator impacts attenuate in the world, respecting mute, map and radius', () => {
    const {manager} = setup();
    const g = manager.game;
    Object.assign(g, {started:true, map:{mapId:'duckville'}, minigameLoaded:false});
    const context = manager.soundscape.context = {state:'running',createBuffer:(channels,length) => {
        const data = new Float32Array(length);
        return {getChannelData:() => data};
    }};
    const connect = manager.soundscape.connect = jest.fn(() => ({}));
    const event = {source:{x:1,y:1,radius:16,volume:1},count:8};
    manager.playBowlingImpact(event);
    const [buffer,,close] = connect.mock.lastCall;
    expect(buffer.getChannelData(0).some(v => Math.abs(v) > .2)).toBe(true);
    g.player.gridX = 9; g.minigameLoaded = false;
    manager.playBowlingImpact(event);
    expect(connect.mock.lastCall[2]).toBeLessThan(close);
    expect(connect.mock.lastCall[2]).toBeGreaterThan(0);
    g.player.gridX = 17; manager.playBowlingImpact(event);
    g.player.gridX = 1; g.map.mapId = 'm88n2'; manager.playBowlingImpact(event);
    g.map.mapId = 'duckville'; manager.enabled = false; manager.playBowlingImpact(event);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(context.state).toBe('running');
});

test('bowling keeps its roll during arcade ambience suppression and cancels it on leave', () => {
    const {manager} = setup();
    const map = {mapId:'duckville', isLoaded:true};
    Object.assign(manager.game, {started:true, minigameLoaded:true, map});
    manager.ambientMap = map;
    const gain = {setTargetAtTime: jest.fn()};
    const source = {stop:jest.fn(), disconnect:jest.fn()};
    const voice = {source, gain:{gain, disconnect:jest.fn()}};
    const other = {source:{stop:jest.fn(), disconnect:jest.fn()}, gain:{disconnect:jest.fn()}};
    manager.soundscape.context = {state:'running',currentTime:1};
    const connect = manager.soundscape.connect = jest.fn(() => voice);
    const event = {mask:1023,release:{position:-40,angle:20,power:80}};
    manager.soundscape.context.createBuffer = (channels,length) => {
        const data = new Float32Array(length);
        return {getChannelData:() => data};
    };
    manager.soundscape.cues.add(other);
    manager.playBowlingRoll(event);
    manager.updateAmbience();
    expect(connect).toHaveBeenCalledTimes(1);
    expect(manager.soundscape.cues.has(voice)).toBe(true);
    expect(source.stop).not.toHaveBeenCalled();
    expect(other.source.stop).toHaveBeenCalledTimes(1);
    manager.stopBowlingRoll();
    expect(source.stop).toHaveBeenCalledWith(1.055);
    expect(gain.setTargetAtTime).toHaveBeenCalledWith(0, 1, .012);
    manager.setVolumes({sound:0});
    manager.playBowlingRoll(event);
    expect(connect).toHaveBeenCalledTimes(1);
});

test('spectator bowling roll uses the FX bus, attenuates and stops on a scene change', () => {
    const {manager} = setup();
    const scene = {id: 1339}, west = {id: 1184}, outside = {id: 42};
    const map = {mapId:'duckville',isLoaded:true,getCurrentScene:point => point.gridX < 0 ? outside : point.gridX === 0 ? west : scene};
    Object.assign(manager.game, {started:true,map});
    manager.ambientMap = map;
    const voice = {source:{stop:jest.fn(),disconnect:jest.fn()}, gain:{gain:{setTargetAtTime:jest.fn()},disconnect:jest.fn()}};
    manager.soundscape.context = {state:'running',currentTime:1,
        createBuffer:(channels,length) => {
            const data = new Float32Array(length);
            return {getChannelData:() => data};
        }};
    const connect = manager.soundscape.connect = jest.fn(() => voice);
    const event = {mask:1023,release:{position:0,angle:11,power:80},source:{x:1,y:1,radius:36,volume:.85}};
    manager.setVolumes({music:0,sound:.5});
    manager.playBowlingSpectator(event);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(connect.mock.lastCall[1]).toBe(false);
    expect(connect.mock.lastCall[0].getChannelData(0).some(sample => Math.abs(sample) > .05)).toBe(true);
    manager.game.player.gridX = 25;
    manager.updateAmbience();
    expect(voice.gain.gain.setTargetAtTime.mock.lastCall[0]).toBeGreaterThan(0);
    expect(voice.gain.gain.setTargetAtTime.mock.lastCall[0]).toBeLessThan(connect.mock.lastCall[2]);
    manager.game.player.gridX = 0;
    manager.updateAmbience();
    expect(voice.source.stop).not.toHaveBeenCalled();
    manager.game.player.gridX = -1;
    manager.updateAmbience();
    expect(voice.source.stop).toHaveBeenCalledWith(1.055);
    manager.playBowlingImpact({...event,count:9});
    manager.game.player.gridX = 1;
    manager.setVolumes({sound:0});
    manager.playBowlingSpectator(event);
    manager.playBowlingImpact({...event,count:9});
    expect(connect).toHaveBeenCalledTimes(1);
});

test('both chess effects use Sound Effects volume on decoded Safari audio and HTML media', () => {
    const decoded = setup();
    const media = setup({safari: false, mp3: false});
    for (const {manager} of [decoded, media]) {
        manager.setVolumes({sound: .4, music: 0});
        expect(manager.outputVolumes.sound).toBeCloseTo(.036);
        for (const name of ['chess-tap', 'chess-capture']) {
            manager.playSound(name, false);
            if (manager.soundEffects[name]) {
                expect(manager.soundEffects[name].volume).toHaveBeenLastCalledWith(manager.outputVolumes.sound);
                expect(manager.soundEffects[name].play).toHaveBeenCalledTimes(1);
            } else {
                const channel = manager.sounds[name][0];
                expect(channel.src).toBe('audio/sounds/' + name + '.ogg');
                expect(channel.volume).toBe(manager.outputVolumes.sound);
                expect(channel.play).toHaveBeenCalledTimes(1);
            }
        }
        manager.setVolumes({music: 1, sound: 0});
        expect(manager.outputVolumes.sound).toBe(0);
        for (const name of ['chess-tap', 'chess-capture']) {
            if (manager.soundEffects[name]) expect(manager.soundEffects[name].volume).toHaveBeenLastCalledWith(0);
            else expect(manager.sounds[name][0].volume).toBe(0);
        }
    }
});

function sceneMusic() {
    const {manager, media} = setup();
    const sceneOrder = ['burrwoodpostmark', 'burrwoodbramble', 'burrwoodbramble', 'missing', 'burrwoodkiln', '']
        .map(authoringMusic => ({authoringMusic}));
    manager.game.map = {mapId: 'burrwood', sceneOrder, getCurrentScene: player => sceneOrder[player.gridX]};
    manager.game.player.gridX = 0;
    manager.game.nowPlaying = {setTrack: jest.fn()};
    manager.enable({showMusicPlayer: true});
    return {manager, media, game: manager.game, display: manager.game.nowPlaying.setTrack};
}

test('skipping cycles through distinct map tracks and stays put until the area theme changes', () => {
    const {manager, game, media, display} = sceneMusic();
    expect(media[0].src).toBe('audio/music/burrwoodpostmark.mp3');
    manager.nextTrack();
    expect(media[0].src).toBe('audio/music/burrwoodbramble.mp3');
    manager.nextTrack();
    expect(media[0].src).toBe('audio/music/burrwoodkiln.mp3');
    game.player.gridY++;
    manager.updateMusic();
    expect(media[0].load).toHaveBeenCalledTimes(3);
    manager.nextTrack();
    expect(media[0].src).toBe('audio/music/burrwoodpostmark.mp3');
    manager.nextTrack();
    game.player.gridX = 1;
    manager.updateMusic();
    expect(display).toHaveBeenLastCalledWith(expect.objectContaining({queue: expect.objectContaining({theme: 'burrwoodbramble'})}));
    expect(media[0].load).toHaveBeenCalledTimes(5);
    manager.nextTrack();
    game.player.gridX = 2;
    manager.updateMusic();
    expect(media[0].src).toBe('audio/music/burrwoodkiln.mp3');
    manager.followAreaMusic();
    expect(media[0].src).toBe('audio/music/burrwoodbramble.mp3');
    manager.nextTrack();
    game.player.gridX = 0;
    manager.updateMusic();
    expect(media[0].src).toBe('audio/music/burrwoodpostmark.mp3');
    expect(media).toHaveLength(1);
});

test('the player yields to streams, scripted cues, silent areas and disabled game audio', () => {
    const {manager, media, game, display} = sceneMusic();
    manager.nextTrack();
    manager.playStreamMusic('radio.mp3');
    manager.nextTrack();
    expect(display).toHaveBeenLastCalledWith(null);
    expect(media[0].paused).toBe(true);
    manager.playStreamMusic(null);
    expect(media[0].src).toBe('audio/music/burrwoodpostmark.mp3');
    game.scriptedSequence = {music: 'forest'};
    manager.updateMusic();
    manager.nextTrack();
    expect(display).toHaveBeenLastCalledWith(null);
    expect(media[0].src).toBe('audio/music/forest.mp3');
    game.scriptedSequence = null;
    manager.updateMusic();
    manager.nextTrack();
    manager.enable({showMusicPlayer: false});
    expect(media[0].src).toBe('audio/music/burrwoodpostmark.mp3');
    expect(display).toHaveBeenLastCalledWith(null);
    manager.enable({showMusicPlayer: true});
    game.player.gridX = 5;
    manager.updateMusic();
    manager.nextTrack();
    expect(display).toHaveBeenLastCalledWith(null);
    expect(manager.currentMusic).toBeNull();
    game.player.gridX = 1;
    manager.updateMusic();
    manager.disable();
    manager.nextTrack();
    expect(media[0].paused).toBe(true);
    expect(display).toHaveBeenLastCalledWith(null);
});

test('ordinary music areas support skipping without carrying a choice across maps or into a scripted area', () => {
    const {manager, media} = setup({mp3: false});
    const game = manager.game;
    game.map = {mapId: 'one', musicAreas: [{id: 'forest'}, {id: 'village'}]};
    manager.addArea(0, 0, 5, 5, 'village');
    manager.enable({showMusicPlayer: true});
    manager.nextTrack();
    expect(media[0].src).toBe('audio/music/forest.ogg');
    game.map = {mapId: 'two', musicAreas: [{id: 'village'}]};
    manager.updateMusic();
    manager.nextTrack();
    expect(media[0].src).toBe('audio/music/village.ogg');
    manager.areas.unshift({contains: () => true, musicName: 'guitar'});
    game.worldMusicAreas = [manager.areas[0]];
    manager.updateMusic();
    manager.nextTrack();
    expect(manager.currentMusic.name).toBe('guitar');
    expect(manager.currentMusic.queue).toBeUndefined();
});
