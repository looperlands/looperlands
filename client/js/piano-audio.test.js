const vm = require('vm');
const fs = require('fs');
const Difficulty = require('../../shared/js/piano-difficulty');
const {songs} = require('../../shared/js/piano');

function listen(own) {
    let Audio, now = 100000;
    const context = {state:'running', currentTime:10};
    const sandbox = {define: (_,factory) => {Audio=factory({songs}, Difficulty);}, setInterval:jest.fn(), clearInterval:jest.fn()};
    vm.runInNewContext(fs.readFileSync(require.resolve('./piano-audio'),'utf8'),sandbox);
    const audio = new Audio(() => context, () => .5, () => now);
    audio.context = context; audio.prepare = () => context;
    audio.bus = {gain: {setTargetAtTime: jest.fn()}};
    const voices = [];
    audio.voice = (kind,pitch,at,duration) => {
        if (context.state !== 'running') return;
        const voice={kind,pitch,at,duration,when:audio.when(at),age:Math.max(0,audio.elapsed-at)};
        voices.push(voice); return voice;
    };
    audio.damp = jest.fn();
    const advance = ms => { now += ms; context.currentTime += ms/1000; audio.tick(); };
    const sync = (mode, song, elapsed, notes=[], difficulty) => audio.sync({mode,song,elapsed,notes,own,difficulty});
    return {audio, context, voices, advance, sync};
}

test('count-in belongs to the performer; a listener schedules only accompaniment until a real key is pressed', () => {
    const local=listen(true), room=listen(false), song=songs[0];
    for (const p of [local,room]) p.sync('song',0,-song.countIn);
    expect(local.voices.map(v=>v.kind)).toEqual(['click']); expect(room.voices).toEqual([]);
    room.advance(song.countIn);
    expect(room.voices.map(v=>v.kind)).toEqual(['bass']);
    room.audio.on(66,0);
    expect(room.voices[1]).toMatchObject({kind:'lead',pitch:66,when:room.voices[0].when});
    room.audio.off(66,180);
    expect(room.audio.damp.mock.calls[0][1] - room.voices[1].when).toBeCloseTo(.18);
});

test('a late listener starts at the current phrase with the already-held key partway through its decay', () => {
    const room=listen(false);
    room.sync('song',1,6200,[{pitch:67,at:4000}]);
    expect(room.voices[0]).toMatchObject({kind:'lead',pitch:67,age:2115});
    expect(room.voices.filter(v=>v.kind!=='lead').every(v=>v.at+v.duration>6000)).toBe(true);
    room.audio.quiet(); expect(room.audio.leads.size).toBe(0);
});

test('unlocking audio never replays keys that ended while the browser was suspended', () => {
    const room=listen(false); room.context.state='suspended';
    room.sync('free',-1,0); room.audio.on(60,0); room.audio.on(64,0); room.audio.off(60,100);
    expect(room.voices).toHaveLength(0);
    room.context.state='running'; room.advance(585);
    expect(room.voices).toEqual([expect.objectContaining({kind:'lead',pitch:64,age:500})]);
});

test('a removed Beginner note is played automatically for the pianist and a listener at its original time', () => {
    const song = songs[6], omitted = Difficulty.chartFor(song, 'beginner').automatic[0];
    for (const own of [true,false]) {
        const piano = listen(own);
        piano.sync('song', 6, omitted.at-15, [], 'beginner');
        expect(piano.voices).toEqual(expect.arrayContaining([expect.objectContaining({at: omitted.at, pitch: omitted.pitch, duration: omitted.duration, kind: 'lead'})]));
    }
    const expert = listen(true);
    expert.sync('song', 6, omitted.at-15, [], 'expert');
    expect(expert.voices.every(voice => voice.kind !== 'lead')).toBe(true);
});

test('practice keeps the private count-in and the shared backing on the slower clock for late arrivals', () => {
    const song = songs[6], omitted = Difficulty.chartFor(song, 'beginner').automatic[0];
    const start = -song.countIn / .75;
    const local = listen(true), listener = listen(false);
    const rehearsal = {mode: 'song', song: 6, difficulty: 'beginner', practice: true, notes: []};
    local.audio.sync({...rehearsal, own: true, elapsed: start});
    expect(local.voices.map(v => v.kind)).toEqual(['click']);
    local.advance(song.beat);
    expect(local.voices).toHaveLength(1);
    local.advance(song.beat / .75 - song.beat);
    expect(local.voices.map(v => v.kind)).toEqual(['click','click']);
    const at = omitted.at / .75;
    local.advance(at - local.audio.elapsed);
    listener.audio.sync({...rehearsal, own: false, elapsed: at});
    for (const piano of [local, listener]) {
        expect(piano.voices).toContainEqual(expect.objectContaining({
            kind: 'lead', pitch: omitted.pitch, at, duration: omitted.duration / .75
        }));
    }
    expect(listener.voices.some(v => v.kind === 'click')).toBe(false);
    expect(listener.audio.song.duration).toBeCloseTo(song.duration / .75);
});

