const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const pie = require('../../shared/js/rye-pie');

const source = readFileSync(join(__dirname, 'rye-bakery.js'), 'utf8');
const ranked = 'burrwood.rye.ranked-cuts.best';
const legacy = 'burrwood.rye.whole-cuts.best';

function openBakery(data, api = {post: jest.fn()}) {
    const nodes = {};
    const element = {open: true, dataset: {}, classList: {remove() {}, toggle() {}},
        querySelector: key => nodes[key] ||= {focus() {}, click() {if (!this.disabled) this.onclick();},
            querySelector: element.querySelector}, querySelectorAll: () => [],
        setAttribute: () => {}, addEventListener: () => {},
        close() { this.open = false; }, remove() {}};
    const localStorage = {getItem: key => data[key] ?? null,
        setItem: (key, value) => { data[key] = value; }};
    let Bakery;
    vm.runInNewContext(source, {
        define: (_, factory) => { Bakery = factory(pie, {board: () => ({draw() {}}), trim: []}); },
        document: {createElement: () => element}, window: {}, cancelAnimationFrame() {}, setInterval, clearInterval,
        localStorage, axios: api, performance: {now: () => 0}, requestAnimationFrame: () => 0
    });
    const bakery = new Bakery({mapId: 'burrwood', sessionId: 'test', isNearTileAction: () => false, app: {settings: {getReducedMotion: () => true}}});
    bakery.newGame();
    return bakery;
}

test('controller aims a cut, stops on disconnect, serves once and keeps the exit warning', () => {
    jest.useFakeTimers();
    try {
        const api = {post: jest.fn().mockResolvedValue({status: 204})};
        const bakery = openBakery({}, api);
        const tap = button => {
            bakery.dialog.gamepadSession.handleGamepad(button, true);
            bakery.dialog.gamepadSession.handleGamepad(button, false);
        };
        tap('a');
        bakery.handleGamepad('right', true);
        jest.advanceTimersByTime(250);
        expect(bakery.preview).toEqual([101, 281]);
        bakery.resetGamepad();
        jest.advanceTimersByTime(250);
        expect(bakery.preview).toEqual([101, 281]);
        tap('b');
        expect(bakery.preview).toBeNull();
        expect(bakery.dialog.open).toBe(true);
        tap('a');
        tap('a');
        tap('a');
        bakery.handleGamepad('up', true);
        jest.advanceTimersByTime(480);
        tap('a');
        expect(jest.getTimerCount()).toBe(0);
        expect(bakery.cuts).toEqual([[90, 270], [69, 291]]);
        tap('a');
        tap('a');
        expect(api.post).toHaveBeenCalledTimes(1);
        tap('b');
        expect(bakery.leaveWarning.hidden).toBe(false);
        tap('b');
        expect(bakery.leaveWarning.hidden).toBe(true);
        expect(bakery.dialog.open).toBe(true);
    } finally { jest.useRealTimers(); }
});

test('loads legacy records on the ranked scale without writing either key', () => {
    const data = {[legacy]: '{"0-3":1104,"1-3":1300,"2-3":0,"3-3":1301,"4-3":"900","5-3":-1}'};
    expect(openBakery(data).best.slice(0, 7)).toEqual([1204,1400,0,0,0,0,0]);
    expect(Object.keys(data)).toEqual([legacy]);
});

test('keeps the larger score on each pie and tolerates either malformed store', () => {
    const old = '{"0-3":1104,"1-3":900}';
    const current = '{"0-3":1200,"1-3":1240,"2-3":1401,"3-3":1.5}';
    expect(openBakery({[legacy]: old, [ranked]: current}).best.slice(0, 4)).toEqual([1204,1240,0,0]);
    expect(openBakery({[legacy]: '{', [ranked]: current}).best[1]).toBe(1240);
    expect(openBakery({[legacy]: old, [ranked]: '{'}).best[0]).toBe(1204);
});

test('a normal serving saves the new map without adding the legacy bonus again or posting legacy scores', () => {
    const old = '{"0-3":1104,"1-3":1200}';
    const data = {[legacy]: old};
    const api = {post: jest.fn().mockResolvedValue({status: 204})};
    const bakery = openBakery(data, api);
    bakery.cuts = [[0, 90], [180, 270]];
    bakery.result = pie.divide(pie.levels[0], bakery.cuts);
    expect(bakery.result.score).toBeLessThan(1204);
    bakery.finish();
    expect(data[legacy]).toBe(old);
    expect(JSON.parse(data[ranked])).toMatchObject({'0-3': 1204, '1-3': 1300});
    expect(openBakery(data).best.slice(0, 2)).toEqual([1204,1300]);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls[0][1]).toEqual({level: 1, cuts: bakery.cuts});
});

