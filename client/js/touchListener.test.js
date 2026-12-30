const fs = require('fs');
const vm = require('vm');

function setup(controls) {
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
    const dialogue = {classList: {contains: jest.fn(() => false)}};
    const document = { getElementById: id => id === 'dialogue-popup' ? dialogue : canvas, addEventListener: jest.fn() };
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
    const touch = new TouchListener(game, controls);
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


const contact = (identifier = 7, clientX = 100, clientY = 100) => ({identifier, clientX, clientY});
const nativeTouch = (changed, touches = changed) => ({changedTouches: changed, touches});

function startNative(fire, id = 7) {
    fire('touchstart', nativeTouch([contact(id)]));
}

function endNative(fire, id = 7, x = 100, y = 100) {
    fire('touchend', nativeTouch([contact(id, x, y)], []));
}

test('Android WebView can move using native touch events without pointer events or click', () => {
    const {game, fire, touch} = setup();
    startNative(fire);
    endNative(fire, 7, 150, 200);
    expect(game.app.setMouseCoordinates).toHaveBeenCalledWith(expect.objectContaining({clientX: 150, clientY: 200}));
    expect(game.click).toHaveBeenCalledTimes(1);
    expect(touch.pointerId).toBeNull();
    fire('click');
    expect(game.click).toHaveBeenCalledTimes(1);
});

test('native touchend completes a pointer that never receives pointerup', () => {
    const {game, fire, touch} = setup();
    fire('pointerdown');
    startNative(fire);
    endNative(fire);
    expect(touch.pointerId).toBeNull();
    expect(game.click).toHaveBeenCalledTimes(1);
    fire('pointerup');
    fire('click');
    expect(game.click).toHaveBeenCalledTimes(1);
});

test('normal pointer and native touch events produce exactly one click', () => {
    const {game, fire} = setup();
    fire('pointerdown');
    startNative(fire);
    fire('pointerup');
    endNative(fire);
    fire('click');
    expect(game.click).toHaveBeenCalledTimes(1);
});

test('the second native finger never completes the first gesture', () => {
    const {game, fire, touch} = setup();
    fire('pointerdown');
    startNative(fire);
    fire('touchstart', nativeTouch([contact(8)], [contact(7), contact(8)]));
    fire('touchend', nativeTouch([contact(8)], [contact(7)]));
    expect(game.click).not.toHaveBeenCalled();
    expect(touch.pointerId).toBe(1);
    endNative(fire);
    expect(game.click).toHaveBeenCalledTimes(1);
});

test('legacy drag moves continuously without a tap and cancellation clears momentum', () => {
    const {game, fire, touch} = setup();
    startNative(fire);
    fire('touchmove', nativeTouch([contact(7, 145, 100)]));
    expect(touch.direction).toEqual({dx: 1, dy: 0});
    expect(game.keyboardHandler.handleMovement).toHaveBeenCalledTimes(1);
    fire('touchcancel', nativeTouch([contact(7)], []));
    fire('click');
    expect(game.keyboardHandler.cancelMomentum).toHaveBeenCalledTimes(1);
    expect(game.click).not.toHaveBeenCalled();
    expect(touch.pointerId).toBeNull();
});

test('pointercancel followed by native touchend cannot turn into a click', () => {
    const {game, fire} = setup();
    fire('pointerdown');
    startNative(fire);
    fire('pointercancel');
    endNative(fire);
    fire('click');
    expect(game.click).not.toHaveBeenCalled();
});

test('a held menu dismissal cannot turn into a world tap at release', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    try {
        const {game, fire, blocked} = setup();
        let open = true;
        game.app.menuNavigation = {back: jest.fn(() => {const old = open; open = false; return old;})};
        blocked.mockImplementation(() => open);
        fire('pointerdown');
        startNative(fire);
        now.mockReturnValue(1850);
        fire('pointerup');
        endNative(fire);
        fire('click');
        expect(game.click).not.toHaveBeenCalled();
        fire('pointerdown'); fire('pointerup');
        expect(game.click).toHaveBeenCalledTimes(1);
    } finally { now.mockRestore(); }
});