function arcadePiano() {
    const Piano = require('../../shared/js/piano');
    let Audio, NexusPiano;
    const context = {state: 'running', currentTime: 10};
    const performance = {now: () => 100000};
    const timers = {setInterval: jest.fn(), clearInterval: jest.fn()};
    vm.runInNewContext(fs.readFileSync(require.resolve('./piano-audio'), 'utf8'), {
        define: (_, factory) => { Audio = factory(Piano, Difficulty); }, performance, ...timers
    });
    vm.runInNewContext(fs.readFileSync(require.resolve('./nexuspiano'), 'utf8'), {
        define: (_, factory) => { NexusPiano = factory(Piano, Audio); }
    });

    const audioManager = {
        enabled: true, musicDucking: 1, volumes: {sound: 1, piano: .75, music: 1},
        soundscape: {context},
        setMusicDucking(value) { this.musicDucking = value; }
    };
    const player = {gridX: 5, gridY: 6};
    const game = {player, audioManager, map: {getCurrentScene: () => ({contains: p => p.gridY === 6})}};
    const piano = new NexusPiano(game, {x: 5, y: 6, width: 1});
    piano.view = {sync: jest.fn()};
    const {audio} = piano;
    audio.context = context;
    audio.bus = {gain: {setTargetAtTime: jest.fn()}};
    audio.prepare = () => context;
    audio.voice = jest.fn();
    const gain = () => audio.bus.gain.setTargetAtTime.mock.lastCall[0];
    const sync = own => piano.receive({type: 'sync', own, mode: 'song', song: 0, elapsed: 150, notes: []});
    return {piano, audioManager, player, gain, sync};
}

test('streamed piano notes and accompaniment follow Sound Effects without depending on Music', () => {
    const {piano, audioManager, gain, sync} = arcadePiano();
    sync(false);
    piano.receive({type: 'on', pitch: 60, at: 100});
    expect(piano.audio.voice).toHaveBeenCalledWith('lead', 60, 100);
    expect(piano.audio.voice).toHaveBeenCalledWith('bass', expect.any(Number), 0, expect.any(Number));
    const full = .68 * .75;
    expect(gain()).toBeCloseTo(full);

    audioManager.volumes.music = 0;
    piano.audio.tick();
    expect(gain()).toBeCloseTo(full);

    audioManager.volumes.sound = .25;
    piano.audio.tick();
    expect(gain()).toBeCloseTo(full * .25);
    expect(audioManager.musicDucking).toBe(.16);

    audioManager.volumes.sound = 0;
    piano.audio.tick();
    expect(gain()).toBe(0);
    expect(audioManager.musicDucking).toBe(1);
});

test('Room piano, master mute and leaving the arcade still silence streamed notes', () => {
    const {piano, audioManager, player, gain, sync} = arcadePiano();
    sync(false);
    audioManager.volumes.piano = 0;
    piano.audio.tick();
    expect(gain()).toBe(0);
    audioManager.volumes.piano = 1;
    audioManager.enabled = false;
    piano.audio.tick();
    expect(gain()).toBe(0);
    audioManager.enabled = true;
    player.gridY = 7;
    piano.audio.tick();
    expect(gain()).toBe(0);
});

test('the performer keeps their existing Room piano level independent of Music and Sound Effects', () => {
    const {audioManager, gain, sync} = arcadePiano();
    audioManager.volumes.sound = 0;
    audioManager.volumes.music = 0;
    sync(true);
    expect(gain()).toBeCloseTo(.68 * .75);
});

test.each([true, false])('overlapping Piano Man keys keep middle C sounding until the last release (ranked=%s)', ranked => {
    const {piano} = arcadePiano();
    let View;
    vm.runInNewContext(fs.readFileSync(require.resolve('./piano-view'), 'utf8'), {
        define: (_, factory) => { View = factory({songs}, null, Difficulty); }
    });
    piano.command = jest.fn();
    piano.receive({type: 'sync', own: true, mode: 'song', song: 27, elapsed: 0, notes: [], ranked});
    piano.command.mockClear();
    const view = Object.create(View.prototype);
    const key = {classList: {remove: jest.fn()}};
    Object.assign(view, {piano, inputs: new Map(), columns: [key, key, key, key]});

    for (const lane of [1, 2]) {
        view.inputs.set(lane, {key, lane, pitch: 60});
        piano.played('down', 60, lane);
    }
    const second = piano.audio.leads.get(60);
    view.lift(1);
    expect(piano.audio.leads.get(60)).toBe(second);
    expect(piano.keys.notes.has(60)).toBe(true);
    view.lift(2);
    expect(piano.audio.leads.has(60)).toBe(false);
    expect(piano.command.mock.calls).toEqual(ranked
        ? [['lane-down', 1], ['lane-down', 2], ['lane-up', 1], ['lane-up', 2]]
        : [['down', 60], ['down', 60], ['up', 60]]);
});
