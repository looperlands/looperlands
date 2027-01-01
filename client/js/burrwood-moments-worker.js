// Iris's notebook, the shutter and the game server share the same watch
// points and windows. Coordinates are public standing places, in tiles.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./worldtime-worker'));
    else if (typeof define === 'function' && define.amd) define(['worldtime-worker'],factory);
    else {
        if (!root.WorldTime) importScripts('worldtime-worker.js');
        root.BurrwoodMoments = factory(root.WorldTime);
    }
})(typeof self !== 'undefined' ? self : null, function (clock) {
    const site = (id,scene,x,y,photoName,label,windows,watchRequirement) => ({id,scene,x,y,photoName,label,windows,watchRequirement});
    const day = ['06:00-18:00'];
    const scenes = [
        site('stag',4,87,99,'A white stag','Stand back from the clearing north of Stump Square. Look for antlers at 06:20–06:40 or 17:20–17:40.',
            ['06:20-06:40','17:20-17:40']),
        site('dive',5,128,120,'A silver catch','Watch the river by the dock at Kingfisher Reach in daylight. Catch the blue bird flying off with its fish.',day),
        site('swift',7,85,184,'Above the kites','On the Sky Trail, stop north of the Kite Crossing stairs. Fit the passing flock in one daylight photo.',day),
        site('iris',8,154,186,'Violet wings','At Crown Post, watch the flowers east of the landing for an iris butterfly, 08:20–08:40.',
            ['08:20-08:40']),
        site('deep',11,41,387,'Under the mountain','Watch the western pool in The Siphon. Frame a large koi as it swims past. Any of the three pools counts.'),
        site('doe',12,144,396,'A quiet drink','Keep back from the east bank at Trout Run, 17:00–18:00. Wait for the doe to lower her head.',
            ['17:00-18:00']),
        site('koi',205,80,518,'Red crown','Look east from the north dock at Sundew Mere, 08:15–08:45. Photograph the longfin koi.',
            ['08:15-08:45']),
        site('ducks',206,118,552,'Last in line','Wait west of the lower pool at Seven Falls by day. Frame the mother duck and all three ducklings together.',day),
        site('hollow',1,42,17,'Firefly hollow','Visit the hollow log in northern Briarberry Covert on a snow-free night, 19:00–05:00. Catch the fireflies above it.',
            ['19:00-05:00'], 'Snow-free only')
    ];
    function ready(id,time) {
        const spot = scenes.find(row => row.id===id);
        return !!spot && Number.isFinite(time) && (!spot.windows || spot.windows.some(range=>clock.isInRange(time,range)));
    }
    return {id:'BURR_MOMENTS',title:'A Quiet Second',scenes,ready};
});
