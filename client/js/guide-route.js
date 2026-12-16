define(['guide-path'], function (guidePath) {
    // Use real door destinations. Only public, unlocked travel is eligible.
    function route(game, goal, completed, crossings = {}) {
        const {map, player, finalPathingGrid: grid} = game;
        const {gridX: x, gridY: y} = player;
        const area = map.scenes[goal.area];
        const reached = goal.exitMap ? (a, b) => map.getDoorDestination(a, b)?.map === goal.exitMap :
            area ? (a, b) => !area.isOutOfBounds(a, b) :
            (a, b) => Math.abs(a - goal.x) + Math.abs(b - goal.y) <= (goal.radius ?? 1);
        const triggers = Object.values(map.triggers);
        const open = (a, b) => {
            const cell = grid[b]?.[a];
            return (cell === 0 || cell === false) && !map.isColliding(a, b) &&
                !triggers.some(trigger => !trigger.isOutOfBounds(a, b));
        };
        const travel = (a, b) => {
            const door = map.getDoorDestination(a, b);
            if (!door) return;
            if ((door.map && door.map !== goal.exitMap) || door.collection || door.nft || door.triggerId || door.item || door.level ||
                door.weaponLevel || door.timeRange || door.http_redirect || (door.quest && !completed.includes(door.quest))) return false;
            if (!door.map) return door;
        };
        const path = guidePath(map.width, map.height, x, y, reached, open, travel);
        if (!path) return null;
        const leg = [];
        for (const [a, b] of path) {
            const door = map.getDoorDestination(a, b);
            if (door?.map) {
                leg.push([a, b]);
                break;
            }
            if (door) {
                const destination = Object.values(map.scenes).find(s => !s.isOutOfBounds(door.x, door.y));
                const clue = crossings[a + ',' + b] ||
                    (destination?.name ? 'Follow the postmarks to the entrance for ' + destination.name + '.' : 'Take the marked entrance.');
                return {path: leg, open, clue};
            }
            leg.push([a, b]);
        }
        return {path: leg, open, clue: goal.clue};
    }

    return route;
});
