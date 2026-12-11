const {contains} = require('../../shared/js/gameplayzones');
const {chessChairs} = require('../worlds/duckville.json');

module.exports = function addChessChairs(map, mapId) {
    if (mapId !== 'duckville') return map;
    if (chessChairs.length !== 2) throw new Error('Nexus Chess needs exactly two chairs');
    const triggers = [...map.triggers];
    const blocked = new Set([...map.collisions, ...(map.blocking || [])]);
    for (const {id, x, y} of chessChairs) {
        if (![id, x, y].every(Number.isSafeInteger) || id < 1 || x < 0 || y < 0 || x >= map.width || y + 1 >= map.height) {
            throw new Error('Invalid Nexus Chess chair');
        }
        for (const row of [y, y + 1]) {
            if (blocked.has(row * map.width + x) || triggers.some(trigger => trigger.id === id || contains(trigger, x, row))) {
                throw new Error('Nexus Chess chair ' + id + ' is blocked or overlaps another trigger');
            }
        }
        triggers.push({id, x, y, w: 1, h: 2, objectId: id, name: 'Nexus Chess', minigame: 'chess', promptAnchor: '146,140'});
    }
    return {...map, triggers};
};
