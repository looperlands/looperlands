const {contains} = require('../../shared/js/gameplayzones');
const {PINBALL_TABLES} = require('../../client/js/pinball-tables');
const duckville = require('../worlds/duckville.json');

module.exports = function addPinballCabinets(map, mapId) {
    if (mapId !== 'duckville') return map;

    const triggers = [...map.triggers];
    const blocked = new Set([...map.collisions, ...(map.blocking || [])]);
    for (const {id, x, y, minigame} of duckville.pinballCabinets || []) {
        if (!Number.isSafeInteger(id) || id < 1 || !Object.hasOwn(PINBALL_TABLES, minigame)) {
            throw new Error('Duckville pinball cabinet must have a positive trigger ID and a known table');
        }
        if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 1 || y < 2 ||
            x >= map.width || y >= map.height || blocked.has(y * map.width + x)) {
            throw new Error('Duckville pinball cabinet ' + id + ' must have a walkable entrance');
        }
        if (triggers.some(trigger => trigger.id === id || contains(trigger, x, y))) {
            throw new Error('Duckville pinball cabinet ' + id + ' conflicts with another trigger');
        }

        const {name} = PINBALL_TABLES[minigame];
        triggers.push({id, x, y, w: 1, h: 1, objectId: id, name, minigame, promptAnchor: (x + .5) + ',' + (y - 1.5)});
    }
    return {...map, triggers};
};
