const fs = require('node:fs');
const vm = require('node:vm');
const crystals = require('../../shared/js/burrwood-crystals');
const source = fs.readFileSync(require.resolve('./quartz-choir'), 'utf8');
const stone = {action: 'singBlue', inspection: {readingTitle: 'Blue crystal'}};

function openGame(active = true) {
    function element() {
        const children = {};
        return {
            style: {setProperty() {}}, classList: {toggle() {}, add() {}, remove() {}},
            querySelector: id => children[id] ||= element(), append() {}, replaceChildren() {},
            setAttribute() {}, removeAttribute() {}, addEventListener() {}, remove() {}, close() {},
            click() { if (!this.disabled) return this.onclick(); }, showModal() {this.open = true;}
        };
    }
    const audio = {enabled: true, volumes: {sound: 0}, setCrystalPuzzleOpen: jest.fn(), playCrystalChord: jest.fn()};
    const game = {player: {}, audioManager: audio, mapId: 'burrwood', sessionId: 's',
        isNearTileAction: () => true, showTileActionBubble: jest.fn()};
    const data = {active, notes: [0, 2, 4], matched: [false, false, false, false, false], hint: 'Try the west road.'};
    const axios = {get: jest.fn().mockResolvedValue({data}), post: jest.fn().mockResolvedValue({
        data: {...data, matched: [false, false, true, false, false]}})};
    let Choir;
    vm.runInNewContext(source, {
        define: (_, factory) => {Choir = factory(crystals);}, document: {createElement: element, body: element()},
        axios, setInterval, clearInterval
    });
    return {board: new Choir(game), game, audio, axios};
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('visual matching works muted, keeps a missed attempt and retries a failed save without toggling notes again', async () => {
    const {board, axios, audio} = openGame();
    await board.open(stone);
    expect(board.echo.querySelector('i').hidden).toBe(false);
    expect(audio.playCrystalChord).toHaveBeenCalledWith([0, 2, 4]);
    for (const i of [4, 3, 0]) board.keys[i].click();
    board.check.click();
    expect(board.output.textContent).toMatch(/2 notes fit/);
    expect(axios.post).not.toHaveBeenCalled();
    board.keys[3].click();
    expect(board.check.disabled).toBe(true);
    board.keys[2].click();
    axios.post.mockRejectedValueOnce(new Error('offline'));
    await board.check.click();
    expect(board.output.textContent).toMatch(/retry/);
    await board.check.click();
    expect(axios.post).toHaveBeenCalledWith('/session/s/quartz-choir/singBlue', {notes: [4, 0, 2]}, expect.anything());
    expect(board.heading.textContent).toContain('1 of 5');
    board.check.click();
    expect(audio.setCrystalPuzzleOpen).toHaveBeenLastCalledWith(false);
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
    expect(audio.setCrystalPuzzleOpen).toHaveBeenLastCalledWith(false);
    expect(audio.playCrystalChord).not.toHaveBeenCalled();
});
