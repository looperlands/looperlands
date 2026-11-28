// Routes use row-major tile numbers. The same shortest path powers the preview and the crossing.
(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    const width = 10, height = 6;
    const scarves = ['Berry red', 'Orange', 'Lemon yellow', 'Leaf green', 'Turquoise', 'Sky blue', 'Violet', 'Rose pink'];

    // ~ water, . fragile ice, = permanent shore, F flag, numerals are starting bibs on fragile ice.
    function board(name, rows) {
        const cells = rows.join('');
        const shore = [], water = [], starts = [];
        Array.from(cells).forEach((cell, tile) => {
            if (cell === '=' || cell === 'F') shore.push(tile);
            else if (cell === '~') water.push(tile);
            else if (cell !== '.') starts[Number(cell) - 1] = tile;
        });
        return {name, shore, water, starts, flag: cells.indexOf('F')};
    }
    const boards = [
        board('Ribbon Cove', [
            '~~~~~~~~~~',
            '~....2..==',
            '~.~~..~..=',
            '~.3....~=F',
            '~.~~~1...=',
            '~~~.....=='
        ]),
        board('Split Channel', [
            '~.....2.==',
            '...5.~1.==',
            '..~....==F',
            '..3....~==',
            '~.4..~..==',
            '~~....===='
        ]),
        board('Forked Jetty', [
            '~...======',
            '...85.~.==',
            '..~...3===',
            '.4..====~F',
            '~....~6.==',
            '~72.1.===='
        ])
    ];
    const neighbors = Array.from({length: width * height}, (_, tile) => {
        // A fixed tie-break keeps alternate paths predictable after an undo.
        const adjacent = [];
        if (tile % width < width - 1) adjacent.push(tile + 1);
        if (tile >= width) adjacent.push(tile - width);
        if (tile < width * (height - 1)) adjacent.push(tile + width);
        if (tile % width > 0) adjacent.push(tile - 1);
        return adjacent;
    });

    function create(level = 1) {
        if (!Number.isInteger(level) || !boards[level - 1]) throw new RangeError('Unknown penguin puzzle level');
        return {level, holes: boards[level - 1].water, saved: [], previous: null, lastMove: null};
    }

    function route(state, bib) {
        const layout = boards[state.level - 1];
        if (!Number.isInteger(bib) || bib < 1 || bib > layout.starts.length || state.saved.includes(bib)) return [];
        const start = layout.starts[bib - 1];
        const blocked = new Set(state.holes);
        layout.starts.forEach((tile, index) => {
            if (index + 1 !== bib && !state.saved.includes(index + 1)) blocked.add(tile);
        });
        const parent = new Int8Array(width * height).fill(-1);
        const queue = [start];
        parent[start] = start;
        for (let head = 0; head < queue.length; head++) {
            const from = queue[head];
            for (const to of neighbors[from]) {
                if (blocked.has(to) || parent[to] !== -1) continue;
                parent[to] = from;
                if (to === layout.flag) {
                    const path = [to];
                    while (path[path.length - 1] !== start) path.push(parent[path[path.length - 1]]);
                    return path.reverse();
                }
                queue.push(to);
            }
        }
        return [];
    }

    function move(state, bib) {
        const path = route(state, bib);
        if (!path.length) return state;
        const shore = boards[state.level - 1].shore;
        return {level: state.level, holes: state.holes.concat(path.filter(tile => !shore.includes(tile))),
            saved: [...state.saved, bib], previous: state, lastMove: {bib, path}};
    }

    function undo(state) {return state.previous || state;}
    function restart(state) {return state.previous ? create(state.level) : state;}
    function advance(state) {
        return state.saved.length === boards[state.level - 1].starts.length && state.level < boards.length
            ? create(state.level + 1) : state;
    }

    function snapshot(state) {
        const layout = boards[state.level - 1];
        const birds = layout.starts.map((tile, index) => {
            const bib = index + 1, rescued = state.saved.includes(bib);
            return {bib, tile, rescued, canMove: !rescued && route(state, bib).length > 0};
        });
        const remaining = birds.length - state.saved.length;
        // A waiting bird's starting floe collapses on departure. Open paths can only shrink,
        // so one unreachable bird already makes a complete rescue impossible from this position.
        const stranded = birds.some(bird => !bird.rescued && !bird.canMove);
        return {level: state.level, name: layout.name, width, height, flag: layout.flag, shore: [...layout.shore],
            holes: [...state.holes], birds, remaining, status: remaining === 0 ? 'solved' : stranded ? 'stuck' : 'playing',
            canUndo: Boolean(state.previous), lastMove: state.lastMove && {bib: state.lastMove.bib, path: [...state.lastMove.path]}};
    }

    return {levels: boards.length, scarves, create, route, move, undo, restart, advance, snapshot};
});
