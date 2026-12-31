const fs = require('fs');
const path = require('path');
const vm = require('vm');

const appSource = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');

function createApp() {
    const document = new EventTarget();
    document.getElementById = jest.fn(() => null);
    const window = { innerHeight: 600, getComputedStyle: () => ({ lineHeight: '20px' }) };
    const elements = new Map();
    const keydownListeners = [];
    const documentEvents = {
        keydown(callback) {
            keydownListeners.push(callback);
            document.addEventListener('keydown', callback);
        },
        off(type) {
            if (type === 'keydown') {
                keydownListeners.forEach(callback => document.removeEventListener(type, callback));
            }
        },
    };
    const $ = selector => {
        if (selector === document) {
            return documentEvents;
        }
        if (!elements.has(selector)) {
            const classes = new Set();
            let value = '';
            const element = {
                addClass(name) { classes.add(name); return this; },
                removeClass(name) { classes.delete(name); return this; },
                hasClass(name) { return classes.has(name); },
                show() { return this; },
                focus: jest.fn(),
                val(nextValue) {
                    if (nextValue === undefined) { return value; }
                    value = nextValue;
                    return this;
                },
            };
            elements.set(selector, element);
        }
        return elements.get(selector);
    };

    let app;
    vm.runInNewContext(appSource, {
        document,
        window,
        setTimeout,
        clearTimeout,
        $,
        axios: { get: () => Promise.resolve({ data: undefined }) },
        Class: { extend: methods => methods },
        define: (dependencies, factory) => {
            app = factory(...dependencies.map(name => name === 'jquery' ? $ : name === 'areamap' ? areaMap : undefined));
        },
    });
    app.game = { started: true };
    return { app, document, window, $ };
}

const areaMap = vm.runInNewContext(fs.readFileSync(require.resolve('./areamap'), 'utf8'), {
    define: factory => factory(), document: {createElement: () => ({style: {}, prepend() {}, setAttribute() {}})}
});

function withScenes(data) {
    const scenes = Object.fromEntries(data.scenes.map(s => [s.id, {...s, width: s.w, height: s.h}]));
    return {...data, scenes, getCurrentScene: ({x, y}) => Object.values(scenes).find(s =>
        x / 16 >= s.x && x / 16 < s.x + s.width && y / 16 >= s.y && y / 16 < s.y + s.height)};
}

test('Burrwood charts stop at region borders and mark every quest giver on the right chart', () => {
    const world = withScenes(require('../maps/world_client_burrwood.json'));
    const at = (x, y) => areaMap.region('burrwood', world, {x: x * 16, y: y * 16});
    expect(at(86, 159)).toMatchObject({y: 0, height: 160});
    expect(at(86, 160)).toMatchObject({y: 160, height: 100});
    expect(at(28, 439)).toMatchObject({x: 0, y: 420, width: 57, height: 40});
    expect(at(140, 540)).toMatchObject({y: 500, height: 76});
    expect(at(77, 715).markers[0].name).toContain('The Last Kiln');
    expect(at(10, 942)).toMatchObject({
        x: 0, y: 912, width: 86, height: 56,
        markers: [{name: 'Lavaland · Cinder Orchard', style: 'area-name'}]
    });
    const {staticEntities} = require('../../server/maps/world_server_burrwood.json');
    const entities = require('../../shared/js/mapmakerentities.json');
    const {quests} = require('../../tools/quests/burrwood.json');
    const charts = new Map(Object.values(world.scenes).map(s => {
        const chart = at(s.x, s.y);
        return [chart.key, chart];
    }));
    const pins = [...charts.values()].flatMap(c => c.markers).filter(m => m.portrait);
    const kinds = new Set(quests.map(q => q.npc));
    expect(pins).toHaveLength(kinds.size);
    for (const pin of pins) {
        const id = staticEntities[Math.floor(pin.y) * world.width + Math.floor(pin.x)];
        expect(pin.portrait).toBe('img/1/' + id + '.png');
        expect(kinds.delete(entities.find(e => e.id === id).kind)).toBe(true);
    }
});

