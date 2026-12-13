(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    // Each harmony gives the bass root and a close keyboard voicing in MIDI pitches.
    const chords = {
        C: [36,52,55,60], C7: [36,55,58,64], Cmaj7: [36,52,55,59],
        D: [38,54,57,62], Dm: [38,53,57,62],
        E: [40,52,56,59], Em: [40,52,55,59], E7: [40,50,56,59],
        F: [41,53,57,60], F7: [41,51,57,60], Fmaj7: [41,52,57,60],
        G: [43,50,55,59], Gm: [43,50,55,58], G7: [43,50,53,59],
        A: [33,52,57,61], Am: [33,52,57,60], Am7: [33,55,60,64], A7: [33,55,57,61],
        Bb: [34,53,58,62], Bm: [35,54,59,62], B7: [35,51,57,59]
    };

    // Groove events are in beats. Bass uses [beat, semitones above root, length],
    // drums [beat, pad] and keys [beat, length, optional voice for a broken chord].
    const festival = {
        bass: [[0,0,.8],[1.5,7,.4],[2,0,1.4]],
        drums: [[0,0],[.5,0],[1,1],[2,0],[2.5,2],[3,1]],
        keys: [[.5,.4],[1.5,.4],[3,.7]]
    };
    const shuffle = {
        offbeat: 2/3,
        bass: [[0,0,.8],[1,7,.8],[2,9,.8],[3,7,.8]],
        drums: [[0,0],[2/3,2],[1,1],[2,0],[2+2/3,2],[3,1]],
        keys: [[2/3,.3],[1+2/3,.3],[2+2/3,.3]]
    };
    const waltz = {
        meter: 3,
        bass: [[0,0,1.35],[1.5,7,1.2]],
        drums: [[0,0],[1,1],[2,2]],
        keys: [[.5,.4,0],[1,.45],[2,.75]]
    };
    const rock = {
        bass: [[0,0,.85],[1,0,.4],[1.5,12,.4],[2,7,.85],[3,0,.7]],
        drums: [[0,0],[.5,2],[1,1],[1.5,2],[2,0],[2.5,0],[3,1]],
        keys: [[0,1.25],[1.5,.4],[2.5,1.1]]
    };
    const ballad = {
        bass: [[0,0,3.7]],
        drums: [[0,0],[1,2],[2,1],[3,2]],
        keys: [[0,.95,0],[1,.95,1],[2,1.8]]
    };
    const funk = {
        bass: [[0,0,.4],[.5,12,.65],[1.5,7,.3],[2,0,.65],[3.5,7,.35]],
        drums: [[0,0],[1,1],[1.5,0],[2.5,2],[3,1],[3.5,2]],
        keys: [[.5,.28],[1.5,.35],[2,.28],[3,.28]]
    };
    const march = {
        bass: [[0,0,1.35],[2,7,1.35]],
        drums: [[0,0],[1,1],[2,2],[3,1]],
        keys: [[1,.7],[3,.7]]
    };
    const slowRock = {
        meter: 3,
        bass: [[0,0,2.7]],
        drums: [[0,0],[1,2],[1.5,1],[2.5,2]],
        keys: [[.5,.45,0],[1,.45,1],[1.5,.45,2],[2,.45,1],[2.5,.45,0]]
    };

    // A bar starts with its harmony, then guitar notes [beat, MIDI pitch, optional length].
    const lanternHook = [
        ['Dm',[0,62],[1,65],[2,67],[3,69]],
        ['C',[0,72],[1.5,69],[2,67]],
        ['Bb',[0,65],[1,67],[2,69],[3,65]],
        ['Dm',[0,62],[2,57],[3,60]]
    ];
    const lanterns = [
        ...lanternHook,
        ['Dm',[0,62],[1,65],[2,67],[2.5,69],[3,72]],
        ['C',[0,79],[1.5,76],[2,72]],
        ['Gm',[0,74],[1,72],[2,70],[3,67]],
        ['A7',[0,69],[2,64],[3,61]],
        ['Bb',[0,62],[.5,65],[1,70],[2.5,69],[3,65]],
        ['C',[0,64],[.5,67],[1,72],[2.5,70],[3,67]],
        ['Dm',[0,69],[1.5,72],[2,74],[3,77]],
        ['A7',[0,76],[1,73],[2,69],[3,64]],
        ...lanternHook.slice(0,3),
        ['Dm',[0,62]]
    ];
    const ducks = [
        ['C7',[0,67,.4],[1,67,.4],[2,64],[3,60]],
        ['F7',[2/3,65],[1,69],[2,72],[3,69]],
        ['C7',[0,67,.4],[1,67,.4],[2,64],[3,60]],
        ['C7',[0,63],[1,64],[2,67],[3,70]],
        ['F7',[0,72],[1+2/3,69],[2,65]],
        ['F7',[0,72],[1+2/3,69],[2,65],[3,63]],
        ['C7',[0,64],[1,67],[2,70],[3,72]],
        ['C7',[0,67,.4],[1,67,.4],[2,64]],
        ['G7',[0,71],[1,74],[2,77],[3,74]],
        ['F7',[0,75],[1,72],[2,69],[3,65]],
        ['C7',[0,67,.4],[1,67,.4],[2,64],[3,60]],
        ['G7',[0,62],[1,65],[2,67],[3,71]],
        ['C7',[0,72,.4],[1,72,.4],[2,70],[3,67]],
        ['F7',[0,69],[1,72],[2,75],[3,72]],
        ['G7',[0,74],[1,71],[2,67],[3,65]],
        ['C',[0,64],[1,60]]
    ];

    // The D–E–F♯ call from Looporia Village opens and returns above a new waltz.
    const villageCall = [
        ['D',[0,62],[1,64],[1.5,66]], ['D',[.5,64],[1,62],[1.5,69]],
        ['G',[0,67],[1,66],[1.5,71]], ['A',[.5,69],[1,67],[1.5,64]]
    ];
    const village = [
        ...villageCall,
        ['Bm',[0,66],[1,69],[2,71]], ['G',[0,74],[1.5,71],[2,67]],
        ['D',[0,66],[1,64],[2,62]], ['A',[0,61],[1.5,57]],
        ['G',[0,59],[1,62],[2,67]], ['D',[0,69],[1,66],[2,62]],
        ['Em',[0,64],[1,67],[2,71]], ['A7',[0,73],[1.5,69],[2,67]],
        ...villageCall,
        ['G',[0,67],[1,69],[2,71]], ['A',[0,73],[1,76],[2,73]],
        ['D',[0,74],[1.5,69],[2,66]], ['D',[0,62]]
    ];
    const driveHook = [
        ['Em',[0,64],[.5,67],[1,71],[2.5,69],[3,67]],
        ['C',[0,64],[1.5,60],[2,64],[3,67]],
        ['G',[0,71],[.5,74],[1,79],[2.5,76],[3,74]],
        ['D',[0,69],[1.5,66],[2,62],[3,66]]
    ];
    const skyline = [
        ...driveHook, ...driveHook,
        ['Am',[0,69],[1,72],[2,76],[3,72]],
        ['C',[0,67],[1,72],[2,76],[3,79]],
        ['D',[0,78],[1,76],[2,74],[3,69]],
        ['B7',[0,71],[1.5,75],[2,78],[3,75]],
        ...driveHook, ['Em',[0,76],[2,64]]
    ];
    const tide = [
        ['Cmaj7',[0,64],[2,67]], ['Am7',[0,72],[3,71]],
        ['Fmaj7',[0,69],[2,65]], ['G',[0,62],[3,60]],
        ['Cmaj7',[0,64],[2,67]], ['Am7',[0,72],[2,76]],
        ['Fmaj7',[0,77],[2,76],[3,72]], ['G',[0,71]],
        ['Dm',[0,69],[2,74]], ['Em',[0,71],[2,76]],
        ['Fmaj7',[0,72],[2,69]], ['G7',[0,67],[2,65],[3,62]],
        ['Cmaj7',[0,64],[2,67]], ['Am7',[0,72],[3,71]],
        ['Fmaj7',[0,69],[2,65]], ['C',[0,64],[1,60]]
    ];
    const clockHook = [
        ['Am7',[0,69,.3],[.5,72],[1.5,76,.3],[2.5,72],[3,69]],
        ['Dm',[.5,65],[1,69],[2,74],[3.5,72]],
        ['G7',[0,71,.3],[.5,74],[1.5,77,.3],[2.5,74],[3,71]],
        ['Cmaj7',[.5,67],[1,71],[2,76],[3.5,72]]
    ];
    const clockwork = [
        ...clockHook,
        ['Fmaj7',[0,69],[1,72],[2.5,76],[3,77]],
        ['Em',[.5,76],[1,71],[2,67],[3.5,64]],
        ['Dm',[0,65],[1,69],[2.5,72],[3,74]],
        ['E7',[.5,76],[1,71],[2,68],[3.5,64]],
        ...clockHook,
        ['Fmaj7',[0,65],[1,69],[2,72],[3,76]],
        ['G7',[0,67],[1,71],[2,74],[3,77]],
        ['E7',[0,76],[.5,74],[1,71],[2,68],[3,64]],
        ['Am',[0,69]]
    ];

    // Traditional tunes and Beethoven, arranged here for the stage.
    const risingSun = [
        ['Am',[0,57],[.5,64],[1,69],[1.5,72],[2,69],[2.5,64]],
        ['C',[0,60],[.5,64],[1,67],[1.5,72],[2,67],[2.5,64]],
        ['D',[0,62],[.5,66],[1,69],[1.5,74],[2,69],[2.5,66]],
        ['F',[0,65],[.5,69],[1,72],[1.5,77],[2,72],[2.5,69]],
        ['Am',[0,76],[1.5,72]], ['E7',[0,71],[1.5,68]],
        ['Am',[0,69]], ['E',[0,64],[2,64],[2.5,64]],
        ['Am',[0,69],[2.5,71]], ['C',[0,72],[2,72],[2.5,71]],
        ['D',[0,69],[1.5,66]], ['F',[0,65],[1.5,69],[2.5,72]],
        ['Am',[0,76],[1.5,76]], ['C',[0,72],[1.5,67]],
        ['E',[0,71]], ['E7',[1.5,64],[2,64],[2.5,68]],
        ['Am',[0,69],[2.5,71]], ['C',[0,72],[1.5,76],[2.5,72]],
        ['D',[0,74],[1.5,69]], ['F',[0,72],[1.5,69],[2.5,65]],
        ['Am',[0,64],[1.5,69]], ['E7',[0,68],[1.5,64]],
        ['Am',[0,69],[1.5,64]], ['Am',[0,57]]
    ];
    const joyHook = [
        ['C',[0,64],[1,64],[2,65],[3,67]],
        ['G',[0,67],[1,65],[2,64],[3,62]],
        ['C',[0,60],[1,60],[2,62],[3,64]]
    ];
    const joyEnd = ['C',[0,62],[1.5,60],[2,60]];
    const joy = [
        ...joyHook, ['G',[0,64],[1.5,62],[2,62]],
        ...joyHook, joyEnd,
        ['Dm',[0,62],[1,62],[2,64],[3,60]],
        ['Am7',[0,62],[1,64],[1.5,65],[2,64],[3,60]],
        ['G7',[0,62],[1,64],[1.5,65],[2,64],[3,62]],
        ['G',[0,60],[1,62],[2,55]],
        ...joyHook, joyEnd
    ];
    const saints = [
        ['C',[1,60],[2,64],[3,65]], ['C',[0,67]],
        ['C',[1,60],[2,64],[3,65]], ['C',[0,67]],
        ['C',[1,60],[2,64],[3,65]], ['C',[0,67],[1,64],[2,60],[3,64]],
        ['G7',[0,62]], ['G7',[1,64],[2,64],[3,62]],
        ['C',[0,60],[2,60],[3,64]], ['C7',[0,67],[2,67]],
        ['F',[0,65]], ['F',[2,64],[3,65]],
        ['C',[0,67],[2,64]], ['G7',[0,60],[2,62]],
        ['C',[0,60],[2,64],[3,67]], ['C',[0,72]]
    ];
    const bellsHook = [
        ['C',[0,64],[1,64],[2,64]], ['C',[0,64],[1,64],[2,64]],
        ['C',[0,64],[1,67],[2,60],[3,62]], ['C7',[0,64]],
        ['F',[0,65],[1,65],[2,65],[3,65]], ['C',[0,65],[1,64],[2,64],[2.5,64],[3,64]]
    ];
    const bells = [
        ...bellsHook, ['G7',[0,64],[1,62],[2,62],[3,64]], ['G7',[0,62],[2,67]],
        ...bellsHook, ['G7',[0,67],[1,67],[2,65],[3,62]], ['C',[0,60]]
    ];

    function arrange(title, category, bpm, groove, bars) {
        const beat = 60000 / bpm, meter = groove.meter || 4;
        const parts = [[], [], [], []];
        const [guitar, bass, drums, keys] = parts;
        bars.forEach(([harmony, ...lead], bar) => {
            const [root, ...voicing] = chords[harmony];
            function play(part, offset, length, pitches) {
                const at = Math.round((bar * meter + offset) * beat);
                const end = Math.round((bar * meter + Math.min(meter, offset + length)) * beat);
                part.push({at, length: end - at, pitches});
            }
            lead.forEach(([at, pitch, length], i) => {
                const next = lead[i + 1]?.[0] ?? meter;
                play(guitar, at, length ?? (next - at) * .9, [pitch]);
            });
            if (bar === bars.length - 1) {
                play(bass, 0, meter * .9, [root]);
                play(keys, 0, meter * .9, voicing);
                play(drums, 0, 1, [3]);
                return;
            }
            for (const [at, step, length] of groove.bass) play(bass, at, length, [root + step]);
            for (const [at, length, voice] of groove.keys) {
                play(keys, at, length, voice === undefined ? voicing : [voicing[voice]]);
            }
            // Turn around with a fill every fourth bar. The shuffle keeps its swung eighths.
            const fill = bar % 4 === 3;
            for (const [at, pad] of groove.drums) {
                if (fill && at >= meter - 1) break;
                play(drums, at, .3, [pad]);
            }
            if (fill) {
                play(drums, meter - 1, .3, [1]);
                play(drums, meter - 1 + (groove.offbeat ?? .5), .3, [bar % 8 === 7 ? 3 : 1]);
            }
        });
        // Keep the pads fixed and give each repeated pitch the same key across the song.
        for (const part of parts) {
            const pitches = [...new Set(part.map(note => note.pitches[0]))].sort((a,b) => a - b);
            for (const note of part) {
                const pitch = note.pitches[0];
                note.lane = part === drums ? pitch : Math.floor(4 * pitches.indexOf(pitch) / pitches.length);
            }
        }
        return {title, category, bpm, duration: Math.round(bars.length * meter * beat), countIn: 4 * beat, parts};
    }

    // The socket uses array indices as song IDs. Append new songs to preserve existing IDs.
    return [
        arrange('Taiko Lantern Run', 'LooperLands', 104, festival, lanterns),
        arrange('Duckville Shuffle', 'LooperLands', 88, shuffle, ducks),
        arrange('Looporia Homecoming', 'LooperLands', 100, waltz, village),
        arrange('Skyline Drive', 'Originals', 108, rock, skyline),
        arrange('Ember Tide', 'Originals', 72, ballad, tide),
        arrange('Clockwork Hearts', 'Originals', 98, funk, clockwork),
        arrange('House of the Rising Sun', 'Popular', 100, slowRock, risingSun),
        arrange('Ode to Joy', 'Popular', 84, march, joy),
        arrange('When the Saints Go Marching In', 'Popular', 92, march, saints),
        arrange('Jingle Bells', 'Popular', 104, march, bells)
    ];
}));
