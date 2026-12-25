const fs = require('fs');
const vm = require('vm');

function setup() {
    const handlers = {};
    const windowHandlers = {};
    let captured = null;
    const canvas = {
        addEventListener: (name, fn) => { handlers[name] = fn; },
        setPointerCapture: id => { captured = id; },
        hasPointerCapture: id => captured === id,
        releasePointerCapture: jest.fn(pointerId => {
            captured = null;
            handlers.lostpointercapture({pointerId});
        }),
    };
    const document = { getElementById: () => canvas, addEventListener: jest.fn() };
    const blocked = jest.fn(() => false);
    const game = {
        keyboardHandler: {movementIsBlocked: blocked, handleMovement: jest.fn(), cancelMomentum: jest.fn()},
        app: {enterFullscreenOnFirstTap: jest.fn(), setMouseCoordinates: jest.fn()}, click: jest.fn(),
    };
    const setInterval = jest.fn(() => 1), clearInterval = jest.fn();
    const window = {addEventListener: (name, fn) => {windowHandlers[name] = fn;}, scrollTo: jest.fn()};
    const TouchListener = vm.runInNewContext(`${fs.readFileSync(require.resolve('./touchListener'), 'utf8')}\nTouchListener;`, {
        document, window,
        setInterval, clearInterval, Date,
    });
    const touch = new TouchListener(game);
    const fire = (name, overrides = {}) => handlers[name]({
        pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 100,
        target: {tagName: 'CANVAS'}, preventDefault: jest.fn(), stopImmediatePropagation: jest.fn(), ...overrides,
    });
    return {game, touch, fire, setInterval, clearInterval, blocked, windowHandlers, canvas, window, document};
}

test('repeated portrait taps use the fitted map bounds without scrolling the page on release', () => {
    const {game, fire, window, document, canvas} = setup();
    vm.runInNewContext(fs.readFileSync(require.resolve('./app'), 'utf8'), {
        document, window, Class: {extend: value => value},
        define: (_, factory) => {game.app = Object.create(factory());},
    });
    game.app.game = game;
    game.app.fullscreenAttempted = true;
    game.mouse = {};
    canvas.getBoundingClientRect = () => ({left: 0, top: 10, width: 390, height: 800});
    game.renderer = {canvas, getWidth: () => 480, getHeight: () => 1000};

    for (const clientY of [210, 610]) {
        fire('pointerdown', {clientX: 195, clientY});
        fire('pointerup', {clientX: 195, clientY});
        expect(game.mouse).toEqual({x: 240, y: (clientY - 10) * 1.25});
    }
    expect(game.click).toHaveBeenCalledTimes(2);
    expect(window.scrollTo).not.toHaveBeenCalled();
});

test('tap invokes world click on release, while a drag only drives movement', () => {
    const {game, touch, fire, setInterval, clearInterval} = setup();
    fire('pointerdown');
    expect(game.click).not.toHaveBeenCalled();
    fire('pointerup');
    expect(game.click).toHaveBeenCalledTimes(1);
    game.click.mockClear();
    fire('pointerdown');
    fire('pointermove', {clientX: 130});
    expect(touch.direction).toEqual({dx: 1, dy: 0});
    expect(game.keyboardHandler.handleMovement).toHaveBeenCalledTimes(1);
    fire('pointermove', {clientX: 130});
    expect(setInterval).toHaveBeenCalledTimes(1);
    fire('pointermove', {clientX: 102});
    expect(touch.direction).toEqual({dx: 0, dy: 0});
    fire('pointerup');
    expect(game.click).not.toHaveBeenCalled();
    expect(game.app.enterFullscreenOnFirstTap).toHaveBeenCalledTimes(1);
    expect(clearInterval).toHaveBeenCalledWith(1);
    expect(game.keyboardHandler.cancelMomentum).not.toHaveBeenCalled();
});

test('second finger cannot replace or end the movement finger', () => {
    const {touch, fire, setInterval} = setup();
    fire('pointerdown');
    fire('pointermove', {clientX: 140});
    fire('pointerdown', {pointerId: 2});
    fire('pointermove', {pointerId: 2, clientX: 20});
    fire('pointerup', {pointerId: 2});
    expect(touch.pointerId).toBe(1);
    expect(touch.direction.dx).toBe(1);
    expect(setInterval).toHaveBeenCalledTimes(1);
});

test.each(['pointercancel', 'lostpointercapture', 'blur', 'panel'])('%s clears movement without a world click', type => {
    const {touch, game, fire, blocked, windowHandlers} = setup();
    fire('pointerdown');
    fire('pointermove', {clientY: 130});
    if (type === 'blur') windowHandlers.blur();
    else if (type === 'panel') {blocked.mockReturnValue(true); touch.update();}
    else fire(type);
    expect(touch.pointerId).toBeNull();
    expect(touch.direction).toEqual({dx: 0, dy: 0});
    expect(touch.updateInterval).toBeNull();
    expect(game.keyboardHandler.cancelMomentum).toHaveBeenCalledTimes(1);
    expect(game.click).not.toHaveBeenCalled();
});

