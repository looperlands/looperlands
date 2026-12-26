const {contains} = require('../../shared/js/gameplayzones');

module.exports = function addHighPostTable(map, mapId) {
    if (mapId !== 'burrwood') return map;
    const table = { id: 92007, x: 16, y: 758, w: 5, h: 1, objectId: 92007,
        name: 'High Post', minigame: 'highpost' };
    const blocked = new Set([...map.collisions, ...(map.blocking || [])]);
    for (let x = table.x; x < table.x + table.w; x++) {
        if (blocked.has(table.y * map.width + x) ||
            map.triggers.some(trigger => trigger.id === table.id || contains(trigger, x, table.y))) {
            throw new Error('High Post card table approach is blocked or overlaps another trigger');
        }
    }
    return { ...map, triggers: [...map.triggers, table] };
};
