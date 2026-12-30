const fs = require('fs');
const path = require('path');
const vm = require('vm');

const source = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');

function createApp(reducedMotion = true) {
    let app, playDiagonalWipe, now = 0;
    const nodes = new Map();
    const frames = [];
    let pixels;
    const context = {
        createImageData: (w, h) => ({data: new Uint8ClampedArray(w * h * 4)}),
        putImageData: image => {pixels = image.data;},
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('./diagonalwipe'), 'utf8'), {
        define: factory => {playDiagonalWipe = factory();},
        performance: {now: () => now}, requestAnimationFrame: callback => frames.push(callback),
    });
    const document = {
        createElement(tagName) {
            return {
                tagName, children: [], attributes: {}, listeners: {}, style: {}, inert: false, hidden: false,
                getContext: () => context,
                contains(node) {return this === node || this.children.some(child => child.contains(node));},
                setAttribute(name, value) {this.attributes[name] = value;},
                removeAttribute(name) {delete this.attributes[name];},
                appendChild(child) {
                    this.children.push(child);
                    child.isConnected = true;
                    if (child.id) nodes.set(child.id, child);
                },
                addEventListener(type, callback) {this.listeners[type] = callback;},
                focus: jest.fn(function () {document.activeElement = this;}),
            };
        },
        getElementById: id => nodes.get(id),
    };
    document.body = document.createElement('body');
    const container = document.createElement('div');
    container.id = 'container';
    document.body.appendChild(container);
    const viewport = document.createElement('div');
    viewport.id = 'canvas';
    container.appendChild(viewport);
    const foreground = document.createElement('canvas');
    viewport.appendChild(foreground);
    document.activeElement = foreground;
    const bodyClasses = {removeClass: jest.fn().mockReturnThis(), addClass: jest.fn(), hasClass: jest.fn(() => false)};
    vm.runInNewContext(source, {
        document, setTimeout, clearInterval, console: {error: jest.fn()},
        Class: {extend: value => value},
        define: (names, factory) => {app = factory(...names.map(name => ({
            jquery: () => bodyClasses, diagonalwipe: playDiagonalWipe,
        })[name]));},
    });
    app.game = {renderer: {scale: 2, canvas: {width: 72, height: 48}}};
    app.settings = {getReducedMotion: () => reducedMotion};
    const frameAt = time => {now = time; frames.shift()(time);};
    const mask = () => Array.from(pixels.filter((_, i) => i % 4 === 3));
    return {app, document, container, viewport, foreground, bodyClasses, mask, frameAt, frames};
}

test('reduced-motion travel uses a solid cover and keeps one accessible status overlay', async () => {
    const {app, document, container, foreground, frames} = createApp();
    app.setMapTransition(true);
    const {overlay, status, retry, chooseCharacter} = app.mapTransition;
    expect(overlay.hidden).toBe(false);
    expect(overlay.attributes).toMatchObject({role: 'dialog', 'aria-modal': 'true', 'aria-describedby': status.id});
    expect(status.attributes).toMatchObject({role: 'status', 'aria-live': 'polite'});
    expect(status.textContent).toBe('Loading map…');
    expect(container.inert).toBe(true);
    expect(container.attributes['aria-busy']).toBe('true');
    expect(document.activeElement).toBe(overlay);
    expect(retry.hidden).toBe(true);
    expect(chooseCharacter.hidden).toBe(true);

    app.setMapTransition(true, 'Connecting to map…');
    expect(document.body.children).toHaveLength(2);
    expect(status.textContent).toBe('Connecting to map…');

    expect(app.mapTransition.canvas.style.backgroundColor).toBe('black');
    await app.setMapTransition(false);
    expect(frames).toHaveLength(0);
    expect(overlay.hidden).toBe(true);
    expect(container.inert).toBe(false);
    expect(container.attributes['aria-busy']).toBeUndefined();
    expect(document.activeElement).toBe(foreground);
});