test('a stale captured pointer cannot swallow the next independent primary gesture', () => {
    const {game, fire, touch, canvas} = setup();
    canvas.setPointerCapture = () => { throw new Error('capture rejected'); };
    fire('pointerdown', {isPrimary: true});
    fire('pointerdown', {pointerId: 2, isPrimary: true});
    expect(touch.pointerId).toBe(2);
    fire('pointerup', {pointerId: 2, isPrimary: true});
    expect(game.click).toHaveBeenCalledTimes(1);
});

test('a native touch menu dismissal is consumed, even when held', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    try {
        const {game, fire, blocked} = setup();
        let open = true;
        game.app.menuNavigation = {back: jest.fn(() => {const old = open; open = false; return old;})};
        blocked.mockImplementation(() => open);
        startNative(fire);
        now.mockReturnValue(2000);
        endNative(fire);
        fire('click');
        expect(game.click).not.toHaveBeenCalled();
        startNative(fire, 8); endNative(fire, 8);
        expect(game.click).toHaveBeenCalledTimes(1);
    } finally { now.mockRestore(); }
});

test('a held pointer-only menu dismissal stays consumed without TouchEvents', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    try {
        const {game, fire, blocked} = setup();
        let open = true;
        game.app.menuNavigation = {back: jest.fn(() => {const old = open; open = false; return old;})};
        blocked.mockImplementation(() => open);
        fire('pointerdown');
        now.mockReturnValue(1850);
        fire('pointerup'); fire('click');
        expect(game.click).not.toHaveBeenCalled();
        fire('pointerdown'); fire('pointerup');
        expect(game.click).toHaveBeenCalledTimes(1);
    } finally { now.mockRestore(); }
});

test('native touchend cannot replay a pointer blocked at the beginning', () => {
    const {game, fire, blocked} = setup();
    blocked.mockReturnValue(true);
    fire('pointerdown'); startNative(fire);
    blocked.mockReturnValue(false);
    endNative(fire); fire('click');
    expect(game.click).not.toHaveBeenCalled();
});

test('a mixed pointer and native touch drag drives one movement interval', () => {
    const {game, fire, touch, setInterval} = setup();
    fire('pointerdown'); startNative(fire);
    fire('pointermove', {clientY: 145});
    fire('touchmove', nativeTouch([contact(7, 100, 145)]));
    expect(setInterval).toHaveBeenCalledTimes(1);
    expect(game.keyboardHandler.handleMovement).toHaveBeenCalledTimes(1);
    endNative(fire, 7, 100, 145);
    expect(touch.updateInterval).toBeNull();
    expect(game.click).not.toHaveBeenCalled();
});

test('an actual mouse click cannot complete an active touch pointer', () => {
    const {game, fire, touch} = setup();
    fire('pointerdown');
    fire('click', {pointerType: 'mouse'});
    expect(touch.pointerId).toBe(1);
    expect(game.click).not.toHaveBeenCalled();
    fire('pointerup');
    expect(game.click).toHaveBeenCalledTimes(1);
});

function setupControls() {
    function element() {
        const listeners = {};
        return {
            dataset: {}, style: {setProperty: jest.fn()},
            addEventListener: (type, fn) => {listeners[type] = fn;},
            fire(type, overrides) {
                const event = {target: this, pointerId: 1, pointerType: 'touch', clientX: 75, clientY: 25,
                    preventDefault: jest.fn(), stopPropagation: jest.fn(), ...overrides};
                listeners[type](event);
                return event;
            },
            closest() {return this;},
        };
    }
    const pad = element(), controls = element();
    pad.getBoundingClientRect = () => ({left: 0, top: 0, width: 150, height: 150});
    controls.getBoundingClientRect = () => ({left: 0, top: 0, right: 600, bottom: 150, width: 600, height: 150});
    pad.setPointerCapture = jest.fn();
    pad.hasPointerCapture = () => true;
    pad.releasePointerCapture = jest.fn();
    controls.querySelector = () => pad;
    controls.parentElement = element();
    const fixture = setup(controls);
    const {game, touch} = fixture;
    game.player = {};
    game.app.menuNavigation = {isSuspended: jest.fn(() => false), back: jest.fn(() => false)};
    game.app.settings = {getOnScreenControls: jest.fn(() => true)};
    Object.assign(game.keyboardHandler, {
        inputHasFocus: () => false, hasOpenPanel: () => false, attack: jest.fn(), interact: jest.fn(),
    });
    touch.layoutControls(true, 1, 1);
    return {...fixture, pad, controls};
}

