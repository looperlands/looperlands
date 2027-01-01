const fs = require('node:fs');
const vm = require('node:vm');
const crystals = require('../../shared/js/burrwood-crystals');
const source = fs.readFileSync(require.resolve('./quartz-choir'), 'utf8');
const stone = {action: 'singBasin', inspection: {readingTitle: 'Glowcap Basin', view: 'quartz-choir'}};

function openGame(active = true) {
    function element() {
        const children = {}, classes = new Set();
        classes.remove = name => classes.delete(name);
        return {
            style: {setProperty() {}}, classList: classes,
            querySelector: id => children[id] ||= element(), append() {}, replaceChildren() {},
            setAttribute() {}, removeAttribute() {}, addEventListener() {}, remove() {}, close() {this.open = false;},
            click() { if (!this.disabled) return this.onclick(); }, showModal() {this.open = true;}
        };
    }
    const audio = {enabled: true, volumes: {sound: 0}, setCrystalPuzzleOpen: jest.fn(), playCrystalChord: jest.fn()};
    const game = {player: {}, audioManager: audio, mapId: 'burrwood', sessionId: 's',
        isNearTileAction: () => true, showTileActionBubble: jest.fn()};
    const data = {active, notes: [0, 2, 4], found: active ? 1 : 3, total: 3, rescued: !active, answer: '', hint: 'Try the west road.'};
    const axios = {get: jest.fn().mockResolvedValue({data}), post: jest.fn().mockResolvedValue({
        data: {...data, found: 2, rescued: true, notes: [], answer: 'Fern is safe.'}})};
    let Choir;
    vm.runInNewContext(source, {
        define: (_, factory) => {Choir = factory(crystals);}, document: {createElement: element, body: element()},
        axios, setInterval, clearInterval, setTimeout, clearTimeout
    });
    return {board: new Choir(game), game, audio, axios};
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('a muted echo lights the right crystals, keeps correct picks and retries without losing them', async () => {
    const {board, axios, audio} = openGame();
    const lit = () => board.keys.map(key => key.classList.has('lit'));
    await board.open(stone);
    expect(lit()).toEqual([true, false, true, false, true]);
    expect(board.output.textContent).toContain('Violet · Blue · Rose');
    expect(audio.playCrystalChord).toHaveBeenCalledWith([0, 2, 4]);
    jest.advanceTimersByTime(2300);
    expect(lit()).not.toContain(true);
    board.echo.click();
    expect(lit()[2]).toBe(true);
    for (const i of [4, 3, 0]) board.keys[i].click();
    expect(lit()).not.toContain(true);
    board.check.click();
    expect(board.chosen).toEqual([4, 0]);
    expect(axios.post).not.toHaveBeenCalled();
    expect(board.check.disabled).toBe(true);
    board.keys[2].click();
    board.keys[1].click();
    expect(board.chosen).toEqual([4, 0, 2]);
    axios.post.mockRejectedValueOnce(new Error('offline'));
    await board.check.click();
    expect(board.output.textContent).toMatch(/retry/);
    await board.check.click();
    expect(axios.post).toHaveBeenCalledWith('/session/s/quartz-choir/singBasin', {notes: [4, 0, 2]}, expect.anything());
    expect(board.heading.textContent).toContain('2 of 3 kits home');
    expect(board.answer.textContent).toBe('Fern is safe.');
    expect(board.output.textContent).toBe('Try the west road.');
    expect(board.cavern.hidden).toBe(true);
    board.check.click();
    expect(audio.setCrystalPuzzleOpen).toHaveBeenLastCalledWith(false);
});

test('before the quest a crystal points to Thistle without presenting a puzzle or playing a sound', async () => {
    const {board, axios, audio} = openGame();
    axios.get.mockResolvedValueOnce({data: {active: false, notes: [], found: 0, total: 3, hint: 'Ask Thistle.'}});
    await board.open(stone);
    expect(board.cavern.hidden).toBe(true);
    expect(board.output.textContent).toBe('Ask Thistle.');
    board.check.click();
    expect(audio.playCrystalChord).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
    expect(board.visit).toBeNull();
});

test('controller replays the echo once per press and B ends the listening session', async () => {
    const {board, audio} = openGame();
    await board.open(stone);
    audio.playCrystalChord.mockClear();
    board.dialog.gamepadSession.handleGamepad('x', true);
    board.dialog.gamepadSession.handleGamepad('x', false);
    expect(audio.playCrystalChord).toHaveBeenCalledTimes(1);
    board.dialog.gamepadSession.handleGamepad('b', true);
    expect(board.dialog.open).toBe(false);
    expect(audio.setCrystalPuzzleOpen).toHaveBeenLastCalledWith(false);
    expect(jest.getTimerCount()).toBe(0);
});

test('practice and a response arriving after a player leaves never advance progress or play stale audio', async () => {
    const {board, game, axios, audio} = openGame(false);
    await board.open(stone);
    for (const i of [0, 2, 4]) board.keys[i].click();
    await board.check.click();
    expect(axios.post).not.toHaveBeenCalled();
    board.close();
    audio.playCrystalChord.mockClear();
    const response = board.open(stone);
    game.player.isDead = true;
    jest.advanceTimersByTime(250);
    await response;
    expect(axios.post).not.toHaveBeenCalled();
    expect(audio.playCrystalChord).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
});
