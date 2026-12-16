// Scene discovery must not load quest definitions during world registration.
const {isLocalPlaytest} = require('./localplaytest');
const tile = {x: 39, y: 752};

function enabled(world, hasGrant) {
    if (process.env.NODE_ENV === 'production') return world === 'world_burrwood' && hasGrant === true;
    return world === 'world_burrwood' && isLocalPlaytest() && process.env.LOOPERLANDS_BIND_ADDRESS === '127.0.0.1' &&
        process.env.WOODLAND_PHOTO_WALL_ENABLED === '1';
}

function inRoom(player, house) {
    const room = house.room(tile.x, tile.y);
    return !!room && house.room(player.x, player.y) === room;
}

module.exports = {tile, enabled, inRoom};
