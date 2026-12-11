const {createHash} = require('crypto');
const {songs, scoreBoard} = require('./piano');
const Difficulty = require('./piano-difficulty');

test('Avondlicht preserves the approved transcribed MIDI events and append-only song IDs', () => {
    const index = songs.findIndex(song => song.title === 'Avondlicht');
    const song = songs[index];
    expect(index).toBe(22);
    expect(scoreBoard(index)).toBe('piano.song-22-v1');
    expect(song).toMatchObject({bpm: 90, meter: 4, duration: 64000, collection: 'originals'});
    const ms = time => Math.round(time * 1000);
    const lead = song.notes.map(({at,lane,pitch,hold}) => [ms(at),lane,pitch,ms(hold)]);
    const backing = song.backing.map(({at,pitch,voice,duration}) => [ms(at),pitch,voice,ms(duration)]);
    const fingerprint = createHash('sha256').update(JSON.stringify([lead,backing])).digest('hex');
    // Fingerprint of the approved standalone revision's separately transcribed score (not its recording).
    expect(fingerprint).toBe('851928b384ffa80eb31d48e6ab9d73e77ce9a237ac1b3d5f5ae36416f98e64ea');
    const last = song.notes.at(-1);
    expect(song.notes.filter(note => note.at === last.at).map(note => note.pitch)).toEqual([62,74]);
    expect(last.at + last.hold).toBeCloseTo(63600, 5);
    expect(song.backing.at(-1).at).toBeCloseTo(62666.66667, 5);
    expect(song.backing.some(note => note.at > song.backing.at(-1).at)).toBe(false);
    expect(song.backing.find(note => note.voice === 'bass').at).toBeCloseTo(2666.66667, 5);
    expect(Difficulty.chartFor(song, 'normal')).toBe(song);
});
