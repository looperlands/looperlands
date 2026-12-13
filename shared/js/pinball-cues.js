(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
})(function () {
    const cues = new Set(['launch', 'flipper', 'flip-hit', 'sling', 'bumper', 'target', 'save', 'drain']);
    const interval = 150;
    const validCue = (type, note) => cues.has(type) && Number.isInteger(note) && note >= 0 && note < 5;

    // Bound each cabinet to four independent streams so a launch cannot hide
    // the next bumper or manual flipper, and repeated hits still coalesce.
    const cueGroup = type => ['flipper', 'flip-hit', 'bumper'].includes(type) ? type : 'other';

    return {interval, validCue, cueGroup};
});
