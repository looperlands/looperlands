define(['../../shared/js/piano'], function ({pitchName}) {
    const name = pitch => pitchName(pitch).replace(/-?\d+$/, '');
    // Semitones above the root. Omit shapes with indistinguishable roots, like
    // augmented triads and fully diminished sevenths.
    const chords = [
        [[4, 7], ' major'],
        [[3, 7], ' minor'],
        [[3, 6], ' diminished'],
        [[4, 7, 10], '7'],
        [[4, 7, 11], 'maj7'],
        [[3, 7, 10], 'm7'],
        [[3, 6, 10], 'm7♭5']
    ];

    return function chordName(pitches) {
        const notes = new Set(pitches.map(pitch => pitch % 12));
        const bass = Math.min(...pitches) % 12;
        for (const root of notes) {
            for (const [intervals, suffix] of chords) {
                if (notes.size !== intervals.length + 1) continue;
                if (intervals.every(step => notes.has((root + step) % 12))) {
                    return name(root) + suffix + (bass === root ? '' : ' / ' + name(bass));
                }
            }
        }
        return '';
    };
});
