// Unit-cost, cardinal movement only. The client also supports diagonal movement,
// but a server NPC must stop at the exact tile (or an invited door's approach).
// Push in reverse order so a stack favours north, east, south, west on ties.
const directions = [[-1, 0], [0, 1], [1, 0], [0, -1]];
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const reached = (point, destination) => distance(point, destination) === 0 ||
    (destination.portal && destination.approach && distance(point, destination.approach) === 1);
const inside = (point, area, margin = 0) => !area || (point.x >= area.x - margin && point.y >= area.y - margin &&
    point.x < area.x + area.width + margin && point.y < area.y + area.height + margin);
const blocksMovement = entity => ['npc', 'player', 'mob', 'chest'].includes(entity.type);

function routeTo(node) {
    const route = [];
    for (; node.parent; node = node.parent) route.push({x: node.x, y: node.y});
    return route.reverse();
}

function findNpcPath(world, area, start, destination, limit = 2500) {
    const {map} = world;
    const target = (destination.portal && destination.approach) || destination;
    if (reached(start, destination) || !inside(destination, area)) return [];

    // Snapshot dynamic blockers for this search only. The next step is checked
    // again when the actor moves. Never let a nearby door become a shortcut.
    const index = p => (p.y - area.y) * area.width + p.x - area.x;
    const blocked = new Set();
    for (const entity of Object.values(world.entities)) {
        if (entity !== start && inside(entity, area) && blocksMovement(entity)) blocked.add(index(entity));
    }
    for (const door of Object.values(map.doors || {})) {
        if (inside(door, area) && (!destination.portal || distance(door, destination) !== 0)) blocked.add(index(door));
    }
    if (target === destination && (blocked.has(index(destination)) ||
        map.isOutOfBounds(destination.x, destination.y) || map.isColliding(destination.x, destination.y))) return [];

    // A* needs just two priority buckets here. A cardinal step costs one and
    // changes Manhattan distance by exactly one, so total cost stays flat or
    // rises by two. Prefer deeper paths within a tie and discard stale entries.
    const first = {x: start.x, y: start.y, cost: 0, parent: null};
    const best = new Map([[index(first), first]]);
    let current = [first], later = [];
    let expanded = 0;
    while (current.length && expanded < limit) {
        const node = current.pop();
        if (best.get(index(node)) === node) {
            expanded++;
            if (reached(node, destination)) return routeTo(node);
            const remaining = distance(node, target);
            for (const [dx, dy] of directions) {
                const next = {x: node.x + dx, y: node.y + dy, cost: node.cost + 1, parent: node};
                if (!inside(next, area)) continue;
                const key = index(next);
                if (best.get(key)?.cost <= next.cost || blocked.has(key) ||
                    map.isOutOfBounds(next.x, next.y) || map.isColliding(next.x, next.y)) continue;
                best.set(key, next);
                if (distance(next, target) < remaining) current.push(next);
                else later.push(next);
            }
        }
        if (!current.length) [current, later] = [later, current];
    }
    return [];
}

module.exports = {findNpcPath, distance, reached, inside, blocksMovement};
