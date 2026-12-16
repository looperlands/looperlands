define(['guide-path'], function (guidePath) {
    // Describe the next crossing, even when the final objective is several rooms away.
    const crossings = {
        '28,450': 'Leave Oak Hall through the south doors to Stump Square.',
        '86,115': 'Enter Oak Hall through the teal doors in Stump Square.',
        '34,434': 'Climb the upper-right ladder in Oak Hall to the Rookery.',
        '22,434': 'Take the west stair in Oak Hall to the Root Cellar.',
        '85,443': 'Use the well in the Root Cellar to reach the Moleworks.',
        '147,345': 'Use the southeast well in Spore Warrens to reach the Siphon.',
        '83,391': 'Take the east ladder in the Siphon to Trout Run.',
        '144,235': 'Ride the mail chute south of Cob down to Oak Hall.',
        '137,378': 'Climb the north bypass ladder in Trout Run to the Root Cellar.',
        '106,115': 'Board the striped balloon east of the bakery for the Flying Yard.',
        '24,546': 'Take the west balloon back to Stump Square.',
        '158,144': 'Take the copper lift southeast of the inn to Copperroot.'
    };

    // Use real door destinations. Only public, unlocked travel is eligible.
    function route(game, goal, completed) {
        const {map, player, finalPathingGrid: grid} = game;
        const {gridX: x, gridY: y} = player;
        const area = map.scenes[goal.area];
        const reached = area ? (a, b) => !area.isOutOfBounds(a, b) :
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
            if (door.map || door.collection || door.nft || door.triggerId || door.item || door.level ||
                door.weaponLevel || door.timeRange || door.http_redirect || (door.quest && !completed.includes(door.quest))) return false;
            return door;
        };
        const path = guidePath(map.width, map.height, x, y, reached, open, travel);
        if (!path) return null;
        const leg = [];
        for (const [a, b] of path) {
            const door = map.getDoorDestination(a, b);
            if (door) {
                const destination = Object.values(map.scenes).find(s => !s.isOutOfBounds(door.x, door.y));
                const clue = crossings[a + ',' + b] || 'Follow the postmarks to the entrance for ' + destination.name + '.';
                return {path: leg, open, clue};
            }
            leg.push([a, b]);
        }
        return {path: leg, open, clue: goal.clue};
    }

    return {style: 'postmarks', endpoint: 'burrwood-hints', route};
});
