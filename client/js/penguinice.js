// One input sends the penguin to its next stopping place. The flag is ordinary ice during a slide.
(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    const width = 10, height = 6;
    const directions = {up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0]};

    const inside = (x, y) => x >= 0 && x < width && y >= 0 && y < height;
    const isWall = cell => cell === '#' || cell === 'X';

    // S starts, F is the flag, # and X are solid, ~ is open water and + is stopping snow.
    function maze(name, par, rows) {
        const cells = rows.join('');
        const walls = [], snowWalls = [], holes = [], snow = [];
        for (let tile = 0; tile < cells.length; tile++) {
            if (isWall(cells[tile])) walls.push(tile);
            if (cells[tile] === 'X') snowWalls.push(tile);
            else if (cells[tile] === '~') holes.push(tile);
            else if (cells[tile] === '+') snow.push(tile);
        }
        return {name, par, cells, walls, snowWalls, holes, snow, start: cells.indexOf('S'), flag: cells.indexOf('F')};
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
        ]),
        maze('Frostpin Alley', 11, [
            '.#....#...',
            '...#....#S',
            '..###..#.#',
            '.#.....#.#',
            '..F.#.....',
            '..#.......'
        ]),
        maze('The Long Way Round', 13, [
            '.#.......#',
            '..#.#.....',
            '#.S##.#.F.',
            '.....#.##.',
            '..#....#..',
            '...##....#'
        ]),
        maze('Whiteout Basin', 15, [
            '..#.F....#',
            '..........',
            '#S#..##...',
            '..#...##..',
            '...#......',
            '..#....#..'
        ]),
        maze('Open Water', 7, [
            '..S~..F##.',
            '.#........',
            '..........',
            '..#......#',
            '....#....#',
            '##~...#...'
        ]),
        maze('Snowbank Turn', 10, [
            '...#....F.',
            '.#.....+.#',
            '...+......',
            '....#....#',
            'S..##...#.',
            '.......#.#'
        ]),
        maze('Broken Bay', 14, [
            '..#......+',
            '#.F..#.~..',
            '.+....#...',
            '#..#...#.#',
            '...#.#....',
            '....~S....'
        ]),
        maze('Snowdrift Pass', 10, [
            '#.XX...#..',
            '..X.......',
            '..X....#..',
            '..S...X...',
            '......X.F.',
            '#..#...XX.'
        ]),
        maze('White Rampart', 15, [
            '..#..XX...',
            '+F........',
            'XX........',
            'X+......#S',
            '...X......',
            '.#.X....#.'
        ]),
        maze('Glacier Gate', 17, [
            '..XX....~#',
            '..X..#.+..',
            '..+.#....X',
            '...#S~...X',
            '#F#...#...',
            '.#..#.....'
        ]),
        maze('Long Frost', 19, [
            '......X...',
            '.~XX.+XS..',
            '....#..#..',
            '....~#...#',
            '.#..+.XXX.',
            '...XX....F'
        ])
    ];

    function create(level = 1) {
        if (!Number.isInteger(level) || !boards[level - 1]) throw new RangeError('Unknown penguin maze level');
        return {level, position: boards[level - 1].start, moves: 0, previous: null, lastMove: null};
    }

    function slide(state, direction) {
        const board = boards[state.level - 1];
        if (state.position === board.flag || board.cells[state.position] === '~' || typeof direction !== 'string' || !Object.hasOwn(directions, direction)) return state;
        const [dx, dy] = directions[direction];
        let x = state.position % width + dx, y = Math.floor(state.position / width) + dy;
        const path = [state.position];
        while (inside(x, y) && !isWall(board.cells[y * width + x])) {
            const tile = y * width + x;
            path.push(tile);
            if (board.cells[tile] === '~' || board.cells[tile] === '+') break;
            x += dx;
            y += dy;
        }
        if (path.length === 1) return state;
        const to = path[path.length - 1];
        return {level: state.level, position: to, moves: state.moves + 1, previous: state,
            lastMove: {from: state.position, to, direction, path, hitWall: inside(x, y) && isWall(board.cells[y * width + x])}};
    }

    function undo(state) {return state.previous || state;}
    function restart(state) {return state.previous ? create(state.level) : state;}
    function advance(state) {
        return state.position === boards[state.level - 1].flag && state.level < boards.length ? create(state.level + 1) : state;
    }

    function snapshot(state) {
        const layout = boards[state.level - 1];
        return {level: state.level, name: layout.name, width, height, walls: [...layout.walls], flag: layout.flag,
            snowWalls: [...layout.snowWalls], holes: [...layout.holes], snow: [...layout.snow], start: layout.start, position: state.position, moves: state.moves, par: layout.par,
            status: state.position === layout.flag ? 'solved' : layout.cells[state.position] === '~' ? 'fallen' : 'playing', canUndo: Boolean(state.previous),
            lastMove: state.lastMove && {...state.lastMove, path: [...state.lastMove.path]}};
    }

    return {levels: boards.length, create, slide, undo, restart, advance, snapshot};
});
