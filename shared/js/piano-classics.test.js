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
