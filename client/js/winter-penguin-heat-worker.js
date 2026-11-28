// Run each heat once. The shared clock can then seek its recorded moves in either direction.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.WinterPenguinHeat = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    const columns = 10, rows = 6;
    const size = columns * rows, finish = 29;
    const interval = 40000, ready = 4000;
    const starts = [0, 2, 10, 20, 30, 40, 50, 52];
    const neighbors = Array.from({length: size}, (_, tile) => {
        const adjacent = [];
        if (tile % columns < columns - 1) adjacent.push(tile + 1);
        if (tile >= columns) adjacent.push(tile - columns);
        if (tile < size - columns) adjacent.push(tile + columns);
        if (tile % columns > 0) adjacent.push(tile - 1);
        return adjacent;
    });

    function generator(seed) {
        let state = (Math.imul(seed + 1, 2654435761) ^ 0x5eab1ce) >>> 0;
        return limit => {
            state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
            return Math.floor(state / 4294967296 * limit);
        };
    }

    // The first step of a shortest path over intact, unoccupied floes. Each move
    // reserves its destination and retires its origin, changing the next bird's route.
    function nextTile(start, blocked) {
        const first = new Int8Array(size).fill(-1);
        first[start] = start;
        const queue = [start];
        for (let head = 0; head < queue.length; head++) {
            const current = queue[head];
            for (const tile of neighbors[current]) {
                if (blocked[tile] || first[tile] !== -1) continue;
                first[tile] = current === start ? tile : first[current];
                if (tile === finish) return first[tile];
                queue.push(tile);
            }
        }
        return null;
    }

    function plan(round) {
        const roll = generator(round);
        const grid = starts.slice();
        for (let i = grid.length - 1; i > 0; i--) {
            const other = roll(i + 1);
            [grid[i], grid[other]] = [grid[other], grid[i]];
        }
        const blocked = new Uint8Array(size);
        const cracks = Array(size).fill(Infinity);
        for (let col = 4; col <= 8; col++) {
            const hole = roll(rows) * columns + col;
            blocked[hole] = 1;
            cracks[hole] = -Infinity;
        }
        const racers = grid.map((tile, id) => {
            blocked[tile] = 1;
            const stride = 1430 + roll(430);
            const at = ready + roll(420);
            // Eight staggered starting blocks each open onto an intact launch floe.
            blocked[tile + 1] = 1;
            cracks[tile] = at;
            const moves = [{tile, at}, {tile: tile + 1, at: at + stride}];
            return {id, moves, stride, next: at + stride * 2};
        });
        let winner = null, finishedAt = Infinity;
        while (winner === null) {
            const racer = racers.reduce((earliest, other) => earliest.next <= other.next ? earliest : other);
            if (racer.next >= interval) break;
            const last = racer.moves[racer.moves.length - 1];
            const tile = nextTile(last.tile, blocked);
            if (tile === null) {
                racer.next = Infinity;
                continue;
            }
            blocked[tile] = 1;
            cracks[last.tile] = last.at;
            racer.moves.push({tile, at: racer.next});
            if (tile === finish) {
                winner = racer.id;
                finishedAt = racer.next;
            }
            racer.next += racer.stride;
        }
        return {round, cracks, racers, winner, finishedAt};
    }

    function iceFrame(crackAt, age) {
        const wear = age - crackAt;
        if (wear < 0) return 0;
        if (wear < 540) return 1;
        if (wear < 1220) return 2;
        return 3;
    }

    function pose(racer, age, winner) {
        const moves = racer.moves;
        let index = 0;
        while (index + 1 < moves.length && moves[index + 1].at <= age) index++;
        const here = moves[index], next = moves[index + 1];
        const x = here.tile % columns, y = Math.floor(here.tile / columns);
        if (!next || age <= here.at) {
            const previous = moves[Math.max(0, index - 1)].tile;
            return {x, y, left: x < previous % columns, frame: winner === racer.id ? 5 : 0};
        }
        const nextX = next.tile % columns, nextY = Math.floor(next.tile / columns);
        const fraction = (age - here.at) / (next.at - here.at);
        const frame = index % 4 === 2 && x !== nextX ? 4 : Math.floor((age - here.at) / 155) % 4;
        return {x: x + (nextX - x) * fraction, y: y + (nextY - y) * fraction, left: nextX < x, frame};
    }

    return {columns, rows, finish, interval, ready, plan, iceFrame, pose};
});
