const fs = require('node:fs');
const vm = require('node:vm');
const difficulty = require('../../shared/js/piano-difficulty');

function viewFor(file, ...dependencies) {
    let View;
    const document = {activeElement: null};
    vm.runInNewContext(fs.readFileSync(require.resolve(file), 'utf8'), {
        define: (_, factory) => { View = factory(...dependencies); }, document
    });
    const navigateDialog = jest.fn();
    const game = {app: {menuNavigation: {navigateDialog}, settings: {getReducedMotion: () => true}},
        gamepadListener: {isActive: () => true}};
    const view = Object.assign(Object.create(View.prototype), {game, dialog: {}, close: jest.fn()});
    return {view, game, document, navigateDialog};
}

test.each([
    ['beginner', ['x', 'a']],
    ['normal', ['lb', 'x', 'a', 'rb']],
    ['expert', ['lt', 'lb', 'x', 'a', 'rb', 'rt']]
])('the %s piano lane hints match the playable keys and disconnect lifts held notes', (level, buttons) => {
    const {view} = viewFor('./piano-view', {songs: []}, null, difficulty);
    const songBindings = difficulty.bindingsFor(['KeyD', 'KeyF', 'KeyJ', 'KeyK'], level);
    const columns = songBindings.map((_, lane) => ({dataset: {lane}, classList: {add() {}, remove() {}}}));
    Object.assign(view, {
        mode: 'song', seated: true, songBindings, columns, inputs: new Map(),
        find: selector => columns[Number(selector.match(/\d+/)[0])],
        piano: {audio: {elapsed: 120, quiet: jest.fn()}, command: jest.fn(), played: jest.fn()},
        performance: {strike: lane => ({pitch: 60 + lane, heldNote: lane}), lift: jest.fn()}
    });
    expect(view.laneLabels(songBindings)).toEqual(buttons.map(name => name.toUpperCase()));
    for (const button of buttons) view.handleGamepad(button, true);
    expect(view.piano.played.mock.calls).toEqual(buttons.map((_, lane) => ['down', 60 + lane, lane]));
    view.handleGamepad('a', false);
    expect(view.performance.lift).toHaveBeenCalledWith(buttons.indexOf('a'), 120);
    view.resetGamepad();
    expect(view.performance.lift).toHaveBeenCalledTimes(buttons.length);
    expect(view.inputs.size).toBe(0);
    view.handleGamepad('b', true);
    expect(view.piano.command).toHaveBeenCalledWith('stop');
    expect(view.close).not.toHaveBeenCalled();
});

test('piano menus use normal navigation and free play holds the focused key until release', () => {
    const {view, document, navigateDialog} = viewFor('./piano-view', {songs: []}, null, difficulty);
    view.handleGamepad('a', true);
    expect(navigateDialog).toHaveBeenCalledWith(view.dialog, 'a');
    view.mode = 'free';
    const key = document.activeElement = {dataset: {pitch: '60'}};
    view.press = jest.fn();
    view.lift = jest.fn();
    view.handleGamepad('a', true);
    expect(view.press).toHaveBeenCalledWith('a', key);
    document.activeElement = null;
    view.handleGamepad('a', false);
    expect(view.lift).toHaveBeenCalledWith('a');
    view.mode = 'idle';
    view.handleGamepad('b', true);
    expect(view.close).toHaveBeenCalledTimes(1);
});

test('Taiko Live routes spectators to the picker, members to the lanes and only the leader can stop a song', () => {
    const {view, game, navigateDialog} = viewFor('./band-view', {});
    view.band = {game, state: {own: -1, leader: 1}, command: jest.fn(), strike: jest.fn()};
    view.track = {};
    view.handleGamepad('a', true);
    expect(navigateDialog).toHaveBeenCalledWith(view.dialog, 'a');
    view.band.state.own = 0;
    for (const key of ['lb', 'x', 'a', 'rb']) {
        view.handleGamepad(key, true);
        view.handleGamepad(key, false);
    }
    expect(view.band.strike.mock.calls).toEqual([[0], [1], [2], [3]]);
    view.handleGamepad('b', true);
    expect(view.close).toHaveBeenCalledTimes(1);
    expect(view.band.command).not.toHaveBeenCalled();
    view.band.state.own = 1;
    view.handleGamepad('b', true);
    expect(view.band.command).toHaveBeenCalledWith('stop');
});
