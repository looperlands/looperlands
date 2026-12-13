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
    return { pad, game, app, listener };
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
