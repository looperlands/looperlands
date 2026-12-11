(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
})(function () {
    const cues = new Set(['launch', 'flip-hit', 'sling', 'bumper', 'target', 'save', 'drain']);
    const radius = 9;
    const interval = 150;
    const validCue = (type, note) => cues.has(type) && Number.isInteger(note) && note >= 0 && note < 5;

    return {radius, interval, validCue};
});
