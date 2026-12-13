(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    const instruments = [
        {name: 'Guitar', x: 75, y: 309, notes: [60,62,64,65,67,69,71,72]},
        {name: 'Bass', x: 78, y: 309, notes: [36,38,40,41,43,45,47,48]},
        {name: 'Drums', x: 81, y: 309, notes: [0,1,2,3,4,5,6,7]},
        {name: 'Keys', x: 84, y: 309, notes: [60,62,64,65,67,69,71,72]}
    ];
    const center = {x: 79.5, y: 309};
    function onStage(x, y) {
        return x >= 75 && x <= 85 && y >= 308 && y <= 310;
    }
    function inEarshot(x, y) {
        return Math.hypot(x - center.x, y - center.y) <= 18;
    }

    // Both the local player and the server resolve the same lane. Like Nexus Grand,
    // a slightly early or late press still sounds, without moving the chart.
    function hit(song, slot, key, elapsed) {
        if (!Number.isInteger(slot) || !instruments[slot] || !Number.isInteger(key) || key < 0) return null;
        if (!song) {
            const pitch = instruments[slot].notes[key];
            return pitch === undefined ? null : {pitches: [pitch], length: 460};
        }
        if (key >= 4 || !Number.isFinite(elapsed) || elapsed >= song.duration) return null;
        let nearest = null;
        for (const note of song.parts[slot]) {
            if (note.lane !== key) continue;
            if (!nearest || Math.abs(note.at - elapsed) < Math.abs(nearest.at - elapsed)) nearest = note;
            if (note.at >= elapsed) break;
        }
        return nearest;
    }

    return {mapId: 'taikotown', center, instruments, onStage, inEarshot, hit};
}));