test('only the current game contributes to the total and the next pie skips served levels', async () => {
    const data = {[ranked]: '{"0-3":1400,"1-3":1400}'};
    const bakery = openBakery(data);
    const scores = pie.levels.map(() => null);
    scores[0] = 673;
    scores[1] = 1200;
    await bakery.confirmServing({runId: 'current', scores});
    expect(bakery.count.textContent).toBe('2/20 served');
    expect(bakery.total.textContent).toBe('Total ' + (1873).toLocaleString());
    expect(bakery.nextIndex).toBe(2);
    expect(openBakery(data).gameBest).toBe(0);
    bakery.start(19);
    await bakery.confirmServing({runId: 'current', scores: scores.with(19, 1100)});
    expect(bakery.nextIndex).toBe(2);
});

test('retries an unconfirmed final serving on the same game and starts the next at zero', async () => {
    const data = {};
    const scores = pie.levels.map(() => 1100);
    const api = {post: jest.fn().mockResolvedValue({data: {runId: 'current', scores, scoreStatus: 'saved'}})};
    const bakery = openBakery(data, api);
    bakery.cuts = [[0,90],[180,270]];
    bakery.result = pie.divide(pie.levels[0], bakery.cuts);
    scores[0] = bakery.result.score;
    bakery.served = true;
    await bakery.confirmServing({runId: 'current', scores, scoreStatus: 'unavailable'});
    expect(bakery.serve.textContent).toBe('Retry save');
    await bakery.serve.onclick();
    expect(api.post.mock.calls[0][1]).toEqual({level: 1, cuts: bakery.cuts, runId: 'current'});
    expect(bakery.serve.textContent).toBe('New game');
    expect(openBakery(data).gameBest).toBe(21573);
    bakery.serve.onclick();
    expect(bakery.count.textContent).toBe('0/20 served');
    expect(bakery.total.textContent).toBe('Total 0');
    expect(bakery.runId).toBeUndefined();
});

test('closing a 19-pie game asks first and keeping it preserves the run and score', () => {
    const bakery = openBakery({});
    bakery.pieScores.fill(800, 0, 19);
    bakery.runId = 'current';
    const scores = bakery.pieScores;
    bakery.dialog.querySelector('.exit').onclick();
    expect(bakery.dialog.open).toBe(true);
    expect(bakery.leaveWarning.hidden).toBe(false);
    expect(bakery.leaveWarning.querySelector('p').textContent).toContain('19/20');
    expect(bakery.dialog.querySelector('header').inert).toBe(true);
    expect(bakery.dialog.querySelector('main').inert).toBe(true);
    bakery.keepPlaying.onclick();
    expect(bakery.leaveWarning.hidden).toBe(true);
    expect(bakery.dialog.querySelector('header').inert).toBe(false);
    expect(bakery.dialog.querySelector('main').inert).toBe(false);
    expect(bakery.pieScores).toBe(scores);
    expect(bakery.runId).toBe('current');
    bakery.dialog.querySelector('.exit').onclick();
    bakery.dialog.querySelector('.leave-game').onclick();
    expect(bakery.dialog.open).toBe(false);
});

test('Escape dismisses help, requests confirmation, then dismisses confirmation', () => {
    const bakery = openBakery({});
    bakery.cuts = [[0, 90]];
    const escape = () => bakery.dialog.oncancel({preventDefault() {}});
    bakery.instructions(true);
    escape();
    expect(bakery.help.hidden).toBe(true);
    expect(bakery.leaveWarning.hidden).toBe(true);
    escape();
    expect(bakery.leaveWarning.hidden).toBe(false);
    escape();
    expect(bakery.leaveWarning.hidden).toBe(true);
    expect(bakery.dialog.open).toBe(true);
    expect(bakery.cuts).toEqual([[0, 90]]);
});

test('an empty or completed game can close directly', () => {
    const fresh = openBakery({});
    fresh.dialog.querySelector('.exit').onclick();
    expect(fresh.dialog.open).toBe(false);
    const complete = openBakery({});
    complete.pieScores.fill(1000);
    complete.dialog.querySelector('.exit').onclick();
    expect(complete.dialog.open).toBe(false);
});

test('an unconfirmed serving warns, but forced closure still works', () => {
    const bakery = openBakery({});
    bakery.pieScores.fill(1200);
    bakery.retrySave = true;
    bakery.dialog.querySelector('.exit').onclick();
    expect(bakery.leaveWarning.hidden).toBe(false);
    expect(bakery.leaveWarning.querySelector('p').textContent).toContain('retry');
    bakery.close(false);
    expect(bakery.dialog.open).toBe(false);
    expect(bakery.leaveWarning.hidden).toBe(true);
});
