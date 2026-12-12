// Share the authored scene IDs between gameplay, the local launcher and the in-game switcher.
(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define(factory);
})(function () {
    return {
        'enchanted-forest': {
            label: 'Enchanted Forest', sceneId: 628, x: 42, y: 166, timeOfDay: '07:00',
            effects: {rays: 'Sun shafts', foliage: 'Reactive foliage', fireflies: 'Fireflies'}
        },
        'crystal-beach': {
            label: 'Crystal Beach', sceneId: 627, x: 49, y: 298, timeOfDay: '12:00',
            effects: {tide: 'Surf', refraction: 'Refraction', reflections: 'Reflections', fish: 'Fish', wakes: 'Wakes', autoSkip: 'Idle skips'}
        },
        'lava-falls': {
            label: 'Lava Falls', sceneId: 631, x: 71, y: 7, timeOfDay: '22:00',
            effects: {heat: 'Heat haze', currents: 'Molten currents', embers: 'Embers'}
        },
        'stormy-town': {
            label: 'Stormy Town', sceneId: 624, x: 70, y: 222, timeOfDay: '22:00',
            effects: {rain: 'Rain', puddles: 'Puddles', lightning: 'Lightning', windows: 'Warm windows'}
        }
    };
});
