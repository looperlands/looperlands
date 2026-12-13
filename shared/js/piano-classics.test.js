const {songs, scoreBoard, minPitch, maxPitch} = require('./piano');
const Difficulty = require('./piano-difficulty');

test.each([
    [25, 'Prelude in C Major', [60,64,67,72,76,67,72,76], 140, 72],
    [26, 'Maple Leaf Rag', [39,51,44,56,68], 128, 80]
])('%s %s preserves the source opening and ends on the tonic', (index,title,opening,beats,tonic) => {
    const song = songs[index];
    expect(songs[24].title).toBe('Cyber City');
    expect(song).toMatchObject({title, collection:'classics', difficultyVariants:true});
    expect(scoreBoard(index)).toBe('piano.song-' + index + '-v1');
    const score = [...song.notes, ...song.backing].sort((a,b)=>a.at-b.at || a.pitch-b.pitch);
    expect(score.slice(0,opening.length).map(n=>n.pitch)).toEqual(opening);
    expect(song.duration).toBeCloseTo(song.beat*beats);
    expect(song.notes.at(-1).pitch).toBe(tonic);
    for (const note of score) {
        expect(note.pitch).toBeGreaterThanOrEqual(minPitch);
        expect(note.pitch).toBeLessThanOrEqual(maxPitch);
        expect(note.at + (note.duration || note.hold)).toBeLessThanOrEqual(song.duration + .001);
    }
    expect(Difficulty.allowsVariants(song)).toBe(true);
});

test('Piano Man appends a full waltz without replacing a catalog slot', () => {
    const song = songs[27];
    expect(songs[26].title).toBe('Maple Leaf Rag');
    expect(song).toMatchObject({title:'Piano Man', composer:'Billy Joel', meter:3, difficultyVariants:true});
    expect(scoreBoard(27)).toBe('piano.song-27-v1');
    expect(song.duration).toBeGreaterThan(330000);
    expect(song.duration).toBeLessThan(336000);
    expect(song.notes[0].pitch).toBe(67);
    const firstVocal = song.notes
        .map(n => [Math.round(n.at / song.beat * 2) / 2, n.pitch])
        .filter(([beat]) => beat >= 41 && beat < 50);
    expect(firstVocal).toEqual([[41,67],[42,67],[44,67],[45,67],[46,65],[47.5,64],[48,65],[48.5,64],[49,60]]);
    expect(song.notes.at(-1).pitch % 12).toBe(0);
    expect(song.backing.some(n=>n.voice==='bass' && n.pitch===48 && n.at===0)).toBe(true);
    for (const n of [...song.notes, ...song.backing]) {
        expect(n.pitch).toBeGreaterThanOrEqual(minPitch);
        expect(n.pitch).toBeLessThanOrEqual(maxPitch);
        expect(n.at + (n.duration || n.hold)).toBeLessThanOrEqual(song.duration + .001);
    }
});

test.each(['beginner', 'normal', 'expert'])('Piano Man keeps the piano and vocal lines without harmonica fills on %s', difficulty => {
    const chart = Difficulty.chartFor(songs[27], difficulty);
    const melody = [...chart.notes, ...(chart.automatic ?? [])].sort((a,b) => a.at - b.at);
    const beats = new Set(melody.map(note => Math.round(note.at / chart.beat * 2) / 2));
    for (const chorus of [180, 372, 564, 756]) {
        expect(beats.has(chorus)).toBe(true);
        for (const offset of [-9, -6, -3, 9, 51]) expect(beats.has(chorus + offset)).toBe(false);
        expect(chart.backing.some(note => Math.abs(note.at / chart.beat - (chorus - 9)) < .001)).toBe(true);
    }
    expect([...beats].filter(beat => beat >= 807)).toEqual([813]);
    const final = melody.at(-1);
    expect(final.pitch).toBe(60);
    expect((final.hold ?? final.duration) / chart.beat).toBeCloseTo(3);
    const ends = new Map();
    for (const note of melody) {
        expect(ends.get(note.pitch) ?? 0).toBeLessThanOrEqual(note.at + .001);
        ends.set(note.pitch, note.at + (note.hold ?? note.duration));
    }
});
