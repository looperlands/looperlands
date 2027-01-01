const fs = require('node:fs');
const vm = require('node:vm');

function connectStandardGamepad() {
    const document = new EventTarget();
    const window = new EventTarget();
    const pad = {
        index: 0,
        mapping: 'standard',
        axes: [0, 0],
        buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
    };
    const game = {
        started: true,
        player: { onPathContinuation: jest.fn() },
        app: { isMapTransitionVisible: () => false },
    };
    const app = { consumeSlot: jest.fn(), settings: { getRenderText: () => true } };
    const context = vm.createContext({
        document,
        Date,
        window,
        navigator: { getGamepads: () => [pad] },
        KeyboardEvent: class extends Event {
            constructor(type, options) {
                super(type, options);
                this.key = String(options.key);
                this.code = String(options.code);
            }
        },
        $: () => ({ hasClass: () => false }),
        console: { log: jest.fn() },
    });
    const loadClass = (name, file) =>
        vm.runInContext(fs.readFileSync(file, 'utf8') + '\n' + name, context);

    const KeyBoardHandler = loadClass('KeyBoardHandler', require.resolve('./keyboardhandler'));
    const GamePadListener = loadClass('GamePadListener', require.resolve('./gamepad'));
    new KeyBoardHandler(game, app);
    const listener = new GamePadListener(game);
    listener.update();
    return { pad, game, app, listener, document, window };
}

test.each([[12, 0], [13, 1], [14, 2], [15, 3]])(
    'standard D-pad button %i consumes zero-based slot %i once per press',
    (button, slot) => {
        const { pad, app, listener } = connectStandardGamepad();

        pad.buttons[button].pressed = true;
        listener.update();
        listener.update();
        expect(app.consumeSlot.mock.calls).toEqual([[slot]]);

        pad.buttons[button].pressed = false;
        listener.update();
        pad.buttons[button].pressed = true;
        listener.update();
        expect(app.consumeSlot.mock.calls).toEqual([[slot], [slot]]);
    },
);

test('world quick slots do not consume items while pinball owns the controller', () => {
    const { pad, game, app, listener } = connectStandardGamepad();
    game.arcadeSession = { blocksWorldGamepad: true };

    pad.buttons[15].pressed = true;
    listener.update();
    expect(app.consumeSlot).not.toHaveBeenCalled();
});

function connectMenus() {
    const state = connectStandardGamepad();
    const {app, game, pad, listener} = state;
    let active = null;
    const nav = {
        setInput(type) {this.input = type;}, activePanel: () => active, isSuspended: () => false,
        back: jest.fn(() => {active = null;}), select: jest.fn(), move: jest.fn(), tab: jest.fn(), assign: jest.fn(),
    };
    const menu = {open: jest.fn(() => {active = {id: 'field-menu'};})};
    game.app.menuNavigation = app.menuNavigation = nav;
    game.app.fieldMenu = menu;
    const button = (i, pressed = true) => {pad.buttons[i].pressed = pressed; listener.update();};
    return {...state, button, menu, nav, show(id) {active = {id};}};
}

test('Start, D-pad and face buttons route to the menu until released after dismissal', () => {
    const {app, menu, button, listener, nav} = connectMenus();
    button(9);
    button(9, false);
    expect(menu.open).toHaveBeenCalledTimes(1);
    expect(listener.isActive()).toBe(true);
    button(15);
    button(0);
    listener.update();
    expect(nav.select).toHaveBeenCalledTimes(1);
    expect(nav.move).toHaveBeenCalledWith({id: 'field-menu'}, 'ArrowRight');
    button(1);
    listener.update();
    expect(nav.back).toHaveBeenCalledTimes(1);
    expect(app.consumeSlot).not.toHaveBeenCalled();
    button(15, false);
    button(15);
    expect(app.consumeSlot).toHaveBeenCalledWith(3);
});

test('bag controls assign items and move focus without using world actions', () => {
    const {show, button, nav, app} = connectMenus();
    show('inventory');
    button(2);
    button(4);
    button(5);
    expect(nav.assign).toHaveBeenCalledWith(0);
    expect(nav.tab.mock.calls.map(([, forward]) => forward)).toEqual([false, true]);
    expect(app.consumeSlot).not.toHaveBeenCalled();
});

test('stick navigation repeats after a delay and requires neutral before resuming movement', () => {
    const {listener, nav, show, pad, button} = connectMenus();
    const press = jest.spyOn(listener, 'simulateKeyPress').mockImplementation(() => {});
    const clock = jest.spyOn(Date, 'now');
    try {
        clock.mockReturnValue(0);
        show('inventory');
        pad.axes = [0.2, 0.9];
        listener.update();
        listener.update();
        expect(nav.move.mock.calls).toEqual([[{id: 'inventory'}, 'ArrowDown']]);
        clock.mockReturnValue(500);
        listener.update();
        expect(nav.move).toHaveBeenCalledTimes(2);
        button(1);
        listener.update();
        expect(press).not.toHaveBeenCalled();
        pad.axes = [0, 0];
        listener.update();
        pad.axes = [0.8, 0];
        listener.update();
        expect(press).toHaveBeenCalledWith('d', 'KeyD');
        listener.disconnect();
        expect(listener.isActive()).toBe(false);
    } finally {clock.mockRestore();}
});

test('holding a quick-slot button through a minigame exit does not consume an item', () => {
    const {game, app, button, listener} = connectMenus();
    game.minigameLoaded = true;
    button(13);
    game.minigameLoaded = false;
    listener.update();
    expect(app.consumeSlot).not.toHaveBeenCalled();
    button(13, false);
    button(13);
    expect(app.consumeSlot).toHaveBeenCalledWith(1);
});

