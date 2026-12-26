const fs = require('fs');
const vm = require('vm');

function setup({safari = true, webAudio = true, howler = true, local = true, mp3 = true, mobile = true} = {}) {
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
    const sandbox = {
        window: {
            location: {href: local ? 'http://127.0.0.1:8013/' : 'https://game.looperlands.io/'},
            ...(howler ? {Howl, Howler: {usingWebAudio: webAudio}} : {}),
        },
        Detect: {canPlayMP3: () => mp3, isSafari: () => safari, isWindows: () => false},
        document: {
            createElement: jest.fn(element), hidden: false,
            addEventListener: (event, callback) => {
                if (!documentListeners.has(event)) documentListeners.set(event, new Set());
                documentListeners.get(event).add(callback);
            },
            removeEventListener: (event, callback) => documentListeners.get(event)?.delete(callback),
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
    sandbox.define = (dependencies, factory) => {sandbox.AudioManager = factory(sandbox.Area, sandbox.MusicPlayer, sandbox.AmbientConfig, sandbox.Soundscape, sandbox.FishingSounds, sandbox.BowlingClatter, require('../../shared/js/cabinet-cues'), sandbox.thunderSound);};
    vm.runInContext(fs.readFileSync(require.resolve('./audio'), 'utf8'), sandbox);
    const manager = new sandbox.AudioManager({renderer: {mobile}, playerPositionReady: true, player: {gridX: 1, gridY: 1}});
    const dispatch = event => documentListeners.get(event)?.forEach(callback => callback());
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

test('thunder varies by strike, runs once on the ambience bus and stops with the game', () => {
    const {manager, sandbox, dispatch} = setup();
    Object.assign(manager.game, {started: true, map: {isLoaded: true}});
    const node = () => ({gain: {}, pan: {}, connect: jest.fn(), disconnect: jest.fn()});
    const context = {
        state: 'running', createGain: node, createStereoPanner: node,
        createBufferSource: jest.fn(() => ({...node(), start: jest.fn(), stop: jest.fn()})),
        createBuffer: jest.fn((channels, length) => {
            const samples = new Float32Array(length);
            return {getChannelData: () => samples};
        })
    };
    sandbox.window.AudioContext = jest.fn(() => context);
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
    const sound = safari ? manager.soundEffects.hit1 : manager.getSound('hit1');
    if (safari) sound.play.mockReturnValueOnce(21).mockReturnValueOnce(22);
    manager.playSound('hit1');
    if (safari) expect(sound.rate).toHaveBeenLastCalledWith(0.92, 21);
    else {
        expect(sound.playbackRate).toBe(0.92);
        expect(sound.preservesPitch).toBe(false);
    }
    manager.playSound(6); // hit1, as sent by the server
    if (safari) expect(sound.rate).toHaveBeenLastCalledWith(1.08, 22);
    else expect(sound.playbackRate).toBe(1.08);
    manager.playSound('achievement');
    expect(sandbox.Math.random).toHaveBeenCalledTimes(2);
    if (safari) expect(manager.soundEffects.achievement.rate).not.toHaveBeenCalled();
    else expect(manager.getSound('achievement').playbackRate).toBe(1);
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
    manager.fadeOutCurrentMusic();
    expect(intervals.size).toBe(1);
    manager.game.player.gridX = 11;
    manager.updateMusic();
    expect(media).toHaveLength(1);
    expect(media[0].src).toBe('audio/music/forest.mp3');
    expect(media[0].play).toHaveBeenCalledTimes(2);
    expect(intervals.size).toBe(0);
    expect(media[0].volume).toBe(.13);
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

test('crossing the East Works bridge switches scores and returning restores the lab theme', () => {
    const {manager, media} = setup();
    const {game} = manager;
    const {width, height} = require('../../server/maps/world_server_relaylabs.json');
    const labs = require('../../server/world-definitions/relay-labs').createScene({map: {width, height}});
    const {musicAreas} = labs.packet({x: 78, y: 48});
    game.map = {mapId: 'relaylabs', getCurrentScene: () => ({authoringMusic: 'relaylabs'})};
    for (const area of musicAreas) manager.addArea(area.x, area.y, area.width, area.height, area.track);
    game.worldMusicAreas = manager.areas;
    function move(gridX, gridY) {
        game.player = {gridX, gridY};
        manager.updateMusic();
        return media[0].src;
    }
    expect(move(78, 48)).toBe('audio/music/relaylabs.mp3');
    expect(move(79, 48)).toBe('audio/music/relayeast.mp3');
    expect(move(146, 112)).toBe('audio/music/relayeast.mp3');
    expect(move(78, 48)).toBe('audio/music/relaylabs.mp3');
    expect(media[0].load).toHaveBeenCalledTimes(3);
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
    expect(manager.soundscape.ambientVolume).toBe(.44);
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
    expect(manager.musicPlayer.sound.volume).toBe(.13);
    manager.setVolumes({music: .12, sound: 0, ambient: .6});
    manager.playSound('hit1'); expect(manager.sounds.hit1[0].volume).toBe(0);
    expect(manager.soundscape.effectsVolume).toBe(0); expect(manager.soundscape.ambientVolume).toBeCloseTo(.6 * .88);
    manager.playStreamMusic('https://example.com/music.mp3'); expect(manager.streamMusic.sound.volume).toBeCloseTo(.12 * .13);
    manager.setVolumes({music: 0}); expect(manager.streamMusic.sound.volume).toBe(0);
});
test('Safari effects follow the effects volume independently of music', () => {
    const {manager} = setup(); manager.setVolumes({sound: .35, music: .1});
    expect(manager.soundEffects.hit1.volume).toHaveBeenCalledWith(.35 * .09);
});
test('music fades use normalized levels and cannot restore full volume or get stuck at mute', () => {
    const {manager, intervals} = setup(); manager.playMusicByName('village');
    manager.setVolumes({music: .2}); manager.lowerCurrentMusicVolume();
    for (let i = 0; i < 60; i++) for (const interval of [...intervals]) interval.callback();
    expect(manager.musicPlayer.sound.volume).toBeLessThan(.2 * .13 * .3);
    manager.setVolumes({music: .1}); manager.raiseCurrentMusicVolume();
    for (let i = 0; i < 60; i++) for (const interval of [...intervals]) interval.callback();
    expect(manager.musicPlayer.sound.volume).toBeCloseTo(.1 * .13);
    manager.setVolumes({music: 0}); manager.fadeOutCurrentMusic();
    for (let i = 0; i < 60; i++) for (const interval of [...intervals]) interval.callback();
    expect(intervals.size).toBe(0); expect(manager.musicPlayer.active).toBe(false);
    manager.playMusicByName('forest'); expect(manager.musicPlayer.sound.volume).toBe(0);
    manager.setVolumes({music: .15}); expect(manager.musicPlayer.sound.volume).toBeCloseTo(.15 * .13);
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
test('full sliders reproduce the reference mix across native and Web Audio channels', () => {
    const {manager} = setup({safari: false});
    expect(manager.volumes).toEqual({music: 1, sound: 1, ambient: 1, piano: 1});
    manager.playMusicByName('village');
    manager.playStreamMusic('https://example.com/music.mp3');
    expect(manager.musicPlayer.sound.volume).toBe(.13);
    expect(manager.streamMusic.sound.volume).toBe(.13);
    expect(manager.sounds.hit1[0].volume).toBe(.09);
    expect(manager.soundscape.effectsVolume).toBe(.09);
    expect(manager.soundscape.ambientVolume).toBe(.88);
    manager.setVolumes({sound: .5, ambient: .5});
    manager.loadSound('new-effect');
    expect(manager.sounds['new-effect'][0].volume).toBeCloseTo(.045);
    expect(manager.sounds.hit1[0].volume).toBeCloseTo(.045);
    expect(manager.soundscape.effectsVolume).toBeCloseTo(.045);
    expect(manager.soundscape.ambientVolume).toBe(.44);
    manager.setVolumes({music: 2, sound: -1, ambient: NaN});
    expect(manager.musicPlayer.sound.volume).toBe(.13);
    expect(manager.sounds.hit1[0].volume).toBe(0);
    expect(manager.soundscape.ambientVolume).toBe(.44);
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
