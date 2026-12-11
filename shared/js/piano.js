(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    // Each bar names its harmony. Lead notes contain the beat, MIDI pitch, lane and optional duration in beats.
    const chords = {
        D: [38, 54, 57, 61], Bm: [35, 50, 54, 57], G: [43, 50, 54, 59], A: [45, 49, 55, 59],
        F: [41, 52, 55, 57], Dm: [38, 48, 53, 57], Gm: [43, 50, 53, 58], C7: [36, 52, 55, 58],
        C: [36, 52, 55, 57], Am: [33, 48, 52, 55], F6: [41, 48, 50, 57], G7: [43, 50, 53, 59],
        E7: [40, 50, 56, 59], A7: [33, 49, 55, 57],
        Cmaj7: [36, 52, 55, 59], Fmaj7: [41, 52, 57, 60], Em: [40, 50, 55, 59], F7: [41, 51, 57, 60],
        Am9: [45, 57, 64, 59], Fmaj9: [41, 57, 64, 60], G6: [43, 59, 64, 62], Dm9: [38, 57, 65, 60],
        'Em/E': [52, 55, 59, 64], 'G/D': [50, 55, 59, 62], 'Bm/D': [50, 54, 59, 62], 'D/D': [50, 54, 57, 62]
    };
    const waltz = [
        ['D', [0,66,0], [2,69,1]], ['Bm', [0,71,1]], ['G', [0,71,1], [2,69,0]], ['A', [0,64,0]],
        ['D', [0,66,0], [2,69,1]], ['Bm', [0,73,1]], ['G', [0,71,1], [2,67,0]], ['A', [0,69,1]],
        ['G', [0,67,0], [2,71,1]], ['D', [0,69,1]], ['Bm', [0,66,0], [2,69,1]], ['A', [0,64,0]],
        ['G', [0,67,0], [2,71,1]], ['A', [0,69,1], [2,64,0]], ['D', [0,66,1]], ['D', [0,62,0]]
    ];
    const ballad = [
        ['F', [0,69,0,2], [3,67,1]], ['Dm', [0,65,0], [2,69,2]], ['Gm', [0,70,2,2], [3,69,1]], ['C7', [0,67,0]],
        ['F', [0,69,0,2.5], [2,72,2]], ['Dm', [0,74,3], [2,72,2]], ['Gm', [0,70,1,2], [3,67,0]], ['C7', [0,64,0], [2,67,1]],
        ['Dm', [0,69,1,2], [2,72,2]], ['Am', [0,71,2], [2,69,1]], ['Gm', [0,70,2,2.5], [2,74,3]], ['C7', [0,72,2], [3,67,0]],
        ['F', [0,69,1], [2,72,2]], ['Gm', [0,70,2,2], [3,69,1]], ['C7', [0,67,1], [2,64,0]], ['F', [0,65,0,3]]
    ];
    const ragA = [
        ['C', [0,64,0], [1.67,67,1], [2.67,69,2]], ['Am', [0,72,3], [2,69,2], [3,67,1]],
        ['F6', [0,65,0], [1.67,69,2], [3,72,3]], ['G7', [0,71,3], [2,67,1]]
    ];
    const ragB = [
        ['C', [0,64,0], [0,67,2], [1.67,72,3], [3,71,2]], ['E7', [0,68,1], [1.67,71,2], [3,74,3]],
        ['A7', [0,73,3], [2,69,1], [2.67,67,0]], ['G7', [0,65,0], [0,71,2], [2,67,1]]
    ];
    const rag = [...ragA, ...ragB, ...ragA,
        ['F6', [0,69,1], [1.67,72,3], [3,69,1]], ['G7', [0,67,0], [0,71,2], [2.67,74,3]],
        ['G7', [0,71,2], [1.67,67,1], [3,62,0]], ['C', [0,64,0,2], [0,72,3,2]]];

    const pier = [
        ['Cmaj7', [0,67,0], [2,71,1], [3,69,0]], ['Am', [0,64,0], [2,67,1]],
        ['Fmaj7', [0,69,1], [2,67,0], [3,64,0]], ['Cmaj7', [0,67,1], [2,64,0]],
        ['Dm', [0,65,0], [2,69,1], [3,72,1]], ['Am', [0,71,1], [2,69,0]],
        ['Fmaj7', [0,64,0], [2,65,1]], ['G7', [0,67,1], [2,62,0]],
        ['Cmaj7', [0,67,0], [2,71,1], [3,72,1]], ['Fmaj7', [0,69,0], [2,72,1]],
        ['G7', [0,71,1], [2,67,0], [3,62,0]], ['Cmaj7', [0,60,0]]
    ];
    const hop = [
        ['C7', [0,64,0], [1,67,1], [3,69,1]], ['F7', [0,72,1], [2,69,0]],
        ['C7', [0,67,1], [1,64,0], [3,60,0]], ['C7', [0,64,0], [2,67,1]],
        ['F7', [0,69,0], [1,72,1], [3,74,1]], ['F7', [0,75,1], [2,72,0], [3,69,0]],
        ['C7', [0,67,0], [1,70,1], [3,69,0]], ['C7', [0,67,1], [2,64,0]],
        ['G7', [0,71,0], [1,74,1], [3,72,0]], ['F7', [0,69,0], [2,72,1]],
        ['C7', [0,67,1], [1,64,0], [2,62,0]], ['C', [0,60,0]]
    ];
    const lanterns = [
        ['Am', [0,69,1,2], [2,72,2]], ['Em', [0,71,2], [1,67,1], [2,64,0]],
        ['Fmaj7', [0,65,0,2.5], [2,69,1]], ['E7', [0,68,1,2]],
        ['Am', [0,69,1], [1,72,2], [2,76,3]], ['G7', [0,74,3,2], [2,71,2]],
        ['Fmaj7', [0,72,2], [1,69,1], [2,65,0]], ['E7', [0,64,0,2]],
        ['Cmaj7', [0,67,0], [1,72,2], [2,76,3]], ['G7', [0,74,2,2.5], [2,71,1]],
        ['Am', [0,72,2,2], [2,69,1]], ['Em', [0,67,1], [2,64,0]],
        ['Fmaj7', [0,69,1,2.5], [2,72,2]], ['Dm', [0,74,3], [1,72,2], [2,69,1]],
        ['E7', [0,68,1], [1,71,2], [2,76,3]], ['E7', [0,74,3,2]],
        ['Am', [0,72,2,2], [2,69,1]], ['Dm', [0,65,0], [1,69,1], [2,74,3]],
        ['E7', [0,71,2], [1,68,1], [2,64,0]], ['Am', [0,69,1,2.5]]
    ];
    const samba = [
        ['Fmaj7', [0,69,1], [1.5,72,2], [2,76,3], [3,72,2]], ['Dm', [0,69,1], [1,65,0], [2.5,69,1], [3.5,72,2]],
        ['Gm', [0,70,1], [0,74,3], [1.5,72,2], [2.5,70,1]], ['C7', [0,67,0], [1,70,1], [2.5,72,2]],
        ['Fmaj7', [0,69,1], [1.5,72,2], [2,76,3], [3,77,3]], ['A7', [0,76,3], [1,73,2], [2.5,69,1], [3.5,67,0]],
        ['Dm', [0,65,0], [0,69,2], [1.5,72,3], [2,69,2], [3,65,0]], ['G7', [0,67,1,2], [1.5,71,2], [3,74,3]],
        ['Gm', [0,70,1], [1,74,3], [2.5,72,2], [3,70,1]], ['C7', [0,67,0], [1.5,70,1], [2.5,76,3]],
        ['Am', [0,72,2], [1,69,1], [2,67,0], [3.5,69,1]], ['Dm', [0,74,3,2], [1.5,72,2], [2.5,69,1]],
        ['Gm', [0,67,0], [0,70,2], [1.5,74,3], [2.5,70,2]], ['C7', [0,67,1], [1,64,0], [2.5,67,1], [3,70,2]],
        ['C7', [0,72,2], [1.5,76,3], [2,72,2], [3,67,1]], ['F6', [0,65,0,2], [0,69,2,2]]
    ];

    // Short playable arrangements. The pianist carries the melody in every piece.
    const morningTheme = [
        ['Am9', [.5,69,0], [1.5,69,0], [2.5,69,0], [3.5,71,1]],
        ['Am9', [.5,69,0], [1.5,69,0], [2.5,67,0], [3.5,71,1]]
    ];
    const mattina = [...morningTheme,
        ['Fmaj9', [.5,69,0], [1.5,69,1], [2.5,69,0], [3.5,72,1]],
        ['G6', [.5,71,0], [1.5,69,0], [2.5,67,0], [3.5,71,1]],
        ['Dm9', [.5,69,0], [1.5,74,1], [2.5,72,0], [3.5,69,0]],
        ['Fmaj9', [.5,69,0], [1.5,72,1], [2.5,71,0], [3.5,67,0]],
        ...morningTheme,
        ['Fmaj9', [.5,69,0], [1.5,72,1], [2.5,76,1], [3.5,72,0]],
        ['G6', [.5,71,0], [1.5,74,1], [2.5,71,0], [3.5,67,0]],
        ['Dm9', [.5,69,1], [1.5,65,0], [2.5,64,0], [3.5,67,1]],
        ['Am9', [.5,69,1]]
    ];
    const satieTheme = [
        ['G', [1,78,0], [2,81,1]], ['D', [0,79,1], [1,78,0], [2,73,0]],
        ['G', [0,71,0], [1,73,1], [2,74,1]], ['D', [0,69,0]]
    ];
    const gymnopedie = [
        ...satieTheme, ['G', [1,66,0]], ['D', [0,69,1]],
        ...satieTheme, ['G', [0,66,0], [2,69,1]], ['D', [0,73,1], [1,71,0], [2,69,0]],
        ['G', [0,71,1], [1,69,0], [2,66,0]], ['D', [0,62,0]]
    ];
    const summerTheme = [
        ['Em/E', [0,67,1], [.5,66,0], [1,67,1], [2,71,2], [2.5,72,3], [3,71,2]],
        ['G/D', [0,66,0], [.5,67,1], [1,66,0], [2,67,1], [2.5,69,2], [3,67,1]],
        ['Bm/D', [0,66,1], [.5,64,0], [1,66,1], [2,71,2], [2.5,72,3], [3,71,2]],
        ['D/D', [0,66,1], [.5,64,0], [1,66,1,2.5]]
    ];
    const comptine = [...summerTheme,
        ['Em/E', [0,71,1,1.5], [2,74,2], [3,76,3]],
        ['G/D', [0,74,2], [1,71,1], [2,67,0,1.5]],
        ['Bm/D', [0,66,0], [1,71,1], [2,74,2], [3,78,3]],
        ['D/D', [0,76,3], [1,74,2], [2,69,1,1.5]],
        ...summerTheme, ['Em', [0,64,0,2]]
    ];
    const eliseTurn = ['E7', [0,76,3], [.5,75,2], [1,76,3], [1.5,71,0], [2,74,2], [2.5,72,1]];
    const eliseAnswer = ['Am', [0,69,2,1], [1.5,60,0], [2,64,1], [2.5,69,2]];
    const elise = [
        ['Am', [2,76,3], [2.5,75,2]], eliseTurn, eliseAnswer,
        ['E7', [0,71,3,1], [1.5,64,0], [2,68,1], [2.5,71,2]],
        ['Am', [0,72,2,1], [1.5,64,0], [2,76,3], [2.5,75,2]], eliseTurn, eliseAnswer,
        ['E7', [0,71,3,1], [1.5,64,0], [2,72,2], [2.5,71,1]],
        ['Am', [0,69,0,1], [1.5,71,1], [2,72,2], [2.5,74,3]],
        ['Cmaj7', [0,76,3,1], [1.5,67,0], [2,77,3], [2.5,76,2]],
        ['G7', [0,74,2,1], [1.5,65,0], [2,76,3], [2.5,74,2]],
        ['Am', [0,72,1,1], [1.5,64,0], [2,74,2], [2.5,72,1]],
        ['E7', [0,71,1,1], [1.5,64,0], [2,76,3], [2.5,75,2]], eliseTurn, eliseAnswer,
        ['E7', [0,71,3,1], [1.5,64,0], [2,72,2], [2.5,71,1]], ['Am', [0,69,1,2]]
    ];
    const turkishTheme = [
        ['Am', [0,71,2], [.5,69,1], [1,68,0], [1.5,69,1], [2,72,3]],
        ['Am', [0,74,2], [.5,72,1], [1,71,0], [1.5,72,1], [2,76,3]],
        ['Am', [0,77,2], [.5,76,1], [1,75,0], [1.5,76,1]],
        ['Am', [0,83,3], [.5,81,2], [1,80,1], [1.5,81,2], [2,83,3], [2.5,81,2], [3,80,1], [3.5,81,2]],
        ['Am', [0,84,3,1], [2,81,2], [3,84,3]], ['G7', [0,83,3], [1,79,1], [2,83,3]],
        ['Am', [0,81,2], [1,76,0], [2,81,2]], ['E7', [0,80,1], [1,76,0], [2,80,1]]
    ];
    const turkishMarch = [...turkishTheme,
        ['Am', [0,81,2], [1,83,3], [2,84,3], [3,81,2]],
        ['G7', [0,79,1], [1,81,2], [2,83,3], [3,79,1]],
        ['Fmaj7', [0,77,0], [1,79,1], [2,81,2], [3,77,0]],
        ['E7', [0,76,1], [1,74,0], [2,72,1], [3,71,0]],
        ...turkishTheme.slice(0,3), ['Am', [0,76,1], [1,72,0], [2,81,3,1.5]]
    ];

    function morning({bass, tone}) {
        bass(0, 0, 1.8); bass(2, 0, 1.8);
        for (let i=0; i<4; i++) {
            tone(i, 0, .66); tone(i + .25, 1, .65);
            if (i % 2) tone(i + .75, 2, .4);
        }
    }
    function slowWaltz({bass, chord}) {
        bass(0, 0, 2.7);
        chord(1, 1.9);
    }
    function ostinato({bass, tone}) {
        for (const beat of [0,2]) {
            bass(beat, 0, 1.9);
            for (const offset of [.5,1.5]) {
                tone(beat + offset, 0, .56); tone(beat + offset, 1, .56);
            }
            tone(beat + 1, 2, .9);
        }
    }
    function bagatelle({bass}) {
        bass(0, 0, 1.4); bass(.5, 7, 1); bass(1, 12, .8);
    }
    function march({bass, chord}) {
        bass(0, 0, .6); chord(1, .38);
        bass(2, 7, .6); chord(3, .38);
    }

    function lounge({meter, bass, chord, brush}) {
        bass(0);
        chord(1);
        if (meter === 4) bass(2, 7, .72);
        chord(meter - 1);
        brush(meter - 1);
    }
    function arpeggio({meter, bass, tone}) {
        bass(0, 0, 1.8);
        const pattern = meter === 3 ? [0, 1, 2, 1, 0] : [0, 1, 2, 1, 0, 1, 2];
        pattern.forEach((key, i) => tone((i + 1) / 2, key, 1.1));
    }
    function shuffle({bass, chord, brush}) {
        [0, 7, 9, 7].forEach((interval, beat) => bass(beat, interval, .7));
        chord(2/3, .35);
        chord(2 + 2/3, .35);
        brush(1); brush(3);
    }
    function sambaBeat({bass, chord, brush}) {
        bass(0, 0, 1.2); bass(1.5, 7, .35);
        bass(2, 7, 1.2); bass(3.5, 0, .35);
        chord(.5, .45); chord(1.5, .7); chord(3, .5);
        brush(1); brush(2.5);
    }

    const timing = {
        Easy: {perfect: 125, good: 275},
        Intermediate: {perfect: 105, good: 235},
        Advanced: {perfect: 90, good: 185}
    };
    function arrange({title, composer, source, level, description, bpm, meter, bars, accompany = lounge}) {
        const beat = 60000 / bpm, notes = [], backing = [];
        bars.forEach(([harmony, ...lead], bar) => {
            const start = bar * meter, [root, ...shell] = chords[harmony];
            for (const [offset, pitch, lane, hold = 0] of lead) {
                notes.push({at: (start + offset) * beat, pitch, lane, hold: hold * beat});
            }
            function sound(offset, pitch, length, voice) {
                backing.push({at: (start + offset) * beat, pitch, duration: length * beat, voice});
            }
            const bass = (at, interval = 0, length = .95) => sound(at, root + interval, length, 'bass');
            const tone = (at, key, length) => sound(at, shell[key], length, 'chord');
            const chord = (at, length = .62) => shell.forEach((_, i) => tone(at + i * .027, i, length));
            const brush = at => sound(at, 0, .13, 'brush');
            if (bar === bars.length - 1) {
                bass(0, 0, 2);
                chord(0, 2.4);
            } else accompany({meter, bass, tone, chord, brush});
        });
        backing.sort((a,b) => a.at - b.at);
        return {title, composer, source, level, description, bpm, meter, beat, ...timing[level], notes, backing,
            duration: bars.length * meter * beat, countIn: 2 * meter * beat};
    }

    // Song indices travel over the game socket. Append new songs and order the menu separately.
    const songs = [
        arrange({title: 'Last Frame Waltz', level: 'Easy', bpm: 72, meter: 3, bars: waltz,
            description: 'A lilting melody on just two keys. Play one note at a time.'}),
        arrange({title: 'After Hours', level: 'Intermediate', bpm: 80, meter: 4, bars: ballad,
            description: 'Let the long notes ring while your other hand answers.'}),
        arrange({title: 'Neon Rag', level: 'Advanced', bpm: 100, meter: 4, bars: rag,
            description: 'A swinging right hand with offbeats and two-note chords.'}),
        arrange({title: 'Moonlit Pier', level: 'Easy', bpm: 68, meter: 4, bars: pier, accompany: arpeggio,
            description: 'Take your time with a two-key melody over rippling piano chords.'}),
        arrange({title: 'Honeybee Hop', level: 'Easy', bpm: 74, meter: 4, bars: hop, accompany: shuffle,
            description: 'Follow the walking bass through twelve bars of blues on two keys.'}),
        arrange({title: 'Paper Lanterns', level: 'Intermediate', bpm: 88, meter: 3, bars: lanterns, accompany: arpeggio,
            description: 'Hold the long notes as the melody climbs over a rolling waltz.'}),
        arrange({title: 'Rooftop Samba', level: 'Advanced', bpm: 96, meter: 4, bars: samba, accompany: sambaBeat,
            description: 'Catch the offbeats and land the two-key chords together.'}),
        arrange({title: 'Una Mattina', composer: 'Ludovico Einaudi', source: 'Intouchables',
            level: 'Easy', bpm: 72, meter: 4, bars: mattina, accompany: morning,
            description: 'Play the top notes of the repeating piano figure on two keys.'}),
        arrange({title: 'Gymnopédie No. 1', composer: 'Erik Satie', source: 'Satie',
            level: 'Easy', bpm: 64, meter: 3, bars: gymnopedie, accompany: slowWaltz,
            description: 'Two keys, a slow waltz and plenty of space between phrases.'}),
        arrange({title: 'Comptine d’un autre été', composer: 'Yann Tiersen', source: 'Amélie',
            level: 'Intermediate', bpm: 78, meter: 4, bars: comptine, accompany: ostinato,
            description: 'Play the little turns above a steady left hand. Hold the long tails.'}),
        arrange({title: 'Für Elise', composer: 'Ludwig van Beethoven', source: 'Beethoven',
            level: 'Intermediate', bpm: 80, meter: 3, bars: elise, accompany: bagatelle,
            description: 'Wait for the high E, then rock between two notes to start the theme.'}),
        arrange({title: 'Turkish March', composer: 'Wolfgang Amadeus Mozart', source: 'Mozart',
            level: 'Advanced', bpm: 94, meter: 4, bars: turkishMarch, accompany: march,
            description: 'Start with the short turns, then follow the run up the keyboard.'})
    ];
    const pitchName = pitch => ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][pitch % 12] + (Math.floor(pitch / 12) - 1);

    // One damper per pitch. Both the instrument and the server apply the same pedal and voice limit.
    class Keys {
        constructor() { this.notes = new Map(); this.sustain = false; }
        press(pitch, at, sound) {
            if (this.notes.has(pitch)) this.damp(pitch, sound);
            if (this.notes.size >= 8) this.damp(this.notes.keys().next().value, sound);
            this.notes.set(pitch, {pitch, at, held: true});
            sound('on', pitch);
        }
        lift(pitch, sound) {
            const note = this.notes.get(pitch);
            if (!note) return;
            note.held = false;
            if (!this.sustain) this.damp(pitch, sound);
        }
        pedal(down, sound) {
            this.sustain = down;
            if (!down) for (const note of this.notes.values()) if (!note.held) this.damp(note.pitch, sound);
        }
        damp(pitch, sound) { this.notes.delete(pitch); sound('off', pitch); }
    }
    return {songs, pitchName, Keys, minPitch: 36, maxPitch: 95};
}));