test('the world viewport wipes in six-pixel stairs with a dithered edge while the HUD stays outside the mask', async () => {
    const {app, container, viewport, foreground, document, mask, frameAt} = createApp(false);
    const covered = app.setMapTransition(true, '');
    const {canvas, panel} = app.mapTransition;
    expect(viewport.children).toEqual([foreground, canvas]);
    expect(panel.hidden).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([36, 24]);
    expect(mask().every(alpha => alpha === 0)).toBe(true);
    expect(app.setMapTransition(true, '')).toBe(covered);
    frameAt(275);
    const halfway = mask();
    const block = (x, y) => [0, 1, 36, 37].map(offset => halfway[y * 36 + x + offset]);
    expect(block(0, 0)).toEqual([255, 255, 255, 255]);
    expect(block(24, 0)).toEqual([255, 0, 0, 255]);
    expect(block(18, 6)).toEqual(block(24, 0));
    expect(block(34, 22)).toEqual([0, 0, 0, 0]);
    frameAt(550);
    await covered;
    expect(mask().every(alpha => alpha === 255)).toBe(true);
    const revealed = app.setMapTransition(false);
    frameAt(825);
    expect(mask()).toEqual(halfway.map(alpha => 255 - alpha));
    expect(container.inert).toBe(true);
    frameAt(1100);
    await revealed;
    expect(mask().every(alpha => alpha === 0)).toBe(true);
    expect(canvas.hidden).toBe(true);
    expect(app.isMapTransitionVisible()).toBe(false);
    expect(document.activeElement).toBe(foreground);
});

test('failed travel waits for an explicit retry and returns focus to the loading status', () => {
    const {app, document} = createApp();
    const retryTravel = jest.fn();
    app.setMapTransition(true);
    app.showMapTransitionFailure(retryTravel);
    const {overlay, status, retry, chooseCharacter} = app.mapTransition;
    expect(status.textContent).toBe('Could not load this map. Try again to continue.');
    expect(status.attributes).toMatchObject({role: 'alert', 'aria-live': 'assertive'});
    expect(retry.hidden).toBe(false);
    expect(chooseCharacter.hidden).toBe(false);
    expect(chooseCharacter.href).toBe('https://looperlands.io');
    expect(retryTravel).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(retry);

    retry.onclick();
    expect(retryTravel).toHaveBeenCalledTimes(1);
    expect(retry.onclick).toBeNull();
    expect(retry.hidden).toBe(true);
    expect(chooseCharacter.hidden).toBe(true);
    expect(status.textContent).toBe('Loading map…');
    expect(document.activeElement).toBe(overlay);
});

test('map travel traps Tab and prevents input from reaching game shortcuts', () => {
    const {app, document} = createApp();
    app.setMapTransition(true);
    const {overlay, retry, chooseCharacter} = app.mapTransition;
    const tab = {key: 'Tab', preventDefault: jest.fn(), stopPropagation: jest.fn()};
    overlay.listeners.keydown(tab);
    expect(tab.preventDefault).toHaveBeenCalledTimes(1);
    expect(tab.stopPropagation).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(overlay);

    app.showMapTransitionFailure(jest.fn());
    overlay.listeners.keydown({...tab, shiftKey: true});
    expect(document.activeElement).toBe(chooseCharacter);
    overlay.listeners.keydown(tab);
    expect(document.activeElement).toBe(retry);
    overlay.listeners.keydown(tab);
    expect(document.activeElement).toBe(chooseCharacter);
    const enter = {key: 'Enter', preventDefault: jest.fn(), stopPropagation: jest.fn()};
    overlay.listeners.keydown(enter);
    expect(enter.stopPropagation).toHaveBeenCalledTimes(1);
    expect(enter.preventDefault).not.toHaveBeenCalled();
    const click = {stopPropagation: jest.fn()};
    overlay.listeners.click(click);
    expect(click.stopPropagation).toHaveBeenCalledTimes(1);
});

test('expired travel sessions offer character recovery without a stale retry action', () => {
    const {app, document} = createApp();
    const retryTravel = jest.fn();
    app.showMapTransitionFailure(retryTravel);
    app.showMapTransitionFailure(null, 'Your travel session expired. Choose your character to continue.');
    const {overlay, status, retry, chooseCharacter} = app.mapTransition;
    expect(status.textContent).toBe('Your travel session expired. Choose your character to continue.');
    expect(retry.hidden).toBe(true);
    expect(retry.onclick).toBeNull();
    expect(retryTravel).not.toHaveBeenCalled();
    expect(chooseCharacter.hidden).toBe(false);
    expect(document.activeElement).toBe(chooseCharacter);
    const tab = {key: 'Tab', preventDefault: jest.fn(), stopPropagation: jest.fn()};
    overlay.listeners.keydown(tab);
    expect(document.activeElement).toBe(chooseCharacter);
    overlay.listeners.keydown({...tab, shiftKey: true});
    expect(document.activeElement).toBe(chooseCharacter);
});

test('ending travel before it starts does not mount an overlay or move focus', () => {
    const {app, document, foreground} = createApp();
    app.setMapTransition(false);
    expect(document.body.children).toHaveLength(1);
    expect(document.activeElement).toBe(foreground);
});

