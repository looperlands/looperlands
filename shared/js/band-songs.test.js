const songs = require('./band-songs');
const Stage = require('./taiko-stage');

test('existing song IDs select the same stage arrangements on either side of the socket', () => {
    expect(songs.slice(0, 10).map(song => song.title)).toEqual([
        'Taiko Lantern Run', 'Duckville Shuffle', 'Looporia Homecoming',
        'Skyline Drive', 'Ember Tide', 'Clockwork Hearts',
        'House of the Rising Sun', 'Ode to Joy', 'When the Saints Go Marching In', 'Jingle Bells'
    ]);
    expect(new Set(songs.map(song => song.category))).toEqual(new Set(['LooperLands', 'Originals', 'Popular']));
});

test.each(songs)('$title has four independently playable parts on one clock', song => {
    expect(song.countIn).toBeCloseTo(4 * 60000 / song.bpm);
    expect(song.duration).toBeGreaterThan(30000);
    expect(song.parts).toHaveLength(4);
    for (const [instrument, part] of song.parts.entries()) {
        expect(new Set(part.map(note => note.lane))).toEqual(new Set([0,1,2,3]));
        // Every displayed cue must resolve to the same note in manual and automatic play.
        expect(part.map(note => Stage.hit(song, instrument, note.lane, note.at))).toEqual(part);
        // A single player can tap each chart without simultaneous input or overlapping holds.
        expect(part.find(({at, length}, i) => {
            const next = part[i + 1]?.at ?? song.duration;
            return !(at >= 0 && length > 0 && at + length <= next && next - at >= 220);
        })).toBeUndefined();
        if (instrument === 2) {
            expect(part.every(hit => hit.pitches.length === 1 && hit.pitches[0] === hit.lane)).toBe(true);
        } else {
            expect(part.every(hit => hit.pitches.length && hit.pitches.every(pitch =>
                Number.isInteger(pitch) && pitch >= 0 && pitch <= 127))).toBe(true);
        }
    }
});

test('the Looporia theme and popular tunes keep their recognizable opening phrases', () => {
    const opening = (index, count) => songs[index].parts[0].slice(0, count).map(note => note.pitches[0]);
    expect(opening(2, 6)).toEqual([62,64,66,64,62,69]);
    expect(opening(7, 8)).toEqual([64,64,65,67,67,65,64,62]);
    expect(opening(9, 10)).toEqual([64,64,64,64,64,64,64,67,60,62]);
});