test('opening the menu mid-stride keeps the initial selection until the stick returns to neutral', () => {
    const {listener, nav, pad, button} = connectMenus();
    jest.spyOn(listener, 'simulateKeyPress').mockImplementation(() => {});
    pad.axes = [1, 0];
    listener.update();
    button(9);
    listener.update();
    expect(nav.move).not.toHaveBeenCalled();
    pad.axes = [0, 0];
    listener.update();
    pad.axes = [0, -1];
    listener.update();
    expect(nav.move).toHaveBeenCalledWith({id: 'field-menu'}, 'ArrowUp');
});

test('Start exits the HUD directly and the next fresh stick movement walks', () => {
    const {show, button, nav, pad, listener} = connectMenus();
    const press = jest.spyOn(listener, 'simulateKeyPress').mockImplementation(() => {});
    show('inventory');
    button(9);
    expect(nav.back).toHaveBeenCalledWith({toWorld: true});
    button(9, false);
    pad.axes = [-1, 0];
    listener.update();
    expect(press).toHaveBeenCalledWith('a', 'KeyA');
});

test('a session takes over fresh controls, merges stick and D-pad and hands back a neutral world', () => {
    const {game, pad, button, listener, app, menu} = connectMenus();
    const world = jest.spyOn(listener, 'simulateKeyPress').mockImplementation(() => {});
    pad.axes = [-1, 0];
    button(0);
    const session = game.arcadeSession = {handleGamepad: jest.fn(), resetGamepad: jest.fn()};
    listener.update();
    pad.axes = [0, 0];
    button(0, false);
    expect(session.handleGamepad).not.toHaveBeenCalled();
    expect(listener.heldKeys.size).toBe(0);
    world.mockClear();
    pad.axes = [0.8, 0];
    listener.update();
    button(15);
    pad.axes = [0, 0];
    listener.update();
    button(15, false);
    button(9);
    expect(session.handleGamepad.mock.calls).toEqual([['right', true], ['right', false], ['start', true]]);
    pad.axes = [1, 0];
    button(13);
    game.arcadeSession = null;
    listener.update();
    expect(session.resetGamepad).toHaveBeenCalledTimes(1);
    expect(world).not.toHaveBeenCalled();
    expect(menu.open).not.toHaveBeenCalled();
    expect(app.consumeSlot).not.toHaveBeenCalled();
    pad.axes = [0, 0];
    button(13, false);
    button(13);
    expect(world).toHaveBeenCalledWith('2', 'Digit2');
});

test('the top dialog owns input through a focus change and B does not close the game underneath', () => {
    const {game, document, button, listener} = connectMenus();
    const session = game.arcadeSession = {handleGamepad: jest.fn(), resetGamepad: jest.fn()};
    button(4);
    const modal = {open: true, gamepadSession: {handleGamepad: jest.fn(() => { modal.open = false; })}};
    document.activeElement = {closest: () => modal};
    listener.update();
    document.activeElement = null;
    button(1);
    listener.update();
    button(1, false);
    button(4, false);
    expect(modal.gamepadSession.handleGamepad.mock.calls).toEqual([['b', true]]);
    expect(session.handleGamepad.mock.calls).toEqual([['lb', true]]);
    expect(session.resetGamepad).toHaveBeenCalledTimes(1);
    button(0);
    expect(session.handleGamepad).toHaveBeenLastCalledWith('a', true);
});

test('blur and disconnect cancel held actions without replaying them on focus', () => {
    const {game, window, document, button, listener} = connectMenus();
    const session = game.penguinCrossing = {active: true, handleGamepad: jest.fn(), resetGamepad: jest.fn()};
    button(0);
    window.dispatchEvent(new Event('blur'));
    document.hidden = true;
    button(14);
    document.hidden = false;
    listener.update();
    button(0, false);
    button(14, false);
    expect(session.handleGamepad.mock.calls).toEqual([['a', true]]);
    button(0);
    window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), {gamepad: {index: 0}}));
    expect(session.resetGamepad).toHaveBeenCalledTimes(2);
});

test('Turtle Surfer sends lean changes and waits for the server to return the rider after B', () => {
    const {game, window, document, pad, button, listener} = connectMenus();
    const dialog = Object.assign(new EventTarget(), {
        querySelector: () => dialog, querySelectorAll: () => [],
        showModal() {this.open = true;}, focus() {}, close() {this.open = false;}
    });
    document.getElementById = id => id === 'turtle-surf' ? dialog : null;
    const TurtleSurfer = vm.runInNewContext(fs.readFileSync(require.resolve('./turtlesurfer'), 'utf8'), {
        window, document, AbortController, Types: {Messages: {TURTLE_SURF: 55}},
        define: (_, build) => build(require('../../shared/js/turtlesurf'))
    });
    game.client = {sendMessage: jest.fn()};
    game.renderer = {registerExtension() {}};
    const ride = new TurtleSurfer(game, {x: 37, y: 274, w: 3, contains: () => true});
    const rearm = jest.fn();
    ride.mount(rearm);
    ride.open();
    pad.axes = [-0.8, 0];
    listener.update();
    button(14);
    pad.axes = [0, 0];
    listener.update();
    button(14, false);
    button(15);
    listener.disconnect();
    listener.update();
    button(15, false);
    button(1);
    listener.update();
    expect(game.client.sendMessage.mock.calls.map(([packet]) => packet)).toEqual(
        ['mount', 'left', 'steady', 'right', 'steady', 'leave'].map(action => [55, action]));
    expect(game.arcadeSession).toBe(ride);
    expect(rearm).not.toHaveBeenCalled();
    ride.close();
    expect(rearm).toHaveBeenCalledTimes(1);
    expect(game.minigameLoaded).toBe(false);
});
