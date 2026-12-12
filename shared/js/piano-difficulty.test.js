const {songs} = require('./piano');
const Performance = require('./piano-performance');
const {modes, allowsVariants, chartFor, perfectScore, scoreScale, maxBoardScore, backingFor, bindingsFor} = require('./piano-difficulty');

const songsWithVariants = songs.filter(allowsVariants);
const melody = song => song.notes.map(({at,pitch,hold}) => [at,pitch,hold]);

function perform(song, delay = 0) {
    const judge = new Performance(song, undefined, true);
    const held = new Map();
    const events = song.notes.flatMap(note => [{note, at: note.at + delay, down: true},
        {note, at: note.at + (note.hold || .001) + delay, down: false}]);
    events.sort((a,b) => a.at-b.at || Number(a.down)-Number(b.down));
    for (const {note, at, down} of events) {
        if (down) held.set(note, judge.strike(note.lane, at)?.heldNote);
        else judge.lift(held.get(note), at);
    }
    judge.advance(song.duration + song.good);
    return judge;
}

test.each(songsWithVariants)('$title offers simpler two-key and genuine six-key charts without changing the melody', song => {
    const snapshot = JSON.stringify(song);
    const easy = chartFor(song, 'beginner'), expert = chartFor(song, 'expert');
    expect(chartFor(song, 'normal')).toBe(song);
    expect(new Set(easy.notes.map(note => note.lane))).toEqual(new Set([0,1]));
    expect(new Set(expert.notes.map(note => note.lane))).toEqual(new Set([0,1,2,3,4,5]));
    expect(easy.notes.length).toBeLessThan(song.notes.length);
    expect(easy.notes.every((n, i) => !i || n.at - easy.notes[i-1].at > song.beat)).toBe(true);
    expect(melody(expert)).toEqual(melody(song));
    expect([...easy.notes, ...easy.automatic].map(({at,pitch}) => [at,pitch]).sort())
        .toEqual(song.notes.map(({at,pitch}) => [at,pitch]).sort());
    expect(backingFor(song, 'beginner').filter(note => song.backing.includes(note))).toEqual(song.backing);
    expect(backingFor(song, 'expert')).toBe(song.backing);
    expect([easy,expert].every(chart => chart.duration === song.duration && chart.beat === song.beat && chart.countIn === song.countIn)).toBe(true);
    expect(JSON.stringify(song)).toBe(snapshot);
});

test.each(songsWithVariants)('$title scores all three modes on the original Normal score scale', song => {
    const originalMax = perfectScore(song);
    for (const [mode, {weight}] of Object.entries(modes)) {
        const chart = chartFor(song, mode), tight = perform(chart), loose = perform(chart, 30);
        const scale = scoreScale(song, mode);
        expect(tight.score).toBe(perfectScore(chart));
        expect(tight.accuracy).toBe(100);
        expect(loose.best).toBe(tight.best);
        expect(Math.round(loose.score * scale)).toBeLessThan(Math.round(tight.score * scale));
        expect(Math.round(tight.score * scale)).toBe(Math.round(originalMax * weight));
        expect(Math.round(tight.score * scale)).toBeLessThanOrEqual(maxBoardScore(song));
    }
    expect(scoreScale(song, 'normal')).toBe(1);
    expect(perform(song).score).toBe(originalMax);
});

test('other arrangements retain their exact charts, accompaniment and existing scale', () => {
    expect(songs.filter(song => song.collection === 'originals')).toHaveLength(8);
    expect(songs.filter(song => song.collection === 'worlds')).toHaveLength(2);
    for (const song of songs.filter(s => !allowsVariants(s))) {
        expect(chartFor(song, 'beginner')).toBe(song);
        expect(chartFor(song, 'expert')).toBe(song);
        expect(backingFor(song, 'expert')).toBe(song.backing);
        expect(scoreScale(song, 'expert')).toBe(1);
    }
});

test('rehearsal keeps each chart’s fingering and slows every layer to three-quarter tempo', () => {
    const sameTime = (slow, original) => Math.abs(slow * .75 - original) < .000001;
    for (const song of songs) {
        const snapshot = JSON.stringify(song);
        for (const mode of allowsVariants(song) ? Object.keys(modes) : ['normal']) {
            const full = chartFor(song, mode), slow = chartFor(song, mode, true);
            expect(slow.bpm).toBeCloseTo(full.bpm * .75);
            for (const key of ['beat', 'duration', 'countIn']) expect(slow[key] * .75).toBeCloseTo(full[key]);
            expect(slow.notes).toHaveLength(full.notes.length);
            expect(slow.notes.every((n,i) => {
                const original = full.notes[i];
                return n.lane === original.lane && n.pitch === original.pitch &&
                    sameTime(n.at, original.at) && sameTime(n.hold, original.hold);
            })).toBe(true);
            // Sub-nanosecond differences between a chord and a lead may disappear
            // after scaling. Compare each voice in its own musical order.
            const byVoice = events => [...events].sort((a,b) => a.voice.localeCompare(b.voice));
            const backing = byVoice(backingFor(song, mode)), slowed = byVoice(backingFor(song, mode, true));
            expect(slowed).toHaveLength(backing.length);
            expect(slowed.every((n,i) => n.voice === backing[i].voice && n.pitch === backing[i].pitch &&
                sameTime(n.at, backing[i].at) && sameTime(n.duration, backing[i].duration))).toBe(true);
            expect(chartFor(song, mode)).toBe(full);
        }
        expect(JSON.stringify(song)).toBe(snapshot);
    }
});

test('each key and tap lane has a unique binding even when a player remapped Normal keys', () => {
    const normal = ['KeyG','KeyH','KeyD','KeyI'];
    expect(bindingsFor(normal, 'normal')).toBe(normal);
    expect(bindingsFor(normal, 'beginner')).toEqual(normal.slice(0, 2));
    const expert = bindingsFor(normal, 'expert');
    expect(expert.filter(key => normal.includes(key))).toEqual(normal);
    expect(new Set(expert).size).toBe(6);
    expect(expert).toHaveLength(6);
});