test.each(['main', 'taikotown', 'burrwood'])('the %s area map follows the player regardless of preview resolution', mapId => {
    const {app, document} = createApp();
    const map = require('../maps/world_client_' + mapId + '.json');
    const png = fs.readFileSync(path.join(__dirname, '../img/common/miniMap_' + mapId + '.png'));
    const image = {naturalWidth: png.readUInt32BE(16), naturalHeight: png.readUInt32BE(20),
        clientWidth: map.width * 4, clientHeight: map.height * 4};
    expect(image.naturalWidth * map.height).toBe(image.naturalHeight * map.width);
    const panel = {clientHeight: 300};
    const height = mapId === 'burrwood' ? 160 : map.height;
    image.parentElement = {style: {}, dataset: {}, clientHeight: height * 4,
        querySelector: () => ({replaceChildren() {}, append() {}})};
    image.style = {};
    const dot = {style: {}, classList: {toggle() {}}};
    document.getElementById.mockReturnValue(dot);
    document.querySelector = selector => selector.endsWith(' img') ? image : panel;
    app.game = {mapId, map: mapId === 'burrwood' ? withScenes(map) : map, player: {x: 99 * map.tilesize, y: 82 * map.tilesize}};
    app.toggleMiniMap(true);
    expect(parseFloat(dot.style.left)).toBeCloseTo(100 * 99.5 / map.width);
    expect(parseFloat(dot.style.top)).toBeCloseTo(100 * 82.5 / height);
    expect(panel.scrollTop).toBeCloseTo(162);
});

test.each([
    ['farming item selection', '#selection-popup', 'closeSelectionPopup'],
    ['NPC dialogue', '#dialogue-popup', 'closeChoicesPopup'],
])('Enter can open chat after closing %s', (name, selector, closeMethod) => {
    const { app, document, $ } = createApp();
    const otherShortcut = jest.fn();
    $(document).keydown(event => {
        if (event.key === 'Enter') {
            app.showChat();
        }
    });
    $(document).keydown(otherShortcut);

    // Both choosing an item and dismissing its popup use this close method.
    for (let i = 0; i < 2; i++) {
        $(selector).removeClass('hidden').addClass('active');
        app[closeMethod]();
        expect($(selector).hasClass('active')).toBe(false);
        expect($(selector).hasClass('hidden')).toBe(true);
    }

    const enter = new Event('keydown');
    enter.key = 'Enter';
    document.dispatchEvent(enter);

    expect($('#chatbox').hasClass('active')).toBe(true);
    expect($('#chatinput').focus).toHaveBeenCalledTimes(1);
    expect(otherShortcut).toHaveBeenCalledTimes(1);
});

function chatEvent(overrides = {}) {
    return {
        which: 13,
        shiftKey: false,
        stopPropagation: jest.fn(),
        preventDefault: jest.fn(),
        ...overrides,
    };
}

test('Enter sends a long multiline message intact and clears the composer', () => {
    const { app, $ } = createApp();
    app.game.player = {};
    app.game.say = jest.fn();
    app.hideChat = jest.fn();
    const message = 'A'.repeat(1999) + '\n' + 'B'.repeat(2000);
    $('#chatinput').val(message);
    const event = chatEvent();

    app.handleChatKeyboardInput(event);

    expect(app.game.say).toHaveBeenCalledWith(message);
    expect($('#chatinput').val()).toBe('');
    expect(app.hideChat).toHaveBeenCalledTimes(1);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
});

test.each([
    ['Shift+Enter', { shiftKey: true }],
    ['IME composition', { isComposing: true }],
    ['jQuery IME composition', { originalEvent: { isComposing: true } }],
])('%s keeps the draft open and allows text entry', (name, overrides) => {
    const { app, $ } = createApp();
    app.game.say = jest.fn();
    app.hideChat = jest.fn();
    $('#chatinput').val('draft');
    const event = chatEvent(overrides);

    app.handleChatKeyboardInput(event);

    expect(app.game.say).not.toHaveBeenCalled();
    expect(app.hideChat).not.toHaveBeenCalled();
    expect($('#chatinput').val()).toBe('draft');
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
});

test('Escape closes chat without sending or clearing the draft', () => {
    const { app, $ } = createApp();
    app.game.say = jest.fn();
    app.hideChat = jest.fn();
    $('#chatinput').val('draft');
    app.handleChatKeyboardInput(chatEvent({ which: 27 }));
    expect(app.game.say).not.toHaveBeenCalled();
    expect(app.hideChat).toHaveBeenCalledTimes(1);
    expect($('#chatinput').val()).toBe('draft');
});

