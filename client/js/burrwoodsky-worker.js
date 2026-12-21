// The renderer and the shutter judge use the same landmarks and world clock.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else if (typeof define === 'function' && define.amd) define([], factory);
    else root.BurrwoodSky = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    // x,y mark the subject. stand is a public tile for the Journal trail,
    // not a requirement to stand on a particular square for the shot.
    const prep = (x, y, label) => ({x, y, label});
    const scene = (id, x, y, sx, sy, condition, preps = []) => ({id, x, y, stand: {x: sx, y: sy}, condition, preps});
    const scenes = [
        scene('balloon', 106, 111, 106, 116),
        scene('dam', 23, 117, 27, 119),
        scene('crown', 144, 233, 144, 236),
        scene('falls', 132, 537, 132, 542),
        scene('glider', 38, 541, 38, 545, 'sunrise'),
        scene('inn', 133, 111, 133, 114, 'rain'),
        scene('bridge', 83, 69, 84, 69, 'snow'),
        scene('telescope', 20, 233, 21, 236, 'moonlight'),
        scene('conker', 75, 38, 72, 39),
        scene('friends', 93, 124, 92, 121),
        scene('tea', 84, 546, 84, 548),
        scene('market', 70, 119, 70, 121),
        scene('dive', 133, 123, 133, 121, 'sunrise', [
            prep(133, 121, 'Scatter crumbs for the fish')
        ]),
        scene('frogs', 102, 86, 102, 84, 'rain', [
            prep(99, 85, 'Set the low reed'), prep(102, 85, 'Set the middle reed'), prep(105, 84, 'Set the high reed')
        ]),
        scene('kites', 81, 175, 81, 178, 'snow', [
            prep(77, 176, 'Patch the first letter kite'), prep(81, 177, 'Tie the second kite'), prep(85, 176, 'Mend the third kite')
        ]),
        scene('blue', 44, 54, 44, 56, 'moonlight', [
            prep(38, 52, 'Gather nectar'), prep(41, 54, 'Wake the west flower'),
            prep(47, 53, 'Wake the east flower'), prep(44, 54, 'Wake the middle flower')
        ])
    ];
    function pose(id, worldTime, prepared, conditions) {
        const scene = scenes.find(row => row.id === id);
        const phase = ((worldTime % 10000) + 10000) % 10000 / 10000;
        const timed = scene.preps.length > 0 || id === 'friends';
        const ready = (!scene.condition || conditions[scene.condition]) &&
            (!scene.preps.length || prepared === scene.preps.length) && (!timed || phase >= .4 && phase < .65);
        return {phase, ready};
    }
    // Native-pixel framing for the shutter and tracing paper. Offsets are
    // from the centre of the subject tile to the centre of the sketch.
    const box = (x, y, width, height) => ({x, y, width, height});
    const boxes = {
        balloon: box(0, 6, 100, 124), dam: box(0, -26, 126, 106),
        crown: box(0, 10, 112, 62), falls: box(-6, -29, 152, 94),
        glider: box(0, -26, 174, 108), inn: box(0, -16, 136, 96),
        bridge: box(-16, -18, 74, 84), telescope: box(7, -12, 88, 100),
        conker: box(-11, -4, 48, 34), friends: box(0, -13, 30, 38),
        tea: box(0, -4, 88, 46), market: box(0, -4, 108, 46),
        dive: box(0, -11, 60, 38), frogs: box(0, 22, 78, 30),
        kites: box(-8, -14, 90, 58), blue: box(0, -14, 44, 40)
    };
    return {id: 'BURR_SKY_PIECES', title: 'The Sky in Pieces', scenes, boxes, pose, focusRange: 5};
});