test('synthetic click after a drag is suppressed before foreground navigation', () => {
    const {fire} = setup();
    fire('pointerdown');
    fire('pointermove', {clientX: 130});
    fire('pointerup');
    const event = {preventDefault: jest.fn(), stopImmediatePropagation: jest.fn()};
    fire('click', event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(event.stopImmediatePropagation).toHaveBeenCalled();
});

test('mouse and overlay controls do not start touch movement', () => {
    const {touch, fire} = setup();
    fire('pointerdown', {pointerType: 'mouse'});
    fire('pointerdown', {target: {tagName: 'BUTTON'}});
    expect(touch.pointerId).toBeNull();
});

test.each(['touch', 'pen'])('%s can dismiss a HUD panel before the movement guard, without clicking through', pointerType => {
    const {game, touch, fire, blocked} = setup();
    let open = true;
    game.app.menuNavigation = {back: jest.fn(() => {
        const dismissed = open;
        open = false;
        return dismissed;
    })};
    blocked.mockImplementation(() => open);
    fire('pointerdown', {pointerType});
    fire('pointerup', {pointerType});
    expect(open).toBe(false);
    expect(touch.pointerId).toBeNull();
    expect(game.click).not.toHaveBeenCalled();
    const click = {pointerType, preventDefault: jest.fn(), stopImmediatePropagation: jest.fn()};
    fire('click', click);
    expect(click.stopImmediatePropagation).toHaveBeenCalled();
    fire('pointerdown', {pointerType});
    fire('pointerup', {pointerType});
    expect(game.click).toHaveBeenCalledTimes(1);
});

test.each([
    {pointerType: 'touch'},
    {pointerType: 'pen'},
    {pointerType: undefined, sourceCapabilities: {firesTouchEvents: true}},
])('a standalone touch-compatible click reaches world movement: %j', event => {
    const {game, touch, fire} = setup();
    fire('click', event);
    fire('click', event);
    expect(game.app.setMouseCoordinates).toHaveBeenCalledTimes(2);
    expect(game.click).toHaveBeenCalledTimes(2);
    expect(touch.hasTouchInput).toBe(true);
});

test.each([
    {pointerType: 'touch'},
    {pointerType: undefined},
])('a click can complete a pending tap without pointerup: %j', event => {
    const {game, touch, fire} = setup();
    fire('pointerdown');
    fire('click', event);
    expect(game.click).toHaveBeenCalledTimes(1);
    expect(touch.pointerId).toBeNull();
    fire('pointerup');
    expect(game.click).toHaveBeenCalledTimes(1);
});

test('a pointer capture exception does not strand a tap', () => {
    const {game, touch, fire, canvas} = setup();
    canvas.setPointerCapture = () => { throw new Error('capture denied'); };
    expect(() => fire('pointerdown')).not.toThrow();
    fire('click');
    expect(game.click).toHaveBeenCalledTimes(1);
    expect(touch.pointerId).toBeNull();
});

test('a pointer release exception does not strand subsequent taps', () => {
    const {game, touch, fire, canvas} = setup();
    canvas.releasePointerCapture = () => { throw new Error('capture already released'); };
    fire('pointerdown');
    expect(() => fire('pointerup')).not.toThrow();
    expect(touch.pointerId).toBeNull();
    fire('pointerdown');
    fire('pointerup');
    expect(game.click).toHaveBeenCalledTimes(2);
});

test('the compatibility click dismisses a menu without walking through it', () => {
    const {game, fire, blocked} = setup();
    let open = true;
    game.app.menuNavigation = {back: jest.fn(() => {
        const dismissed = open;
        open = false;
        return dismissed;
    })};
    blocked.mockImplementation(() => open);
    fire('click');
    expect(open).toBe(false);
    expect(game.click).not.toHaveBeenCalled();
    fire('click');
    expect(game.click).toHaveBeenCalledTimes(1);
});

test('a touch click while movement is blocked cannot walk', () => {
    const {game, fire, blocked} = setup();
    blocked.mockReturnValue(true);
    fire('click');
    fire('pointerdown');
    blocked.mockReturnValue(false);
    fire('click');
    expect(game.click).not.toHaveBeenCalled();
});

test.each(['pointerup', 'pointercancel', 'lostpointercapture'])(
    'the touch click after %s cannot replay a pointer gesture', type => {
        const {game, fire} = setup();
        fire('pointerdown');
        fire(type);
        fire('click');
        expect(game.click).toHaveBeenCalledTimes(type === 'pointerup' ? 1 : 0);
    }
);

test('a click from a different finger cannot end the movement pointer', () => {
    const {game, touch, fire} = setup();
    fire('pointerdown');
    fire('pointerdown', {pointerId: 2});
    fire('click', {pointerId: 2});
    expect(touch.pointerId).toBe(1);
    expect(game.click).not.toHaveBeenCalled();
    fire('pointerup');
    expect(game.click).toHaveBeenCalledTimes(1);
});

test('a mouse click with no touch is left to foreground navigation', () => {
    const {game, fire} = setup();
    const event = {pointerType: 'mouse', preventDefault: jest.fn(), stopImmediatePropagation: jest.fn()};
    fire('click', event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.stopImmediatePropagation).not.toHaveBeenCalled();
    expect(game.click).not.toHaveBeenCalled();
});

test('a pending drag cannot turn into a tap on a compatibility click', () => {
    const {game, touch, fire} = setup();
    fire('pointerdown');
    fire('pointermove', {clientY: 130});
    fire('click');
    expect(game.click).not.toHaveBeenCalled();
    expect(game.keyboardHandler.handleMovement).toHaveBeenCalledTimes(1);
    expect(touch.pointerId).toBeNull();
    expect(touch.updateInterval).toBeNull();
});

test('a gesture starting on an overlay cannot trigger a fallback world tap', () => {
    const {game, fire} = setup();
    fire('pointerdown', {target: {tagName: 'BUTTON'}});
    fire('click');
    expect(game.click).not.toHaveBeenCalled();
});