test('the Send action ignores whitespace-only multiline drafts', () => {
    const { app, $ } = createApp();
    app.game.player = {};
    app.game.say = jest.fn();
    app.hideChat = jest.fn();
    $('#chatinput').val(' \n\t\n');
    app.sendChatMessage();
    expect(app.game.say).not.toHaveBeenCalled();
});

test('the composer grows with text, caps its height, and shrinks when text is removed', () => {
    const { app, document } = createApp();
    const input = { style: {}, scrollHeight: 20 };
    const frame = { offsetHeight: 32 };
    const container = { style: { setProperty: jest.fn() } };
    document.getElementById = id => ({ chatinput: input, chatbox: frame, canvasborder: container })[id];

    app.resizeChatInput();
    expect(input.style.height).toBe('20px');
    expect(input.style.overflowY).toBe('hidden');

    input.scrollHeight = 80;
    app.resizeChatInput();
    expect(input.style.height).toBe('80px');

    input.scrollHeight = 300;
    app.resizeChatInput();
    expect(input.style.height).toBe('120px');
    expect(input.style.overflowY).toBe('auto');

    input.scrollHeight = 20;
    app.resizeChatInput();
    expect(input.style.height).toBe('20px');
    expect(input.style.overflowY).toBe('hidden');
    expect(container.style.setProperty).toHaveBeenLastCalledWith('--chat-composer-height', '32px');
});


test.each([1, 1.5, 2])('mouse coordinates match the canvas at CSS scale %s without parsing transforms', scale => {
    const {app} = createApp();
    app.game = {
        mouse: {},
        renderer: {
            getWidth: () => 960, getHeight: () => 448,
            canvas: {getBoundingClientRect: () => ({left: 50, top: 70, width: 960 * scale, height: 448 * scale})},
        },
    };
    app.setMouseCoordinates({clientX: 50 + 320 * scale, clientY: 70 + 160 * scale});
    expect(app.game.mouse).toEqual({x: 320, y: 160});
    app.setMouseCoordinates({clientX: -10, clientY: -10});
    expect(app.game.mouse).toEqual({x: 0, y: 0});
    app.setMouseCoordinates({clientX: 3000, clientY: 3000});
    expect(app.game.mouse).toEqual({x: 959, y: 447});
});

test('holding the chat shortcut cannot send a saved draft on key repeat', () => {
    const {app, $} = createApp();
    app.sendChatMessage = jest.fn();
    $('#chatinput').val('Unfinished draft');
    const event = chatEvent({originalEvent: {repeat: true}});
    app.handleChatKeyboardInput(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(app.sendChatMessage).not.toHaveBeenCalled();
    expect($('#chatinput').val()).toBe('Unfinished draft');
});

test('a multi-line notice gets extra reading time and a new short message fits in the bar again', () => {
    jest.useFakeTimers();
    try {
        const {app, document} = createApp();
        const classes = new Set();
        const node = {scrollHeight: 75, parentElement: {clientHeight: 45},
            classList: {add: name => classes.add(name), remove: (...names) => names.forEach(name => classes.delete(name))}};
        document.getElementById.mockReturnValue(node);
        app.showMessage('Look for the postmaster by the teal doors and ask about the missing river.');
        jest.advanceTimersByTime(5100);
        expect(classes.has('showing')).toBe(true);
        expect(classes.has('expanded')).toBe(true);
        node.scrollHeight = 45;
        app.showMessage('Ready');
        expect(classes.has('expanded')).toBe(false);
    } finally {
        jest.useRealTimers();
    }
});

test('a later HUD message keeps its own full lifetime and renders player text literally', () => {
    jest.useFakeTimers();
    try {
        const {app, document} = createApp();
        const classes = new Set();
        const status = {classList: {add: name => classes.add(name), remove: name => classes.delete(name)},
            removeAttribute: name => {delete status[name];}};
        document.getElementById.mockReturnValue(status);
        const dismissFirst = app.showMessage('First');
        jest.advanceTimersByTime(4500);
        const message = 'Welcome <img src=x>!';
        app.showMessage(message);
        dismissFirst();
        jest.advanceTimersByTime(600);
        expect(status.textContent).toBe(message);
        expect(status.title).toBe(message);
        expect(classes.has('showing')).toBe(true);
        jest.advanceTimersByTime(4400);
        expect(classes.has('showing')).toBe(false);
        expect(status.title).toBeUndefined();
    } finally {
        jest.useRealTimers();
    }
});
