const {placements} = require('../../tools/tiles/burrwood.json');
const passages = [
    {id: 'stars', scene: 959, entrance: 'lookBookcase', exit: 'leaveStarRoom', arrival: {x: 121, y: 495}, private: true},
    {id: 'inn', scene: 960, entrance: 'lookCoatPeg', exit: 'leaveInnRoom', arrival: {x: 164, y: 495}}
];
const tile = action => placements.find(p => p.action === action);
const near = (player, point) => Math.max(Math.abs(player.x - point.x), Math.abs(player.y - point.y)) <= 1;
const at = (point, x, y) => point.x === x && point.y === y;

// These are personal crossings. Neither moving a shelf nor saving a discovery
// creates a public map door for the other players in the room.
class Passages {
    constructor(map) {
        this.rooms = passages.map(route => ({route, bounds: map.getSceneAt?.(route.arrival.x, route.arrival.y)}))
            .filter(({route, bounds}) => bounds?.id === route.scene);
        this.grants = new WeakMap();
    }

    room(x, y) {
        return this.rooms.find(({bounds: s}) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h)?.route;
    }

    enter(player, route) {
        if (this.room(route.arrival.x, route.arrival.y) !== route || !near(player, tile(route.entrance))) return;
        this.grants.set(player, {route, until: Date.now() + 10000});
        return route.arrival;
    }

    leave(player, route) {
        if (this.room(player.x, player.y) !== route || !near(player, tile(route.exit))) return;
        const {x, y} = tile(route.entrance);
        return {x, y};
    }

    crossing(player, x, y) {
        const grant = this.grants.get(player);
        this.grants.delete(player);
        const source = this.room(player.x, player.y);
        if (source) {
            const exit = this.leave(player, source);
            return !!exit && at(exit, x, y);
        }
        const target = this.room(x, y);
        if (!target) return;
        return grant?.route === target && grant.until >= Date.now() &&
            near(player, tile(target.entrance)) && at(target.arrival, x, y);
    }
}

module.exports = {passages, Passages, near};
