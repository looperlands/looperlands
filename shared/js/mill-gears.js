(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    // All distances use the pitch radius of a small gear as one unit.
    const width = 18, height = 12;
    const levels = [
        {
            name: 'First bite',
            lesson: 'Link River to Mill. Match the arrow on the purple gear. Each gear reverses the spin.',
            hint: 'A large gear reaches twice as far. Start by measuring the gap at the river.',
            drive: 0, targets: [{pin: 1, turn: -1}],
            pins: [
                [3, 7.5], [14, 4.5], [3, 4.5], [6, 4.5], [10, 4.5],
                [12, 4.5], [6, 7.5], [10, 7.5], [12, 7.5], [14, 7.5]
            ],
            blocked: [3, 8], routes: [],
            stock: {small: 2, large: 2, belt: 0, cross: 0}
        },
        {
            name: 'Twin stones',
            lesson: 'Drive both stones in opposite directions. Broken pins cannot hold gears.',
            hint: 'Count from each stone back toward the river. Where can the two trains share a gear?',
            drive: 0, targets: [{pin: 1, turn: 1}, {pin: 2, turn: -1}],
            pins: [
                [2, 6], [15, 3], [15, 9],
                [5, 3], [7, 3], [9, 3], [11, 3], [13, 3],
                [5, 6], [9, 6], [13, 6], [15, 6],
                [5, 9], [7, 9], [9, 9], [12, 9]
            ],
            blocked: [4, 12], routes: [],
            stock: {small: 4, large: 3, belt: 0, cross: 0}
        },
        {
            name: 'The bypass',
            lesson: 'Reverse the mill. An open belt carries the same spin between two small gears.',
            hint: 'Two paths can fight and jam the drive. Count the gears on each side of each lane.',
            drive: 0, targets: [{pin: 1, turn: -1}],
            pins: [
                [2.5, 6], [16.5, 6],
                [2.5, 3], [5.5, 3], [13.5, 3], [15.5, 3],
                [5.5, 6], [9.5, 6], [13.5, 6],
                [2.5, 9], [5.5, 9], [7.5, 9], [13.5, 9], [15.5, 9]
            ],
            blocked: [2, 9], routes: [{a: 3, b: 4}, {a: 11, b: 12}],
            stock: {small: 3, large: 3, belt: 1, cross: 0}
        },
        {
            name: 'Return loop',
            lesson: 'Drive both outputs. A crossed belt reverses the spin between small gears.',
            hint: 'Would a single gear between the left wheels turn the lower one the right way?',
            drive: 0, targets: [{pin: 1, turn: -1}, {pin: 2, turn: 1}],
            pins: [
                [2.5, 3], [2.5, 9], [15.5, 6],
                [5.5, 3], [8.5, 3], [12.5, 3], [15.5, 3],
                [2.5, 6], [5.5, 6], [13.5, 6],
                [5.5, 9], [8.5, 9], [12.5, 9], [15.5, 9]
            ],
            blocked: [], routes: [{a: 4, b: 5}, {a: 8, b: 9}, {a: 11, b: 12}],
            stock: {small: 4, large: 4, belt: 1, cross: 1}
        },
        {
            name: 'Full flood',
            lesson: 'Power all three outputs together. Choose a lane for each belt.',
            hint: 'Compare the two left wheels first. Which connection changes just one of their spins?',
            drive: 10, targets: [{pin: 0, turn: -1}, {pin: 5, turn: 1}, {pin: 16, turn: -1}],
            pins: [
                [1.5, 3], [3.5, 3], [5.5, 3], [10.5, 3], [13.5, 3], [16.5, 3],
                [5.5, 6], [8.5, 6], [13.5, 6], [15.5, 6],
                [1.5, 9], [3.5, 9], [5.5, 9], [7.5, 9], [11.5, 9], [13.5, 9], [15.5, 9],
                [1.5, 6]
            ],
            blocked: [9, 17], routes: [{a: 2, b: 3}, {a: 7, b: 8}, {a: 13, b: 14}, {a: 1, b: 11}],
            stock: {small: 8, large: 2, belt: 2, cross: 1}
        }
    ].map(level => ({...level, pins: level.pins.map(([x, y]) => ({x, y}))}));

    function isDock(level, pin) {
        return level.routes.some(({a, b}) => pin === a || pin === b);
    }

    function mesh(index, pieces) {
        const level = Number.isInteger(index) && levels[index];
        if (!level || !pieces || typeof pieces !== 'object' || Array.isArray(pieces)) return null;
        const limits = Object.entries(level.stock);
        if (Object.keys(pieces).length !== limits.length) return null;
        for (const [type, limit] of limits) {
            if (!Array.isArray(pieces[type]) || pieces[type].length > limit) return null;
        }

        const {pins, drive, targets, routes, blocked} = level;
        const radii = new Map([[drive, 1], ...targets.map(({pin}) => [pin, 1])]);
        const links = pins.map(() => []);
        function connect(a, b, sign) {
            links[a].push([b, sign]);
            links[b].push([a, sign]);
        }
        for (const [gears, radius] of [[pieces.small, 1], [pieces.large, 2]]) {
            for (const pin of gears) {
                if (!Number.isInteger(pin) || !pins[pin] || radii.has(pin) || blocked.includes(pin) ||
                    (radius === 2 && isDock(level, pin))) return null;
                const {x, y} = pins[pin];
                for (const [other, size] of radii) {
                    const distance = Math.hypot(x - pins[other].x, y - pins[other].y);
                    if (distance < radius + size) return null;
                    if (distance === radius + size) connect(pin, other, -1);
                }
                radii.set(pin, radius);
            }
        }

        // A belt may be laid out before fitting either end. Only a pair
        // of fitted pulleys can transmit power.
        const used = new Set();
        for (const [belts, sign] of [[pieces.belt, 1], [pieces.cross, -1]]) {
            for (const route of belts) {
                if (!Number.isInteger(route) || !routes[route] || used.has(route)) return null;
                used.add(route);
                const {a, b} = routes[route];
                if (radii.has(a) && radii.has(b)) connect(a, b, sign);
            }
        }

        return runDrive(drive, targets, links);
    }

    // Only the powered train can jam. Two paths reaching one shaft must
    // agree on the spin or the entire train locks.
    function runDrive(drive, targets, links) {
        const turns = {[drive]: 1};
        const queue = [drive];
        for (const from of queue) {
            for (const [to, sign] of links[from]) {
                const turn = turns[from] * sign;
                if (turns[to] === turn) continue;
                if (turns[to]) return {turns: {}, jammed: true, solved: false};
                turns[to] = turn;
                queue.push(to);
            }
        }
        const solved = targets.every(({pin, turn}) => turns[pin] === turn);
        return {turns, jammed: false, solved};
    }

    function solvedAll(attempts) {
        // Iterate the authored stages so an omitted attempt can never count.
        return Array.isArray(attempts) && attempts.length === levels.length &&
            levels.every((_, index) => mesh(index, attempts[index])?.solved);
    }

    return {width, height, levels, isDock, mesh, solvedAll};
});
