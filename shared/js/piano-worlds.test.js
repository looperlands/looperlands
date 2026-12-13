const {songs, scoreBoard, minPitch, maxPitch} = require('./piano');
const Difficulty = require('./piano-difficulty');
const {boards, acceptsScore} = require('../../server/js/minigameboards');

test.each([
    [23, 'Looporia Village', 100, 3, 59.4, [62, 64, 66, 64, 62, 69]],
    [24, 'Cyber City', 109, 4, 52.844, [53, 57, 60, 64, 71, 72]]
])('%s is appended as a world theme with the source opening and one ranked board', (index, title, bpm, meter, seconds, opening) => {
    const song = songs[index];
    expect(songs[22].title).toBe('Avondlicht');
    expect(song).toMatchObject({title, bpm, meter, collection: 'worlds'});
    expect(song.notes.slice(0, 6).map(note => note.pitch)).toEqual(opening);
    expect(song.duration / 1000).toBeCloseTo(seconds, 3);
    const board = boards.get(scoreBoard(index));
    expect(board).toMatchObject({direction: 'desc', source: 'server', name: 'Nexus Grand · ' + title});

    for (const [mode, config] of Object.entries(Difficulty.modes)) {
        const chart = Difficulty.chartFor(song, mode);
        const used = new Set(chart.notes.map(note => note.lane));
        expect(used.size).toBe(config.lanes);
        const freeAt = Array(config.lanes).fill(-Infinity);
        for (const note of chart.notes) {
            expect(note.pitch).toBeGreaterThanOrEqual(minPitch);
            expect(note.pitch).toBeLessThanOrEqual(maxPitch);
            expect(note.at).toBeGreaterThanOrEqual(freeAt[note.lane]);
            freeAt[note.lane] = note.at + note.hold;
            expect(freeAt[note.lane]).toBeLessThanOrEqual(song.duration);
        }
        const score = Math.round(Difficulty.perfectScore(chart) * Difficulty.scoreScale(song, mode));
        expect(acceptsScore(board, score)).toBe(true);
    }
    expect(song.backing.every(note => Number.isFinite(note.pitch) && Number.isFinite(note.duration))).toBe(true);
});
