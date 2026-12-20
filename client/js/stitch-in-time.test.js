const fs = require('node:fs');
const vm = require('node:vm');
const board = require('../../shared/js/stitch-board');
const source = fs.readFileSync(require.resolve('./stitch-in-time'), 'utf8');
const rack = {inspection: {view: 'stitch-in-time'}};
const story = (chapters = [], active = true) => ({data: {active, chapters}});

function sewing(state = story()) {
    const nodes = {};
    function element() {
        return {
            dataset: {}, classList: {toggle() {}, add() {}, remove() {}}, style: {setProperty() {}},
            firstElementChild: {}, append() {}, replaceChildren() {}, setAttribute() {}, addEventListener() {},
            querySelector: key => nodes[key] ||= element(), focus() {}, remove() {}, contains: () => true,
            click() { if (!this.disabled) return this.onclick({detail: 0}); },
            showModal() { this.open = true; }, close() { this.open = false; }
        };
    }
    const axios = {get: jest.fn().mockResolvedValue(state), post: jest.fn()};
    const game = {player: {}, mapId: 'burrwood', sessionId: 'test', isNearTileAction: () => true,
        showTileActionBubble: jest.fn()};
    let Stitch;
    vm.runInNewContext(source, {
        define: (_, factory) => { Stitch = factory(board); },
        document: {createElement: element, body: element()}, axios, setInterval, clearInterval
    });
    const puzzle = new Stitch(game);
    function solve() {
        let pending;
        for (const route of puzzle.board.pattern.routes) {
            for (const peg of route) pending = puzzle.move(peg, false);
        }
        return pending;
    }
    return {puzzle, axios, game, solve};
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('practice is free and does not advance a newly accepted quest', async () => {
    const {puzzle, axios, game, solve} = sewing(story([], false));
    await puzzle.open(rack);
    expect(puzzle.chapter.textContent).toMatch(/Practice/);
    expect(puzzle.steps.every(step => !step.disabled)).toBe(true);
    await solve();
    expect(axios.post).not.toHaveBeenCalled();
    puzzle.close();
    expect(game.showTileActionBubble).toHaveBeenCalledWith(rack, rack.inspection);
    axios.get.mockResolvedValue(story());
    await puzzle.open(rack);
    expect(puzzle.board.covered).toBe(6);
    expect(puzzle.steps[1].disabled).toBe(true);
    puzzle.close();
});

test('only a successful save unlocks a new chapter and the next pattern', async () => {
    const {puzzle, axios, solve} = sewing();
    axios.post.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(story(['The first passenger']));
    await puzzle.open(rack);
    await solve();
    expect(axios.post.mock.calls[0][1]).toEqual({index: 0, lines: board.patterns[0].routes});
    expect(puzzle.next.textContent).toBe('Retry');
    expect(puzzle.steps[1].disabled).toBe(true);
    await puzzle.next.click();
    expect(puzzle.chapter.textContent).toBe('The first passenger');
    expect(puzzle.steps[1].disabled).toBe(false);
    puzzle.next.click();
    expect(puzzle.index).toBe(1);
    puzzle.steps[0].click();
    puzzle.reset.click();
    await solve();
    expect(axios.post).toHaveBeenCalledTimes(2);
    puzzle.close();
});

test('the last square resumes from the server and directs the player to the hand-in', async () => {
    const chapters = board.patterns.slice(0, -1).map(pattern => pattern.name);
    const {puzzle, axios, solve} = sewing(story(chapters));
    axios.post.mockResolvedValueOnce(story([...chapters, 'ten']));
    await puzzle.open(rack);
    expect(puzzle.index).toBe(9);
    await solve();
    expect(puzzle.chapter.textContent).toBe('ten');
    expect(puzzle.output.textContent).toMatch(/Return.*Mothkin/);
    puzzle.next.click();
    expect(puzzle.dialog.open).toBe(false);
});

test('keyboard, hint, pointer drag and undo share one draft and movement closes it', async () => {
    const {puzzle, game} = sewing();
    await puzzle.open(rack);
    const key = value => puzzle.navigate({key: value, preventDefault() {}});
    key('h');
    expect(puzzle.cells[2].dataset.hint).toBe('left');
    puzzle.cells[2].click();
    key('ArrowLeft');
    puzzle.cells[puzzle.cursor].click();
    expect(puzzle.board.lines[0]).toEqual([2, 1]);
    key('z');
    expect(puzzle.board.lines[0]).toEqual([2]);
    puzzle.pegs.getBoundingClientRect = () => ({width: 500, height: 400, left: 0, top: 0});
    puzzle.stitch({clientX: 50, clientY: 50}, true);
    expect(puzzle.board.lines[0]).toEqual([2, 1, 0]);
    game.isNearTileAction = () => false;
    jest.advanceTimersByTime(250);
    expect(puzzle.dialog.open).toBe(false);
    expect(game.showTileActionBubble).not.toHaveBeenCalled();
});

test('a delayed response after leaving never replaces the next visit', async () => {
    const {puzzle, axios} = sewing();
    let resolve;
    axios.get.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    const first = puzzle.open(rack);
    puzzle.close(false);
    await puzzle.open(rack);
    resolve(story(['one', 'two']));
    await first;
    expect(puzzle.index).toBe(0);
    expect(puzzle.steps[1].disabled).toBe(true);
    puzzle.close();
});
