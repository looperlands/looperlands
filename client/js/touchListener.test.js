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
        target: {tagName: 'CANVAS'}, preventDefault: jest.fn(), ...overrides,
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
