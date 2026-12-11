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
