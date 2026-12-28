// The local session launcher and in-game viewpoint picker share the same spawn points.
(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define(factory);
})(function () {
    return {
        grove: {label: 'Sundew Mere · Glade', x: 90, y: 514},
        sundew: {label: 'Sundew Mere · Pier', x: 83, y: 548},
        meadow: {label: 'Stump Square · Riverbank', x: 72, y: 128},
        heron: {label: 'The Heron Steps', x: 130, y: 34},
        dam: {label: 'Toothmark Dam', x: 29, y: 120}
    };
});
