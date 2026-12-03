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
