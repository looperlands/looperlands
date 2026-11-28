// One input sends the penguin to its next stopping place. The flag is ordinary ice during a slide.
(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    const width = 10, height = 6;
    const directions = {up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0]};

    // S is the start, F the flag and # a solid blocker. The edge of the rink is also solid.
    function maze(name, par, rows) {
        const cells = rows.join('');
        const walls = [];
        for (let tile = 0; tile < cells.length; tile++) {
            if (cells[tile] === '#') walls.push(tile);
        }
        return {name, par, cells, walls, start: cells.indexOf('S'), flag: cells.indexOf('F')};
    }

    const boards = [
        maze('Ribbon Cove', 3, [
            '...##.....',
            '.#........',
            '......##..',
            '..........',
            '.S...F....',
            '.....##...'
        ]),
        maze('Split Channel', 6, [
            '..##......',
            '.......#..',
            '.#....F#..',
            '.#..##....',
            '........#.',
            '...S..#...'
        ]),
        maze('Switchback Sound', 9, [
            '..#...#...',
            '.F..#....#',
            '.#......#.',
            '...#..#...',
            '#....#.S#.',
            '..#.......'
        ])
    ];

    function create(level = 1) {
        if (!Number.isInteger(level) || !boards[level - 1]) throw new RangeError('Unknown penguin maze level');
        return {level, position: boards[level - 1].start, moves: 0, previous: null, lastMove: null};
    }

    function slide(state, direction) {
        const board = boards[state.level - 1];
        if (state.position === board.flag || typeof direction !== 'string' || !Object.hasOwn(directions, direction)) return state;
        const [dx, dy] = directions[direction];
        let x = state.position % width + dx, y = Math.floor(state.position / width) + dy;
        const path = [state.position];
        while (x >= 0 && x < width && y >= 0 && y < height && board.cells[y * width + x] !== '#') {
            path.push(y * width + x);
            x += dx;
            y += dy;
        }
        if (path.length === 1) return state;
        const to = path[path.length - 1];
        return {level: state.level, position: to, moves: state.moves + 1, previous: state,
            lastMove: {from: state.position, to, direction, path}};
    }

    function undo(state) {return state.previous || state;}
    function restart(state) {return state.previous ? create(state.level) : state;}
    function advance(state) {
        return state.position === boards[state.level - 1].flag && state.level < boards.length ? create(state.level + 1) : state;
    }

    function snapshot(state) {
        const layout = boards[state.level - 1];
        return {level: state.level, name: layout.name, width, height, walls: [...layout.walls], flag: layout.flag,
            start: layout.start, position: state.position, moves: state.moves, par: layout.par,
            status: state.position === layout.flag ? 'solved' : 'playing', canUndo: Boolean(state.previous),
            lastMove: state.lastMove && {...state.lastMove, path: [...state.lastMove.path]}};
    }

    return {levels: boards.length, create, slide, undo, restart, advance, snapshot};
});
