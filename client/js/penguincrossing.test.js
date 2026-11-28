const fs = require('fs');
const vm = require('vm');
const ice = require('./penguinice');

function openMaze(reducedMotion = false) {
    let Panel;
    const frames = [];
    const board = {moveDuration: () => 240};
    vm.runInNewContext(fs.readFileSync(require.resolve('./penguincrossing'), 'utf8'), {
        define: (_, factory) => {Panel = factory(ice, board);},
        performance: {now: () => 100}, requestAnimationFrame: callback => frames.push(callback)
    });
    const renderer = {setExtensionData: jest.fn()};
    const panel = new Panel(renderer, {getReducedMotion: () => reducedMotion});
    panel.images = {};
    panel.update = jest.fn();
    panel.paint = jest.fn();
    panel.status = jest.fn();
    panel.canvas = {focus: jest.fn()};
    panel.place({id: 'winter-penguin-puzzle', data: {x: 138, y: 24}});
    return {panel, frames, renderer};
}

test('the panel rejects further directions, undo and restart until the sliding penguin comes to rest', () => {
    const {panel, frames, renderer} = openMaze();
    panel.slide('right');
    expect(panel.canvas.focus).toHaveBeenCalled();
    const crossing = panel.state;
    expect(panel.puzzle).toMatchObject({position: 49, moves: 1, status: 'playing'});
    expect(panel.puzzle.lastMove.path).toContain(panel.puzzle.flag);
    frames.shift()(180);
    expect(panel.paint).toHaveBeenCalledWith(1 / 3);
    panel.slide('up');
    panel.act('undo');
    panel.act('restart');
    expect(panel.state).toBe(crossing);
    expect(renderer.setExtensionData).toHaveBeenCalledTimes(2);
    frames.shift()(340);
    panel.slide('right');
    expect(panel.state).toBe(crossing);
    panel.act('undo');
    expect(panel.puzzle.position).toBe(panel.puzzle.start);
});

test('reduced motion settles each complete slide immediately and the rink gets the same result as the panel', () => {
    const {panel, frames, renderer} = openMaze(true);
    for (const dir of ['up', 'right', 'down']) panel.slide(dir);
    expect(panel.puzzle).toMatchObject({position: 45, moves: 3, par: 3, status: 'solved'});
    expect(frames).toHaveLength(0);
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('winter-penguin-puzzle',
        {x: 138, y: 24, puzzle: panel.puzzle});
    panel.slide('left');
    expect(panel.puzzle.moves).toBe(3);
    panel.act('next');
    expect(panel.puzzle).toMatchObject({level: 2, moves: 0, status: 'playing'});
});