test.each([true, false])('starts loading immediately behind the splash (desktop=%s)', desktop => {
    const {app, bodyClasses} = createApp();
    app.isDesktop = desktop;
    app.start = jest.fn();
    app.game.loadMap = jest.fn();
    app.startGame('Looper', 'burrwood');
    expect(app.game.loadMap).toHaveBeenCalledTimes(desktop ? 0 : 1);
    expect(app.start).toHaveBeenCalledWith('Looper');
    expect(bodyClasses.addClass).toHaveBeenCalledWith('game');
    expect(bodyClasses.addClass).not.toHaveBeenCalledWith('started');
});

function boot() {
    const fixture = createApp();
    const {app, document, container} = fixture;
    container.inert = true;
    const splash = document.createElement('section');
    splash.id = 'welcome';
    splash.querySelectorAll = () => ['splash-camp', 'splash-logo'].map(className => ({
        cloneNode: () => ({...document.createElement('div'), className}),
    }));
    splash.getAnimations = () => [];
    splash.remove = jest.fn();
    document.body.appendChild(splash);
    app.clientUpdates = {completeRecovery: jest.fn(), failRecovery: jest.fn()};
    app.showDeath = jest.fn();
    const frame = Promise.withResolvers();
    app.game.renderer.whenTilesetReady = () => Promise.resolve();
    app.game.renderer.whenNextFrameDrawn = () => frame.promise;
    return {...fixture, splash, frame};
}

test('the travel dialog reuses only the art and clears the scene on failure, reveal and local doors', async () => {
    const {app, frame} = boot();
    frame.resolve();
    await app.revealGame();
    await app.setMapTransition(true, 'Traveling to Burrwood…', 'burrwood');
    const {overlay, status, panel, retry} = app.mapTransition;
    const decorations = overlay.children.filter(child => child !== panel);
    expect(decorations.map(node => node.className)).toEqual(['splash-camp', 'splash-logo']);
    expect(decorations.every(node => node.attributes['aria-hidden'] === 'true')).toBe(true);
    expect(overlay.attributes['data-splash']).toBe('burrwood');
    expect(status.textContent).toBe('Traveling to Burrwood…');
    app.showMapTransitionFailure(() => app.setMapTransition(true, 'Traveling to Burrwood…', 'burrwood'));
    expect(overlay.attributes['data-splash']).toBeUndefined();
    expect(status.attributes.role).toBe('alert');
    retry.onclick();
    expect(overlay.attributes['data-splash']).toBe('burrwood');
    await app.setMapTransition(false);
    expect(overlay.attributes['data-splash']).toBeUndefined();
    await app.setMapTransition(true, '');
    expect(overlay.attributes['data-splash']).toBeUndefined();
    expect(panel.hidden).toBe(true);
});

test('the first composite releases input and recovery without waiting for the exit animation', async () => {
    const {app, bodyClasses, container, frame, splash} = boot();
    const exit = Promise.withResolvers();
    splash.getAnimations = () => [{finished: exit.promise}];
    const ready = app.revealGame();
    await Promise.resolve();
    expect(container.inert).toBe(true);
    expect(bodyClasses.addClass).not.toHaveBeenCalled();
    expect(app.clientUpdates.completeRecovery).not.toHaveBeenCalled();

    frame.resolve();
    expect(await ready).toBe(true);
    expect(container.inert).toBe(false);
    expect(bodyClasses.addClass).toHaveBeenCalledWith('started');
    expect(app.clientUpdates.completeRecovery).toHaveBeenCalledTimes(1);
    expect(splash.remove).not.toHaveBeenCalled();
    exit.reject(new Error('Animation cancelled'));
    await new Promise(setImmediate);
    expect(splash.remove).toHaveBeenCalledTimes(1);
});

test.each([false, true])('a failed first frame keeps input locked and offers recovery (update=%s)', async recovering => {
    const {app, bodyClasses, container, frame} = boot();
    app.clientUpdates.recovering = recovering;
    const ready = app.revealGame();
    frame.reject(new Error('Frame timed out'));
    expect(await ready).toBe(false);
    expect(container.inert).toBe(true);
    expect(bodyClasses.addClass).not.toHaveBeenCalled();
    expect(app.clientUpdates.completeRecovery).not.toHaveBeenCalled();
    expect(app.clientUpdates.failRecovery).toHaveBeenCalledTimes(recovering ? 1 : 0);
    expect(app.showDeath).toHaveBeenCalledTimes(recovering ? 0 : 1);
});

test('a disconnect before the first frame keeps the reconnect controls in charge', async () => {
    const {app, container, bodyClasses, frame} = boot();
    const ready = app.revealGame();
    bodyClasses.hasClass.mockImplementation(name => name === 'death');
    frame.resolve();
    expect(await ready).toBe(false);
    expect(container.inert).toBe(true);
});