test.each([
    ['in the D-pad center', 75, 75],
    ['in a D-pad corner', 25, 25],
    ['just outside an arrow', 155, 75],
    ['between the action buttons', 525, 95],
])('a canvas tap %s cannot move the player', (_, clientX, clientY) => {
    const {game, fire} = setupControls();
    const point = {clientX, clientY};
    fire('pointerdown', point);
    fire('pointerup', point);
    fire('click', point);
    expect(game.click).not.toHaveBeenCalled();
    expect(game.keyboardHandler.handleMovement).not.toHaveBeenCalled();
    expect(game.app.enterFullscreenOnFirstTap).not.toHaveBeenCalled();
});

test('a tap that crosses the edge of the controls stays consumed in either direction', () => {
    const {game, fire} = setupControls();
    fire('pointerdown', {clientX: 160});
    fire('pointerup', {clientX: 170});
    fire('touchstart', nativeTouch([contact(7, 170)]));
    endNative(fire, 7, 160);
    expect(game.click).not.toHaveBeenCalled();
});

test.each([
    ['touch', 'touch'],
    ['untyped', undefined],
])('a standalone %s click in the action area cannot reach foreground navigation', (_, pointerType) => {
    const {game, fire} = setupControls();
    const stopImmediatePropagation = jest.fn();
    fire('click', {pointerType, clientX: 525, stopImmediatePropagation});
    expect(stopImmediatePropagation).toHaveBeenCalled();
    expect(game.click).not.toHaveBeenCalled();
});

test('only the current control areas block taps after resizing or hiding the controls', () => {
    const {game, fire, touch, controls} = setupControls();
    const tap = (clientX, clientY) => {
        fire('pointerdown', {clientX, clientY});
        fire('pointerup', {clientX, clientY});
    };
    tap(300, 75);
    expect(game.click).toHaveBeenCalledTimes(1);
    controls.getBoundingClientRect = () => ({left: 0, top: 200, right: 400, bottom: 350, width: 400, height: 150});
    tap(75, 75);
    expect(game.click).toHaveBeenCalledTimes(2);
    tap(300, 275);
    expect(game.click).toHaveBeenCalledTimes(2);
    game.app.settings.getOnScreenControls.mockReturnValue(false);
    touch.layoutControls(true, 1, 1);
    tap(300, 275);
    expect(game.click).toHaveBeenCalledTimes(3);
});

test('the D-pad walks immediately, slides diagonally, rests in the center and releases without a world click', () => {
    const {pad, touch, game, setInterval, clearInterval} = setupControls();
    pad.fire('pointerdown');
    expect(pad.setPointerCapture).toHaveBeenCalledWith(1);
    expect(game.keyboardHandler.handleMovement).toHaveBeenCalledTimes(1);
    expect(touch.direction).toEqual({dx: 0, dy: -1});
    pad.fire('pointermove', {clientX: 125});
    expect(touch.direction).toEqual({dx: 1, dy: -1});
    pad.fire('pointermove', {clientY: 75});
    expect(touch.direction).toEqual({dx: 0, dy: 0});
    pad.fire('pointermove', {clientY: 125});
    expect(touch.direction).toEqual({dx: 0, dy: 1});
    expect(setInterval).toHaveBeenCalledTimes(1);
    pad.fire('pointerup');
    expect(pad.releasePointerCapture).toHaveBeenCalledWith(1);
    expect(clearInterval).toHaveBeenCalledWith(1);
    expect(touch.direction).toEqual({dx: 0, dy: 0});
    expect(game.click).not.toHaveBeenCalled();
});

