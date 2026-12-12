const fs = require('fs');
const vm = require('vm');
const piano = require('../../shared/js/piano');

let chordName;
vm.runInNewContext(fs.readFileSync(require.resolve('./piano-chord'), 'utf8'), {
    define: (_, factory) => { chordName = factory(piano); }
});

test.each([
    [[72, 67, 60, 64], 'C major'],
    [[57, 60, 64], 'A minor'],
    [[62, 69, 53], 'D minor / F'],
    [[70, 61, 58, 64], 'B♭ diminished'],
    [[59, 62, 65, 55], 'G7'],
    [[63, 67, 70, 74], 'E♭maj7'],
    [[60, 64, 67, 69], 'Am7 / C'],
    [[62, 65, 69, 71], 'Bm7♭5 / D']
])('names the sounding pitches %j as %s', (pitches, expected) => {
    expect(chordName(pitches)).toBe(expected);
});

test('does not label incomplete, ambiguous or extended voicings', () => {
    for (const pitches of [[], [60], [60, 64, 72], [60, 64, 68], [60, 63, 66, 69], [60, 62, 64, 67, 71]]) {
        expect(chordName(pitches)).toBe('');
    }
});

test('an arpeggio held by the pedal forms a chord until the dampers return', () => {
    const keys = new piano.Keys();
    const sound = jest.fn();
    keys.pedal(true, sound);
    for (const pitch of [61, 65, 68]) {
        keys.press(pitch, 0, sound);
        keys.lift(pitch, sound);
    }
    expect(chordName([...keys.notes.keys()])).toBe('C♯ major');
    keys.pedal(false, sound);
    expect(chordName([...keys.notes.keys()])).toBe('');
});
