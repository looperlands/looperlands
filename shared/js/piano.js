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
        Cmaj: [36, 48, 52, 55], Dmaj: [38, 50, 54, 57], Gmaj: [43, 50, 55, 59], Amaj: [45, 49, 52, 57],
        Bb: [46, 50, 53, 58], Ab: [44, 48, 51, 56], Gb: [42, 49, 54, 58], Db: [37, 49, 53, 56],
        B: [47, 51, 54, 59], Bbm: [46, 49, 53, 58], Ebm: [39, 51, 54, 58], Cm7b5: [36, 51, 54, 58],
        Gmaj9: [43, 54, 57, 59], 'F#m/A': [45, 54, 57, 61], 'A/D': [38, 52, 57, 61], 'F#m': [42, 49, 54, 57],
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

    // The short rests between the repeated Es and the leap down to G are part of the hook.
    const marioIntro = [
        ['C', [0,76,2], [.5,76,2], [1.5,76,2], [2.5,72,1], [3,76,2]],
        ['C', [0,79,3], [2,67,0]]
    ];
    const marioVerse = [
        ['C', [0,72,2], [1.5,67,1], [3,64,0]],
        ['F6', [0,69,1], [1,71,3], [2,70,2], [2.5,69,1]],
        ['C', [0,67,0], [2/3,76,1], [4/3,79,2], [2,81,3], [3,77,1], [3.5,79,2]],
        ['G7', [.5,76,3], [1.5,72,1], [2,74,2], [2.5,71,0]]
    ];
    const marioRun = ['C7', [1,79,3], [1.5,78,2], [2,77,1], [2.5,75,0], [3.5,76,1]];
    const mario = [...marioIntro, ...marioVerse, ...marioVerse,
        marioRun, ['F6', [.5,68,0], [1,69,1], [1.5,72,2], [2.5,69,1], [3,72,2], [3.5,74,3]],
        marioRun, ['G7', [.5,84,3], [1.5,84,3], [2,84,3]],
        ...marioIntro, ['Cmaj', [0,72,1,2]]
    ];

    // The overworld melody shifts from B-flat major to minor above a descending bass.
    const hyrule = [
        ['Bb', [0,70,1,1.25], [1.5,65,0], [2,70,1], [2.5,70,1], [3,72,2], [3.5,74,3]],
        ['Ab', [0,75,0], [.5,77,1,1.25], [2,77,1], [2.5,77,1], [3,78,2], [3.5,80,3]],
        ['Gb', [0,82,3,1.5], [2,82,3], [2.5,82,3], [3,82,3], [3.5,80,2]],
        ['Db', [0,78,1], [.5,80,2], [1,78,1], [1.5,77,0,1.25], [3,77,0]]
    ];
    const zelda = [...hyrule,
        ['B', [0,75,1,1], [1.5,75,1], [2,77,2], [2.5,78,3], [3,77,2], [3.5,75,1]],
        ['Bbm', [0,73,0,1], [1.5,73,0], [2,75,1], [2.5,77,2], [3,75,1], [3.5,73,0]],
        ['Cm7b5', [0,72,0,1], [1.5,72,0], [2,74,1], [2.5,76,2], [3,78,3]],
        ['F7', [0,77,3,2], [2.5,65,0], [3,65,0], [3.5,65,0]],
        ...hyrule,
        ['Ebm', [0,75,1,1.5], [2,78,3], [3,75,1]],
        ['Bbm', [0,73,0], [1,77,2], [2,82,3,1.5]],
        ['F7', [0,81,3], [1,77,2], [2,75,1], [2.5,72,0], [3,69,1]],
        ['Bb', [0,70,2,3]]
    ];
    const cradle = [
        ['Cmaj7', [0,71,0], [2,74,1]], ['G', [0,69,0]],
        ['Cmaj7', [0,71,0], [2,74,1]], ['G', [0,69,0]]
    ];
    const lullaby = [...cradle,
        ['Cmaj7', [0,71,0], [2,74,1]], ['D', [0,81,1], [2,79,0]],
        ['Em', [0,74,1], [1,72,0], [2,71,0]], ['D', [0,69,0]],
        ...cradle,
        ['Am', [0,71,1], [1,69,1], [2,66,0]], ['Gmaj', [0,67,0]]
    ];
    const windmill = [
        ['Dm', [0,62,0], [.5,65,1], [1,74,3,1.5]],
        ['Em', [0,62,0], [.5,65,1], [1,74,3,1.5]],
        ['F6', [0,76,2,1], [1.5,77,3], [2,76,2], [2.5,77,3]],
        ['Em', [0,76,2], [1,72,1], [2,69,0]],
        ['Bb', [0,69,2], [1,62,0], [1.5,65,1], [2,67,2]],
        ['Cmaj', [0,69,2,1.5], [2,69,2]],
        ['Gm', [0,69,3], [1,62,0], [1.5,65,1], [2,67,2]],
        ['A7', [0,64,1,2]]
    ];
    const storms = [...windmill, ...windmill.slice(0,6),
        ['Gm', [0,67,0], [1,69,1], [2,70,2]], ['A7', [0,69,1], [1,64,0], [2,73,2]],
        windmill[0], windmill[1], ['A7', [0,76,3], [1,73,2], [2,69,1]], ['Dm', [0,74,3,2]]
    ];

    const healing = [
        ['Dmaj', [0,74,1], [.5,69,0], [1,74,1], [1.5,81,3,1], [3,79,2], [3.5,78,1]],
        ['Amaj', [0,76,2,1.5], [2,73,1,1.5]],
        ['Amaj', [0,73,1], [.5,69,0], [1,73,1], [1.5,78,3,1], [3,76,2], [3.5,73,1]],
        ['Dmaj', [0,74,1], [1,78,2], [2,81,3,1.5]]
    ];
    const pokemon = [...healing,
        ['Gmaj', [0,79,2], [.5,78,1], [1,79,2], [2,83,3], [3,79,2]],
        ['Dmaj', [0,78,1], [.5,76,0], [1,78,1], [2,81,3], [3,78,1]],
        ['Em', [0,76,2], [.5,74,1], [1,76,2], [2,79,3], [3,76,2]],
        ['A7', [0,73,1], [1,69,0], [2,76,3,1.5]],
        ...healing,
        ['Gmaj', [0,83,3], [1,81,2], [2,79,1], [3,78,0]],
        ['Dmaj', [0,81,3], [1,78,2], [2,74,1], [3,69,0]],
        ['A7', [0,76,2], [1,73,1], [2,69,0], [3,73,1]], ['Dmaj', [0,74,2,2]]
    ];
    const snowfall = [
        ['Em', [0,69,0], [1,71,1], [3,66,0]], ['Gmaj9', [0,62,0], [1,64,1], [2,66,1]],
        ['F#m/A', [0,69,1], [2,64,0]], ['A/D', [0,62,0], [2,69,1]]
    ];
    const sweden = [...snowfall,
        ['Em', [0,69,0], [1,71,1], [3,66,0]], ['Gmaj9', [0,62,0], [1,64,0], [2,66,1], [3,69,1]],
        ['F#m/A', [0,73,1], [1,71,0], [2,69,0]], ['A/D', [0,64,0], [2,66,1]],
        ...snowfall.slice(0,3), ['D', [0,62,0]]
    ];

    const tetrisA = [
        ['E7', [0,76,3], [1,71,0], [1.5,72,1], [2,74,2], [3,72,1], [3.5,71,0]],
        ['Am', [0,69,0], [1,69,0], [1.5,72,1], [2,76,3], [3,74,2], [3.5,72,1]],
        ['E7', [0,71,0,1], [1.5,72,1], [2,74,2], [3,76,3]],
        ['Am', [0,72,2], [1,69,0], [2,69,0,1]]
    ];
    const tetrisB = [
        ['Dm', [.5,74,0], [1.5,77,1], [2,81,3], [3,79,2], [3.5,77,1]],
        ['Am', [0,76,2,1], [1.5,72,0], [2,76,2], [3,74,1], [3.5,72,0]],
        ['E7', [0,71,0], [1,71,0], [1.5,72,1], [2,74,2], [3,76,3]],
        ['Am', [0,72,1], [1,69,0], [2,69,0,1.5]]
    ];
    const tetris = [...tetrisA, ...tetrisB,
        ['Am', [0,76,3,1.5], [2,72,1,1.5]], ['E7', [0,74,2,1.5], [2,71,0,1.5]],
        ['Am', [0,72,1,1.5], [2,69,0,1.5]], ['E7', [0,68,0], [1,71,1], [2,76,3,1.5]],
        ...tetrisA, ...tetrisB.slice(0,3), ['Am', [0,72,1], [1,69,0], [2,69,0,1.5], [2,81,3,1.5]]
    ];

    const joyOpening = [
        ['Dmaj', [0,66,0], [1,66,0], [2,67,1], [3,69,1]],
        ['A7', [0,69,1], [1,67,1], [2,66,0], [3,64,0]],
        ['Dmaj', [0,62,0], [1,62,0], [2,64,1], [3,66,1]]
    ];
    const joyEnding = ['Dmaj', [0,64,1], [1,62,0], [2,62,0]];
    const joy = [...joyOpening, ['Amaj', [0,66,1], [1,64,0], [2,64,0]],
        ...joyOpening, joyEnding,
        ['Amaj', [0,64,1], [1,64,1], [2,66,1], [3,62,0]],
        ['Dmaj', [0,64,0], [1,66,1], [2,67,1], [3,66,0]],
        ['Gmaj', [0,62,0], [1,64,0], [2,66,1], [3,67,1]],
        ['A7', [0,66,1], [1,64,1], [2,62,0], [3,57,0]],
        ...joyOpening, joyEnding
    ];
    const canon = [
        ['Dmaj', [0,78,1]], ['Amaj', [0,76,0]], ['Bm', [0,74,1]], ['F#m', [0,73,0]],
        ['Gmaj', [0,71,1]], ['Dmaj', [0,69,0]], ['Gmaj', [0,71,0]], ['Amaj', [0,73,1]],
        ['Dmaj', [0,74,1], [1,73,0]], ['Amaj', [0,71,1], [1,69,0]],
        ['Bm', [0,67,1], [1,66,0]], ['F#m', [0,67,0], [1,64,1]],
        ['Gmaj', [0,66,0], [1,69,1]], ['Dmaj', [0,74,1], [1,73,0]],
        ['Gmaj', [0,71,0], [1,74,1]], ['Amaj', [0,73,0], [1,76,1]],
        ['Dmaj', [0,78,1], [1,81,1]], ['Amaj', [0,76,0], [1,73,0]],
        ['Bm', [0,74,1], [1,78,1]], ['F#m', [0,73,0], [1,69,0]],
        ['Gmaj', [0,71,0], [1,74,1]], ['Dmaj', [0,69,0], [1,66,0]],
        ['Gmaj', [0,67,0], [1,71,1]], ['A7', [0,69,0], [1,73,1]], ['Dmaj', [0,74,1]]
    ];
    const ragTurn = [
        ['Cmaj', [0,62,0], [.5,63,1], [1,64,2], [1.5,72,3], [2.5,64,2], [3,72,3]],
        ['Cmaj', [0,64,2], [.5,72,3,1], [2,72,3], [2.5,74,2], [3,75,1], [3.5,76,3]]
    ];
    const entertainer = [...ragTurn,
        ['Cmaj', [0,72,0], [.5,74,1], [1,76,3], [2,71,0], [3,74,2]],
        ['G7', [0,72,1,1.5], [2,67,0], [2.5,69,1], [3,71,2]],
        ...ragTurn,
        ['F6', [0,81,3], [1,79,2], [1.5,78,1], [2,81,3], [3,72,0]],
        ['G7', [0,76,3], [.5,74,2], [1,72,1], [2,69,0], [3,74,2]],
        ...ragTurn,
        ['Cmaj', [0,72,0], [.5,74,1], [1,76,3], [2,71,0], [3,74,2]],
        ['C7', [0,72,1,1.5], [2,67,0], [2.5,72,1], [3,74,2], [3.5,76,3]],
        ['F6', [0,77,2], [1,81,3], [2,76,1], [3,79,2]],
        ['Cmaj', [0,72,0], [1,76,2], [2,67,0], [3,72,2]],
        ['G7', [0,71,1], [.5,72,2], [1,74,3], [2,67,0], [2.5,69,1], [3,71,2]],
        ['Cmaj', [0,60,0,2], [0,72,3,2]]
    ];

    function bounce({bass, chord}) {
        bass(0, 0, .5); chord(.5, .26); chord(1.5, .32);
        bass(2, 7, .45); chord(2.75, .25); chord(3.5, .25);
    }
    function fanfare({bass, tone, chord}) {
        bass(0, 0, 1.35); tone(0, 1, 1.35); tone(1.5, 1, .38);
        chord(2, .6); tone(2.75, 1, .23); bass(3, 0, .36); chord(3.5, .32);
    }
    function snowfallChords({bass, tone}) {
        bass(0, 0, 3.8);
        for (const beat of [0,2]) {
            tone(beat, 0, 1.9); tone(beat + .08, 1, 1.85); tone(beat + .16, 2, 1.7);
        }
    }
    function canonBass({bass, tone}) {
        bass(0, 0, 1.9);
        tone(.5, 0, 1.3); tone(1, 1, .9); tone(1.5, 2, .55);
    }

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
    function arrange({title, collection = 'originals', composer, source, level, description, bpm, meter, bars, midBarHarmonies, accompany = lounge}) {
        const beat = 60000 / bpm, notes = [], backing = [];
        bars.forEach(([harmony, ...lead], bar) => {
            const start = bar * meter;
            // Map arrangements may change harmony inside a bar; other scores keep their original voicing.
            const nextHarmony = midBarHarmonies?.[bar];
            const voicing = at => chords[nextHarmony && at >= meter / 2 ? nextHarmony : harmony];
            for (const [offset, pitch, lane, hold = 0] of lead) {
                notes.push({at: (start + offset) * beat, pitch, lane, hold: hold * beat});
            }
            function sound(offset, pitch, length, voice) {
                backing.push({at: (start + offset) * beat, pitch, duration: length * beat, voice});
            }
            const bass = (at, interval = 0, length = .95) => sound(at, voicing(at)[0] + interval, length, 'bass');
            const tone = (at, key, length) => sound(at, voicing(at)[key + 1], length, 'chord');
            const chord = (at, length = .62) => {
                const pitches = voicing(at).slice(1);
                pitches.forEach((pitch, i) => sound(at + i * .027, pitch, length, 'chord'));
            };
            const brush = at => sound(at, 0, .13, 'brush');
            if (bar === bars.length - 1) {
                bass(0, 0, 2);
                chord(0, 2.4);
            } else accompany({meter, bass, tone, chord, brush});
        });
        backing.sort((a,b) => a.at - b.at);
        return {title, collection, composer, source, level, description, bpm, meter, beat, ...timing[level], notes, backing,
            duration: bars.length * meter * beat, countIn: 2 * meter * beat};
    }

    // Original Nexus Grand arrangement, transcribed from the approved Avondlicht prototype.
    function avondlicht() {
        const tempo = 90, meter = 4, beat = 60000 / tempo;
        // [beat within measure, keyboard lane, MIDI pitch, optional hold in beats]
        const chart = [
            [[0,0,62],[0.5,1,65],[1,2,69,1.05],[2.5,0,62],[2.5,2,69]],
            [[0,1,65],[0.5,3,72],[1,2,69,1],[2.5,0,62]],
            [[0,2,69],[0.5,3,72],[1,1,74,1.15],[2.75,1,65],[2.75,3,72]],
            [[0,2,69],[0.5,1,65],[1,0,62,1.45]],
            [[0,0,62],[0.5,1,65],[1,2,69],[1.5,3,72],[2,2,74,0.75],[3.25,1,72]],
            [[0,0,69],[0.5,1,72],[1,2,77,0.75],[2,1,76],[2.5,0,74],[3,2,72]],
            [[0,0,70],[0.5,1,74],[1,2,77],[1.5,3,81],[2,2,79,1],[3.5,1,77]],
            [[0,0,76],[0.5,1,72],[1,2,67],[1.5,1,72],[2,0,69],[2,3,76],[3,2,72]],
            [[0,0,65],[0.5,1,69],[1,2,74,0.75],[2,3,77],[2.5,2,76],[3,1,74]],
            [[0,0,72],[0.5,1,70],[1,2,69],[1.5,1,65],[2,0,64,1.25]],
            [[0,0,65],[0.75,1,69],[1.5,2,72,1.25],[3.25,3,76]],
            [[0,2,77],[0.75,1,76],[1.5,0,72,1.65]],
            [[0,0,67],[0.75,1,70],[1.5,2,74,1.25],[3.25,3,77]],
            [[0,2,76],[0.75,1,74],[1.5,0,69,0.9],[3,3,73]],
            [[0,0,74],[0.5,1,73],[1,2,74],[1.5,3,77],[2,2,81],[2.5,1,79],[3,2,77]],
            [[0,0,76],[0.5,1,74],[1,2,73],[1.5,3,69],[2,1,64],[2,3,73,1.35]],
            [[0,0,62],[0.5,1,65],[1,2,69,1.05],[2.5,0,62],[2.5,2,74]],
            [[0,1,65],[0.5,3,72],[1,2,77,0.85],[2.5,1,76],[3,0,72]],
            [[0,2,74],[0.5,3,77],[1,2,82,0.75],[2,1,81],[2.5,0,79],[3,2,77]],
            [[0,3,76],[0.5,2,72],[1,1,67],[1.5,2,72],[2,0,65],[2,3,76],[3,1,72]],
            [[0,0,62],[0.5,1,65],[1,2,69],[1.5,3,74],[2,2,77],[2.5,1,76],[2.75,0,74],[3,1,77],[3.5,2,74]],
            [[0,3,72],[0.5,2,69],[1,1,65],[1.5,2,69],[2,0,64],[2,3,73,1.3],[2.5,1,76],[3,2,74],[3.5,1,73]],
            [[0,0,74],[0.5,1,72],[1,2,69,1.45],[1,3,77,1.15],[1.5,0,76],[2,1,72],[2.75,0,69],[3.25,1,65]],
            [[0,0,64],[0.5,1,65],[1,2,69],[1.75,0,62,1.65],[1.75,3,74,1.65]],
        ];
        const harmony = 'dm bb gm dm dm f bb c dm gm f c gm a dm a dm f bb c dm a dm dmEnd'.split(' ');
        const voicings = {"dm":[38,50,53,57,64],"bb":[34,46,53,57,62],"gm":[43,55,58,62,65],"am":[45,52,55,60,64],"a":[33,45,52,55,61],"f":[41,53,57,60,67],"c":[36,48,55,60,64],"dmEnd":[38,50,53,57,62]};
        const notes = chart.flatMap((bar, measure) => bar.map(([at, lane, pitch, hold = 0]) =>
            ({at: (measure * meter + at) * beat, pitch, lane, hold: hold * beat})));
        const backing = [];
        for (const [measure, chord] of harmony.entries()) {
            const [root, ...notes] = voicings[chord];
            const contrast = measure >= 10 && measure < 14;
            const flowing = (measure >= 4 && measure < 10) || (measure >= 16 && measure < 22);
            const pattern = contrast ? [0, 1, 3, 2] : [0, 2, 1, 3];
            const last = measure === harmony.length - 1;
            for (let part = 0; part < meter; part++) {
                // In the last measure there is no arpeggio after the final D-minor chord.
                if (last && part === 3) break;
                const at = (measure * meter + part) * beat;
                backing.push({at, pitch: notes[pattern[part]], voice: 'chord', duration: 430});
                if (flowing && part < 3) backing.push({at: at + .5 * beat, pitch: notes[(pattern[part] + 1) % 4], voice: 'chord', duration: 160});
                if (last && part === 2) {
                    for (const pitch of notes) backing.push({at, pitch, voice: 'chord', duration: 820});
                }
                // Follow the approved listen-through; the playable prototype's reactive mix is separate.
                if (measure > 0 && (part === 0 || part === 2)) {
                    backing.push({at, pitch: root + (part === 2 && !last ? 7 : 0), voice: 'bass', duration: contrast ? 850 : 460});
                }
            }
        }
        backing.sort((a, b) => a.at - b.at);
        return {title: 'Avondlicht', collection: 'originals', level: 'Intermediate', bpm: tempo,
            meter, beat, ...timing.Intermediate, notes, backing, duration: chart.length * meter * beat, countIn: 2 * meter * beat,
            description: 'A D-minor motif grows into quick runs and chords, then closes on two long Ds.'};
    }

    // First 32 bars of the Looporia village melody (oavillage.mp3), with a held D cadence.
    const looporiaVillageBars = [
        ['Amaj', [0,62,1,.85], [1,64,1], [1.5,66,2,1.3]],
        ['Dmaj', [.5,64,1], [1,62,1], [1.5,69,2,1.35]],
        ['Dmaj', [1,66,2], [1.5,71,3,1.35]],
        ['Gmaj', [.5,69,2], [1,67,2], [1.5,69,2,1.3]],
        ['Dmaj', [1,62,1], [1.5,71,3,1.35]],
        ['Gmaj', [.5,69,2], [1,67,2], [1.5,66,2,1.35]],
        ['Dmaj', [0,62,1,1.35], [1.5,59,0,.8], [2.5,55,0]],
        ['Gmaj', [0,59,0], [.5,61,1], [1,62,1], [1.5,64,1,1.35]],
        ['Amaj', [0,62,1,.85], [1,64,1], [1.5,66,2,1.3]],
        ['Dmaj', [.5,64,1], [1,62,1], [1.5,69,2,1.35]],
        ['Dmaj', [1,66,2], [1.5,71,3,1.35]],
        ['Gmaj', [.5,73,3], [1,74,3], [1.5,69,2,1.35]],
        ['Dmaj', [1,62,1], [1.5,71,3,1.35]],
        ['Gmaj', [.5,73,3], [1,74,3], [1.5,78,3,1.35]],
        ['Dmaj', [0,74,3,1.35], [1.5,71,3,.8], [2.5,67,2]],
        ['Gmaj', [0,71,3], [.5,73,3], [1,74,3], [1.5,76,3,1.35]],

        ['Amaj', [0,78,3,.85], [1,79,3], [1.5,78,3,1.3]],
        ['Bm', [.5,76,3], [1,74,3], [1.5,76,3,1.35]],
        ['Amaj', [0,73,3,1.35], [1.5,74,3,1.35]],
        ['Gmaj', [.5,73,3], [1,71,3], [1.5,73,3,1.3]],
        ['Dmaj', [0,69,2,1.35], [1.5,67,2,1.25]],
        ['Gmaj', [.5,69,2], [1,67,2], [1.5,69,2,1.35]],
        ['Dmaj', [0,62,1,1.35], [1.5,67,2,1.35]],
        ['Gmaj', [0,67,2], [.5,66,2], [1,69,2], [1.5,64,1,1.35]],
        ['Amaj', [0,62,1,.85], [1,64,1], [1.5,66,2,1.3]],
        ['Dmaj', [.5,64,1], [1,62,1], [1.5,69,2,1.35]],
        ['Dmaj', [1,66,2], [1.5,71,3,1.35]],
        ['Gmaj', [.5,69,2], [1,67,2], [1.5,69,2,1.3]],
        ['Dmaj', [1,62,1], [1.5,71,3,1.35]],
        ['Gmaj', [.5,69,2], [1,67,2], [1.5,66,2,1.35]],
        ['Dmaj', [0,62,1,1.35], [1.5,59,0,.8], [2.5,55,0]],
        ['Gmaj', [0,59,0], [.5,61,1], [1,62,1], [1.5,64,1,1.35]],
        ['Dmaj', [0,62,1,2.4]]
    ];
    // Where the bass changes on the fourth eighth, use this second harmony.
    // These are derived supporting voicings, not a note-for-note backing transcription.
    const looporiaVillageSecondHarmony = [
        'Dmaj','Dmaj','Gmaj','Dmaj','Gmaj','Dmaj','Gmaj','Amaj',
        'Dmaj','Dmaj','Gmaj','Dmaj','Gmaj','Dmaj','Gmaj','Amaj',
        'Bm','Amaj','Gmaj','Dmaj','Gmaj','Dmaj','Gmaj','Amaj',
        'Dmaj','Dmaj','Gmaj','Dmaj','Gmaj','Dmaj','Gmaj','Amaj'
    ];

    // Four-measure hook and later upper accents from the original ROBITSMAIN1.mp3 at 109 BPM.
    const cyberCityTheme = [
        ['Fmaj7', [0,53,0], [.25,57,1], [.5,60,2], [.75,64,3], [1.5,71,2,.8], [2.5,72,3,.75]],
        ['G7', [0,55,0], [.25,59,1], [.5,62,2], [.75,65,3], [1.5,71,2,.8], [2.5,74,3,.75], [3.5,76,1]],
        ['Em/E', [0,52,0], [.25,55,1], [.5,59,2], [.75,64,3], [1.5,67,2,.8], [2.5,71,3,.75], [3.5,72,1]],
        ['Am', [0,57,0], [.25,60,1], [.5,64,2], [.75,67,3], [1.5,74,2,.8], [2.5,76,3,.75], [3.5,69,1,.45]]
    ];

    const cyberCityBars = Array.from({length: 24}, (_, index) => {
        const [chord, ...lead] = cyberCityTheme[index % 4];
        const accents = [];
        if (index >= 8) {
            if (index % 4 === 0) accents.push([0,84,3]);
            if (index % 4 === 1) accents.push([3.5,83,3]);
            if (index % 4 === 2) accents.push([0,84,3], [1.5,83,3]);
            if (index % 4 === 3 && index < 23) accents.push([3.5,83,3]);
        }
        return [chord, ...lead.concat(accents).sort((a,b) => a[0] - b[0] || a[2] - b[2])];
    });

    function cyberCityAccompaniment({bass, chord}) {
        bass(0, 0, 1.45);
        chord(.93, .8);
        chord(2.7, .45);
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
        arrange({title: 'Una Mattina', collection: 'classics', composer: 'Ludovico Einaudi', source: 'Intouchables',
            level: 'Easy', bpm: 72, meter: 4, bars: mattina, accompany: morning,
            description: 'Play the top notes of the repeating piano figure on two keys.'}),
        arrange({title: 'Gymnopédie No. 1', collection: 'classics', composer: 'Erik Satie', source: 'Satie',
            level: 'Easy', bpm: 64, meter: 3, bars: gymnopedie, accompany: slowWaltz,
            description: 'Two keys, a slow waltz and plenty of space between phrases.'}),
        arrange({title: 'Comptine d’un autre été', collection: 'classics', composer: 'Yann Tiersen', source: 'Amélie',
            level: 'Intermediate', bpm: 78, meter: 4, bars: comptine, accompany: ostinato,
            description: 'Play the little turns above a steady left hand. Hold the long tails.'}),
        arrange({title: 'Für Elise', collection: 'classics', composer: 'Ludwig van Beethoven', source: 'Beethoven',
            level: 'Intermediate', bpm: 80, meter: 3, bars: elise, accompany: bagatelle,
            description: 'Wait for the high E, then rock between two notes to start the theme.'}),
        arrange({title: 'Turkish March', collection: 'classics', composer: 'Wolfgang Amadeus Mozart', source: 'Mozart',
            level: 'Advanced', bpm: 94, meter: 4, bars: turkishMarch, accompany: march,
            description: 'Start with the short turns, then follow the run up the keyboard.'}),
        arrange({title: 'Super Mario Bros.', collection: 'games', composer: 'Koji Kondo', source: 'Ground Theme',
            level: 'Intermediate', bpm: 104, meter: 4, bars: mario, accompany: bounce,
            description: 'Play two short Es, leave a gap, then hit the third.'}),
        arrange({title: 'The Legend of Zelda', collection: 'games', composer: 'Koji Kondo', source: 'Overworld',
            level: 'Intermediate', bpm: 92, meter: 4, bars: zelda, accompany: fanfare,
            description: 'Hold the opening B♭, then climb with the marching bass.'}),
        arrange({title: 'Zelda’s Lullaby', collection: 'games', composer: 'Koji Kondo', source: 'Ocarina of Time',
            level: 'Easy', bpm: 68, meter: 3, bars: lullaby, accompany: arpeggio,
            description: 'Two keys trace the three-note call. Let the last note ring.'}),
        arrange({title: 'Sweden', collection: 'games', composer: 'C418', source: 'Minecraft',
            level: 'Easy', bpm: 66, meter: 4, bars: sweden, accompany: snowfallChords,
            description: 'Play a quiet melody on two keys above slowly rolling chords.'}),
        arrange({title: 'Pokémon Center', collection: 'games', composer: 'Junichi Masuda', source: 'Red & Blue',
            level: 'Intermediate', bpm: 96, meter: 4, bars: pokemon, accompany: march,
            description: 'Leap up to A and hold it before the two quick steps down.'}),
        arrange({title: 'Song of Storms', collection: 'games', composer: 'Koji Kondo', source: 'Ocarina of Time',
            level: 'Intermediate', bpm: 96, meter: 3, bars: storms, accompany: lounge,
            description: 'Play two quick notes, then hold the high D over the waltz.'}),
        arrange({title: 'Tetris Theme', collection: 'games', composer: 'Traditional', source: 'Korobeiniki',
            level: 'Advanced', bpm: 108, meter: 4, bars: tetris, accompany: march,
            description: 'Follow the quick steps down and finish on two As together.'}),
        arrange({title: 'Canon in D', collection: 'classics', composer: 'Johann Pachelbel', source: 'Pachelbel',
            level: 'Easy', bpm: 72, meter: 2, bars: canon, accompany: canonBass,
            description: 'Start with one note per bar, then play two over the same bass.'}),
        arrange({title: 'Ode to Joy', collection: 'classics', composer: 'Ludwig van Beethoven', source: 'Beethoven',
            level: 'Easy', bpm: 74, meter: 4, bars: joy, accompany: march,
            description: 'Use two keys for the familiar tune from the Ninth Symphony.'}),
        arrange({title: 'The Entertainer', collection: 'classics', composer: 'Scott Joplin', source: 'Joplin',
            level: 'Advanced', bpm: 100, meter: 4, bars: entertainer, accompany: march,
            description: 'Bounce between E and high C against the steady left hand.'}),
        avondlicht(),
        arrange({title: 'Looporia Village', collection: 'worlds', source: 'Looporia',
            level: 'Intermediate', bpm: 100, meter: 3, bars: looporiaVillageBars,
            midBarHarmonies: looporiaVillageSecondHarmony, accompany: arpeggio,
            description: 'The village theme: a light three-beat melody that climbs and settles back into D.'}),
        arrange({title: 'Cyber City', collection: 'worlds', source: 'Cyber City',
            level: 'Advanced', bpm: 109, meter: 4, bars: cyberCityBars, accompany: cyberCityAccompaniment,
            description: 'Climb the original Cyber City arpeggios, then catch the high answering chords.'})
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
    // Song indices are append-only socket IDs. Bump the relevant board version if its chart or scoring changes.
    const scoreBoard = index => 'piano.song-' + index + '-v1';
    return {songs, pitchName, Keys, scoreBoard, minPitch: 36, maxPitch: 95};
}));
