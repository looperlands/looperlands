const {contains} = require('../../shared/js/gameplayzones');
const {games} = require('../../shared/js/midway');
const {midwayStations} = require('../worlds/duckville.json');

module.exports = function addMidwayStations(map, mapId) {
    if (mapId !== 'duckville') return map;

    const triggers = [...map.triggers];
    const blocked = new Set([...map.collisions, ...(map.blocking || [])]);
    for (const {id, x, y, minigame} of midwayStations) {
        if (!Number.isSafeInteger(id) || id < 1 || !Object.hasOwn(games, minigame)) {
            throw new Error('Duckville midway station must have a positive trigger ID and a known game');
        }
        if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 1 || y < 2 ||
            x >= map.width || y >= map.height || blocked.has(y * map.width + x)) {
            throw new Error('Duckville midway station ' + id + ' must have a walkable entrance');
        }
        if (triggers.some(trigger => trigger.id === id || contains(trigger, x, y))) {
            throw new Error('Duckville midway station ' + id + ' conflicts with another trigger');
        }
        if (map.doors.some(door => door.x === x && door.y === y)) {
            throw new Error('Duckville midway station ' + id + ' overlaps a door');
        }

        const {name} = games[minigame];
        triggers.push({id, x, y, w: 1, h: 1, objectId: id, name, minigame, promptAnchor: (x + .5) + ',' + (y - 1.5)});
    }
    return {...map, triggers};
};