test('a D-pad press entering fullscreen suppresses the follow-up click without repeating the step', () => {
    const {pad, game, touch} = setupControls();
    const finger = contact(7, 75, 25);
    pad.fire('pointerdown');
    const start = pad.fire('touchstart', nativeTouch([finger]));
    expect(start.preventDefault).toHaveBeenCalled();
    pad.fire('pointerup');
    pad.fire('touchend', nativeTouch([finger], []));
    expect(game.app.enterFullscreenOnFirstTap).toHaveBeenCalledTimes(1);
    expect(game.keyboardHandler.handleMovement).toHaveBeenCalledTimes(1);
    expect(touch.updateInterval).toBeNull();
});

test('second-finger actions and a stray canvas click leave steering in control of the first finger', () => {
    const {pad, touch, game, controls, fire} = setupControls();
    game.getClosestTarget = () => ({id: 42});
    pad.fire('pointerdown');
    const action = {dataset: {action: 'attack'}, classList: {add: jest.fn(), remove: jest.fn()}, closest() {return this;}};
    expect(controls.fire('touchstart', {target: action}).preventDefault).toHaveBeenCalled();
    expect(game.keyboardHandler.attack).toHaveBeenCalledWith({id: 42});
    controls.fire('touchend', {target: action});
    action.dataset.action = 'interact';
    expect(controls.fire('click', {target: action, detail: 1}).stopPropagation).toHaveBeenCalled();
    expect(game.keyboardHandler.interact).toHaveBeenCalledTimes(1);
    fire('click', {pointerId: 2});
    controls.fire('click', {target: pad, pointerId: 2, detail: 1});
    expect(touch.direction.dy).toBe(-1);
    controls.fire('click', {target: pad, detail: 1}); // WebView without pointerup
    expect(touch.updateInterval).toBeNull();
    expect(game.click).not.toHaveBeenCalled();
});

test.each(['pointercancel', 'lostpointercapture', 'blur'])('%s cancels D-pad momentum', reason => {
    const {pad, touch, game, windowHandlers} = setupControls();
    pad.fire('pointerdown');
    if (reason === 'blur') windowHandlers.blur();
    else pad.fire(reason);
    expect(touch.updateInterval).toBeNull();
    expect(game.keyboardHandler.cancelMomentum).toHaveBeenCalledTimes(1);
});

test.each([
    ['suspension', ({game}) => game.app.menuNavigation.isSuspended.mockReturnValue(true)],
    ['a dialogue', ({document}) => document.getElementById('dialogue-popup').classList.contains.mockReturnValue(true)],
    ['a menu', ({game}) => {game.app.menuNavigation.panel = {};}],
    ['desktop layout', ({touch}) => touch.layoutControls(false, 1, 1)],
    ['disabling the setting', ({game, touch}) => {
        game.app.settings.getOnScreenControls.mockReturnValue(false);
        touch.layoutControls(true, 1, 1);
    }],
])('%s hides the buttons and releases any held direction', (_, interrupt) => {
    const fixture = setupControls();
    const {pad, touch, game, controls} = fixture;
    expect(controls.hidden).toBe(false);
    pad.fire('pointerdown');
    interrupt(fixture);
    touch.updateControls();
    expect(controls.hidden).toBe(true);
    expect(touch.direction).toEqual({dx: 0, dy: 0});
    expect(touch.updateInterval).toBeNull();
    touch.activate('interact');
    expect(game.keyboardHandler.interact).not.toHaveBeenCalled();
});

test('a native-only D-pad hold toward the float reels once until release', () => {
    const {pad, touch, game} = setupControls();
    game.player.isFishing = true;
    game.isReelDirection = ({dy}) => dy === 1;
    game.clickFishingBar = jest.fn();
    const finger = contact(12, 75, 125);
    pad.fire('touchstart', nativeTouch([finger]));
    pad.fire('touchmove', nativeTouch([contact(12, 125, 75)]));
    pad.fire('touchmove', nativeTouch([finger]));
    expect(game.clickFishingBar).toHaveBeenCalledTimes(1);
    expect(game.keyboardHandler.handleMovement).not.toHaveBeenCalled();
    pad.fire('touchend', nativeTouch([finger], []));
    expect(touch.pointerId).toBeNull();
});
