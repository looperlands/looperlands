const lane = require('./arcade/duckville-bowling.json');
const {contains} = require('../../shared/js/gameplayzones');

// Keep the Tiled lounge artwork intact. Its two approach tiles open one lane.
module.exports = function addBowlingLane(map) {
    const blocked = new Set([...map.collisions, ...(map.blocking || [])]);
    if (map.triggers.some(t => t.id === lane.id)) throw new Error('Bowling lane ID conflicts with another trigger');
    for (let y = lane.y; y < lane.y + lane.h; y++) {
        for (let x = lane.x; x < lane.x + lane.w; x++) {
            if (x < 0 || y < 0 || x >= map.width || y >= map.height || blocked.has(y * map.width + x)) {
                throw new Error('Bowling seats require a walkable approach');
            }
            if (map.triggers.some(t => contains(t,x,y))) throw new Error('Bowling approach conflicts with another trigger');
        }
    }
    return {...map, triggers:[{...lane}, ...map.triggers]};
};
