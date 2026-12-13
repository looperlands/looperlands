(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    const modes = Object.freeze({
        beginner: {label: 'Beginner', lanes: 2, weight: .8},
        normal: {label: 'Normal', lanes: 4, weight: 1},
        expert: {label: 'Expert', lanes: 6, weight: 1.2}
    });
    const cached = new WeakMap();
    const practiceRate = .75;
    const rehearsals = new WeakMap();
    const allowsVariants = song => song?.difficultyVariants === true || ['originals', 'worlds'].includes(song?.collection);

    function beginnerChart(song) {
        const notes = [], automatic = [];
        const spacing = Math.max(1.1 * song.beat, 2 * song.good + 1);
        for (const note of song.notes) {
            const previous = notes.at(-1);
            if (!previous || note.at >= previous.at + Math.max(spacing, previous.hold)) {
                notes.push({...note, lane: notes.length % modes.beginner.lanes});
            } else {
                // A chord or a quick fill still belongs to the music, even when it is not judged.
                automatic.push({at: note.at, pitch: note.pitch, voice: 'lead', duration: note.hold || song.beat * .38});
            }
        }
        return {...song, notes, automatic};
    }

    function expertChart(song) {
        const pitches = [...new Set(song.notes.map(note => note.pitch))].sort((a, b) => a - b);
        const count = modes.expert.lanes;
        const busyUntil = Array(count).fill(-Infinity);
        const notes = song.notes.map(note => {
            const preferred = Math.floor(pitches.indexOf(note.pitch) * count / pitches.length);
            let lane = -1;
            // Keep pitch bands in order; spread simultaneous notes and protect held keys.
            for (let i = 0; i < count; i++) {
                if (busyUntil[i] <= note.at && (lane === -1 || Math.abs(i - preferred) < Math.abs(lane - preferred))) lane = i;
            }
            if (lane === -1) throw new Error('Expert piano chart has too many simultaneous notes.');
            busyUntil[lane] = note.at + Math.max(.001, note.hold);
            return {...note, lane};
        });
        return {...song, notes};
    }

    function variantFor(song, difficulty) {
        if (!allowsVariants(song) || !Object.hasOwn(modes, difficulty) || difficulty === 'normal') return song;
        let variants = cached.get(song);
        if (!variants) { variants = {}; cached.set(song, variants); }
        return variants[difficulty] ??= difficulty === 'beginner' ? beginnerChart(song) : expertChart(song);
    }

    function chartFor(song, difficulty = 'normal', practice = false) {
        const chart = variantFor(song, difficulty);
        if (!practice) return chart;
        if (!rehearsals.has(chart)) {
            // Stretch the finished chart so practice teaches the exact same fingering.
            const stretch = ms => ms / practiceRate;
            const backing = note => ({...note, at: stretch(note.at), duration: stretch(note.duration)});
            rehearsals.set(chart, {
                ...chart, bpm: chart.bpm * practiceRate, beat: stretch(chart.beat),
                duration: stretch(chart.duration), countIn: stretch(chart.countIn),
                notes: chart.notes.map(note => ({...note, at: stretch(note.at), hold: stretch(note.hold)})),
                backing: chart.backing.map(backing), automatic: chart.automatic?.map(backing)
            });
        }
        return rehearsals.get(chart);
    }

    function perfectScore(song) {
        let group = -1, onset;
        return song.notes.reduce((total, note) => {
            if (note.at !== onset) { onset = note.at; group++; }
            return total + (note.hold ? 200 : 100) * Math.min(4, 1 + Math.floor(group / 10));
        }, 0);
    }

    function scoreScale(song, difficulty = 'normal') {
        if (difficulty === 'normal' || !allowsVariants(song) || !Object.hasOwn(modes, difficulty)) return 1;
        return modes[difficulty].weight * perfectScore(song) / perfectScore(chartFor(song, difficulty));
    }

    function maxBoardScore(song) {
        const legacyBound = 4 * song.notes.reduce((sum, note) => sum + (note.hold ? 200 : 100), 0);
        return allowsVariants(song) ? Math.max(legacyBound, Math.round(perfectScore(song) * modes.expert.weight)) : legacyBound;
    }

    function backingFor(song, difficulty, practice = false) {
        const chart = chartFor(song, difficulty, practice);
        return chart.automatic?.length ? [...chart.backing, ...chart.automatic].sort((a, b) => a.at - b.at) : chart.backing;
    }

    function bindingsFor(normal, difficulty) {
        if (difficulty === 'beginner') return normal.slice(0, 2);
        if (difficulty !== 'expert') return normal;
        const extra = ['KeyG', 'KeyH', 'KeyU', 'KeyI', 'KeyO', 'KeyP'].filter(code => !normal.includes(code)).slice(0, 2);
        return [...normal.slice(0, 2), ...extra, ...normal.slice(2)];
    }

    return {modes, practiceRate, allowsVariants, chartFor, perfectScore, scoreScale, maxBoardScore, backingFor, bindingsFor};
}));
