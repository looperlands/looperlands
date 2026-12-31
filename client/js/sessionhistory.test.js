const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
    const listeners = {};
    const href = 'https://game.test/?sessionId=one&other=1#hud';
    const entries = [{href: 'https://lobby.test/'}, {href, state: {other: 42}}];
    let index = 1;
    const location = {get href() {return entries[index].href;}, replace: jest.fn()};
    const history = {
        get state() {return entries[index].state;},
        replaceState(state, title, url = location.href) {entries[index] = {state, href: url};},
        pushState(state) {entries.splice(index + 1, Infinity, {state, href: location.href}); index++;},
    };
    const window = {history, location, addEventListener(type, fn) {listeners[type] = fn;}};
    window.top = window;
    const SessionHistory = vm.runInNewContext(fs.readFileSync(require.resolve('./sessionhistory'), 'utf8'), {
        window, URL, setTimeout, clearTimeout, define: factory => factory(),
    });
    const dismiss = jest.fn();
    const game = {
        sessionId: 'one', started: true, touchListener: {reset: jest.fn()}, keyboardHandler: {handleBlur: jest.fn()},
        app: {showMessage: jest.fn(() => dismiss)},
    };
    const sessionHistory = new SessionHistory(window);
    sessionHistory.bindMobileBack(game);
    const tap = (type = 'touchend', isTrusted = true) => listeners[type]({isTrusted});
    const go = delta => {
        index += delta;
        if (index > 0) listeners.popstate({state: history.state});
    };
    const travel = id => {
        game.sessionId = id;
        sessionHistory.replaceSessionId(id);
    };
    return {game, sessionHistory, history, location, entries, dismiss, tap, go, travel};
}

test('rapid taps leave a single Back step, release held input, and let the next Back leave', () => {
    const {tap, go, entries, location, game, history} = setup();
    const start = location.href;
    for (let i = 0; i < 20; i++) {
        tap();
        tap('click');
    }
    expect(entries).toHaveLength(3);
    go(-1);
    expect(location.href).toBe(start);
    expect(history.state.other).toBe(42);
    expect(game.touchListener.reset).toHaveBeenCalledTimes(1);
    expect(game.keyboardHandler.handleBlur).toHaveBeenCalledTimes(1);
    expect(game.app.showMessage).toHaveBeenCalledWith(expect.stringContaining('Back again'));
    go(-1);
    expect(location.href).toBe('https://lobby.test/');
});

test.each(['click', 'pointerup'])('resuming play with only a %s restores protection without stacking entries', type => {
    const {tap, go, entries, dismiss, game} = setup();
    tap(type);
    go(-1);
    tap(type);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(entries).toHaveLength(3);
    go(-1);
    expect(game.app.showMessage).toHaveBeenCalledTimes(2);
});

test('neither Back nor Forward can restore a ticket from a previous map', () => {
    const {tap, travel, go, location, game, dismiss} = setup();
    tap();
    travel('two');
    tap();
    go(-1);
    expect(location.href).toBe('https://game.test/?sessionId=two&other=1#hud');
    travel('three');
    go(1);
    expect(location.href).toBe('https://game.test/?sessionId=three&other=1#hud');
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(game.app.showMessage).toHaveBeenCalledTimes(1);
});

test('scripted clicks, loading, disconnection and denied history writes do not add steps', () => {
    const {tap, game, history, entries} = setup();
    tap('click', false);
    game.started = false;
    tap();
    game.started = true;
    game.disconnected = true;
    tap();
    game.disconnected = false;
    history.pushState = () => {throw new Error('Unsupported');};
    expect(() => tap()).not.toThrow();
    expect(entries).toHaveLength(2);
});

test('a disconnect after playing does not invite the player to resume a closed session', () => {
    const {tap, go, game} = setup();
    tap();
    game.disconnected = true;
    go(-1);
    expect(game.app.showMessage).not.toHaveBeenCalled();
});

test('a client update replaces the original game entry without showing a leave prompt', () => {
    const {tap, go, game, sessionHistory, history, location} = setup();
    tap();
    history.back = () => go(-1);
    sessionHistory.replaceClient('updated');
    expect(location.replace).toHaveBeenCalledWith('updated');
    expect(game.app.showMessage).not.toHaveBeenCalled();
    tap();
    go(-1);
    expect(location.href).toBe('https://lobby.test/');
});

test('a client update with no extra entry never navigates away from the game first', () => {
    const {sessionHistory, history, location} = setup();
    history.back = jest.fn();
    sessionHistory.replaceClient('updated');
    expect(history.back).not.toHaveBeenCalled();
    expect(location.replace).toHaveBeenCalledWith('updated');
});

test('a WebView that ignores or delays Back cannot stall or repeat a client update', () => {
    jest.useFakeTimers();
    try {
        const {sessionHistory, tap, history, location, go} = setup();
        tap();
        history.back = jest.fn();
        sessionHistory.replaceClient('updated');
        expect(location.replace).not.toHaveBeenCalled();
        jest.runAllTimers();
        go(-1);
        expect(location.replace).toHaveBeenCalledTimes(1);
    } finally {
        jest.useRealTimers();
    }
});
