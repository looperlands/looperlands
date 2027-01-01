const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
    const nodes = new Map(), window = new EventTarget();
    const document = {getElementById: id => {
        if (!nodes.has(id)) nodes.set(id, element(id));
        return nodes.get(id);
    }};
    function element(id, x = 0, y = 0) {
        const classes = new Set();
        return Object.assign(new EventTarget(), {
            id, dataset: {}, tabIndex: 0, children: [], style: {display: 'none'},
            classList: {contains: name => classes.has(name), add: name => classes.add(name), remove: name => classes.delete(name)},
            getClientRects() {return this.hidden ? [] : [{}];},
            getBoundingClientRect: () => ({left: x, top: y, width: 40, height: 40}),
            focus() {document.activeElement = this;},
            blur() {document.activeElement = document.body;},
            contains(child) {return this.children.includes(child);},
            querySelectorAll() {return this.children;},
            querySelector: () => null, closest: () => null, getAttribute: () => null,
            matches(selector) {return selector === '.item.consumable' && this.consumable || selector.includes('textarea') && this.editable;},
            scrollIntoView: jest.fn(), click: jest.fn(),
        });
    }
    const byId = document.getElementById;
    document.body = document.activeElement = byId('body');
    for (const id of ['shop-confirmation', 'shop-popup', 'new-achievement-popup']) byId(id).classList.add('hidden');
    const root = byId('field-menu');
    root.hidden = byId('population').hidden = byId('chat-profile').hidden = true;
    const fieldMenu = {
        open: jest.fn(() => {root.hidden = false;}), close: jest.fn(() => {root.hidden = true;}),
        back: jest.fn(), forget: jest.fn(), isOpen: () => !root.hidden, setController: jest.fn(),
    };
    const game = {started: true, player: {}, keyboardHandler: {handleBlur: jest.fn()}, touchListener: {reset: jest.fn()}};
    const app = {
        game, fieldMenu, isMapTransitionVisible: () => false, fieldGuide: {}, pointsStore: {}, eventBoard: {},
        progressionCards: {opened: new Set(), temporary: new Set(), cards: {}},
        hideInventory: jest.fn(() => document.body.classList.remove('inventory')),
        hideChat: jest.fn(() => byId('chatbox').classList.remove('active')),
    };
    const MenuNavigation = vm.runInNewContext(fs.readFileSync(require.resolve('./menunavigation'), 'utf8'), {
        define: factory => factory(), window, document, CustomEvent, Event, MutationObserver: class {observe() {}},
    });
    const nav = new MenuNavigation(app, game);
    const press = (key, options = {}) => {
        const event = Object.assign(new Event('keydown', {cancelable: true}), {key, code: key}, options);
        window.dispatchEvent(event);
        nav.panelChanged();
        return event.defaultPrevented;
    };
    return {nav, app, game, byId, element, document, window, root, press};
}

test('menu shortcuts and controller input wait until the splash releases the world', () => {
    const {byId, nav, press, root} = setup();
    byId('container').inert = true;
    expect(nav.isSuspended('gamepad')).toBe(true);
    press('Escape');
    expect(root.hidden).toBe(true);
    byId('container').inert = false;
    press('Escape');
    expect(root.hidden).toBe(false);
});

test('Escape moves focus from the world into the menu and arrow/Tab wrap around available actions', () => {
    const {app, game, element, document, root, press} = setup();
    const bag = element('bag'), journal = element('journal');
    root.children = [bag, Object.assign(element('camera'), {hidden: true}), Object.assign(element('offline'), {disabled: true}), journal];
    expect(press('Tab')).toBe(false);
    expect(press('Escape')).toBe(true);
    expect(game.keyboardHandler.handleBlur).toHaveBeenCalled();
    expect(game.touchListener.reset).toHaveBeenCalled();
    expect(document.activeElement).toBe(bag);
    press('ArrowUp');
    expect(document.activeElement).toBe(journal);
    press('Tab');
    expect(document.activeElement).toBe(bag);
    press('Tab', {shiftKey: true});
    press('Enter');
    expect(journal.click).toHaveBeenCalledTimes(1);
    press('Escape');
    expect(app.fieldMenu.close).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(document.body);
    expect(press('Enter', {repeat: true})).toBe(true);
    expect(press('Enter')).toBe(false);
});

test.each([300, 600])('a %i px progression card opens at the top and keeps the footer reachable', height => {
    const {app, element, nav, document, press} = setup();
    const panel = element('avatar'), close = element('close'), flip = element('flip', 0, height - 40);
    panel.classList.add('lc-card');
    Object.assign(panel, {scrollHeight: height, clientHeight: 400, children: [close, flip]});
    flip.matches = selector => selector.includes('.lc-flip');
    app.progressionCards.cards.avatar = {el: panel};
    app.progressionCards.opened.add('avatar');
    nav.panelChanged();
    if (height > panel.clientHeight) {
        expect(document.activeElement).toBe(close);
        expect(flip.scrollIntoView).not.toHaveBeenCalled();
        press('Tab');
    }
    expect(document.activeElement).toBe(flip);
});

test('the gamepad cycles camera styles while the keyboard keeps native select behavior', () => {
    const {nav, document, byId, element, press} = setup();
    const panel = byId('settings');
    const camera = Object.assign(element('cameraMode'), {
        tagName: 'SELECT', selectedIndex: 3, options: ['smooth', 'standard', 'ahead', 'wide'], editable: true
    });
    const changed = jest.fn();
    camera.addEventListener('change', changed);
    panel.children = [camera];
    document.body.classList.add('settings');
    camera.focus();
    expect(press('ArrowDown')).toBe(false);
    nav.select(panel);
    expect(camera.selectedIndex).toBe(0);
    expect(changed).toHaveBeenCalledTimes(1);
});

test('directional selection, direct slot assignment and Back respect the inventory picker', () => {
    const {app, element, nav, document, byId, press} = setup();
    const bag = byId('inventory'), first = element('first'), potion = element('potion', 0, 60);
    const assignments = [];
    potion.consumable = true;
    potion.addEventListener('bag-assign', event => assignments.push(event.detail));
    bag.children = [first, element('second', 60, 0), potion, element('fourth', 60, 60)];
    app.inventoryView = {back: jest.fn().mockReturnValueOnce(true)};
    document.body.classList.add('inventory');
    nav.panelChanged();
    press('ArrowDown');
    expect(document.activeElement).toBe(potion);
    press('4');
    press('q');
    expect(assignments).toEqual([4, 0]);
    expect(potion.click).not.toHaveBeenCalled();
    press('Escape');
    expect(app.hideInventory).not.toHaveBeenCalled();
    press('Escape');
    expect(app.hideInventory).toHaveBeenCalledTimes(1);
    expect(app.fieldMenu.back).toHaveBeenCalledWith(bag);
});

test('chat text and composition retain native keys, Back dismisses only the innermost layer', () => {
    const {app, nav, byId, element, press} = setup();
    const input = Object.assign(element('chatinput'), {editable: true});
    const chat = byId('chatbox'), emotes = byId('emoteMenu');
    chat.classList.add('active');
    chat.children = [input, byId('chat-emotes')];
    input.focus();
    nav.panelChanged();
    for (const key of [' ', 'Enter', 'ArrowDown', '1', 'c']) expect(press(key)).toBe(false);
    expect(press('Escape', {isComposing: true})).toBe(false);
    emotes.classList.add('active');
    app.setEmotesOpen = jest.fn(() => emotes.classList.remove('active'));
    press('Escape');
    expect(app.hideChat).not.toHaveBeenCalled();
    expect(nav.activePanel()).toBe(chat);
    press('Escape');
    expect(app.hideChat).toHaveBeenCalledTimes(1);
});

test('level-up reveals, modal experiences, and controller source changes respect input ownership', () => {
    const {app, nav, game, byId, press, window, document} = setup();
    const cards = app.progressionCards;
    cards.cards.avatar = {el: byId('card')};
    cards.opened.add('avatar');
    cards.temporary.add('avatar');
    expect(nav.activePanel()).toBeNull();
    cards.temporary.clear();
    expect(nav.activePanel()).toBe(cards.cards.avatar.el);
    cards.opened.clear();
    game.minigameLoaded = true;
    expect(press('Escape')).toBe(false);
    game.minigameLoaded = false;
    game.player.isDead = true;
    expect(press('Escape')).toBe(false);
    game.player.isDead = false;
    byId('dialogue-popup').classList.add('active');
    expect(press('Escape')).toBe(false);
    expect(app.fieldMenu.open).not.toHaveBeenCalled();
    app.fieldMenu.setController.mockClear();
    nav.setInput('gamepad');
    nav.setInput('gamepad');
    press('b', {fromGamepad: true});
    expect(document.body.dataset.menuInput).toBe('gamepad');
    window.dispatchEvent(new Event('pointermove'));
    window.dispatchEvent(new Event('pointermove'));
    expect(app.fieldMenu.setController.mock.calls).toEqual([[true], [false]]);
});

test.each([1, 9])('camera retains native keyboard handling and controller button %i returns to the menu', back => {
    const {app, game, byId, element, document, window, nav, root, press} = setup();
    const camera = byId('christmas-postcard'), close = element('close'), zoom = element('zoom', 0, 60);
    camera.tagName = 'DIALOG';
    root.hidden = false;
    camera.open = true;
    camera.children = [close, zoom];
    camera.close = jest.fn(() => {camera.open = false; document.activeElement = document.body;});
    app.christmasPostcards = {isOpen: () => camera.open};
    close.closest = zoom.closest = selector => selector === 'dialog[open]' ? camera : null;
    close.focus();
    Object.assign(zoom, {tagName: 'SELECT', selectedIndex: 0, options: ['Wide', 'Close'], editable: true});
    const change = jest.fn();
    zoom.addEventListener('change', change);
    expect(press('Escape')).toBe(false);
    expect(press('Tab')).toBe(false);
    expect(camera.close).not.toHaveBeenCalled();

    const pad = {index: 0, axes: [0, 0], buttons: Array.from({length: 16}, () => ({pressed: false}))};
    game.app = app;
    app.menuNavigation = nav;
    const Gamepad = vm.runInNewContext(fs.readFileSync(require.resolve('./gamepad'), 'utf8') + '\nGamePadListener',
        {window, document, navigator: {getGamepads: () => [pad]}});
    const listener = new Gamepad(game);
    const worldPress = jest.spyOn(listener, 'simulateKeyPress');
    listener.update();
    pad.buttons[13].pressed = true;
    listener.update();
    expect(document.activeElement).toBe(zoom);
    pad.buttons[0].pressed = true;
    listener.update();
    expect(zoom.selectedIndex).toBe(1);
    expect(change).toHaveBeenCalledTimes(1);
    pad.buttons[back].pressed = true;
    listener.update();
    expect(camera.close).toHaveBeenCalledTimes(1);
    expect(nav.activePanel()).toBe(root);
    expect(app.fieldMenu.close).not.toHaveBeenCalled();
    expect(worldPress).not.toHaveBeenCalled();
});

test('other native dialogs always retain controller ownership', () => {
    const {nav, app, document, element} = setup();
    const dialog = element('highscores');
    document.activeElement.closest = () => dialog;
    expect(nav.isSuspended('gamepad')).toBe(true);
    app.christmasPostcards = {isOpen: () => true};
    expect(nav.isSuspended('gamepad')).toBe(true);
});

test('a minigame can navigate its own dialog without activating hidden, disabled or inert buttons', () => {
    const {nav, document, element} = setup();
    const dialog = element('puzzle'), first = element('pin'), second = element('hint', 80);
    const inert = element('locked', 40);
    inert.closest = selector => selector === '[inert]' ? dialog : null;
    dialog.children = [first, inert, Object.assign(element('reset', 50), {disabled: true}),
        Object.assign(element('next', 60), {hidden: true}), second];
    first.focus();
    nav.navigateDialog(dialog, 'right');
    expect(document.activeElement).toBe(second);
    nav.navigateDialog(dialog, 'a');
    expect(second.click).toHaveBeenCalledTimes(1);
    nav.navigateDialog(dialog, 'rb');
    expect(document.activeElement).toBe(first);
    nav.navigateDialog(dialog, 'lb');
    expect(document.activeElement).toBe(second);
    nav.navigateDialog(dialog, 'b');
    expect(second.click).toHaveBeenCalledTimes(1);
});

test('a fresh movement key after Back leaves the menu and starts walking on that same keydown', () => {
    const {app, game, nav, root, element, document, window, press} = setup();
    root.children = [element('inventory-action')];
    app.fieldMenu.back.mockImplementation(() => app.fieldMenu.open());
    app.menuNavigation = nav;
    app.settings = {getRenderText: () => true};
    game.player = {onPathContinuation: jest.fn(), gridX: 4, gridY: 6};
    game.click = jest.fn();
    document.addEventListener = jest.fn();
    document.body.tagName = 'BODY';
    const Keyboard = vm.runInNewContext(fs.readFileSync(require.resolve('./keyboardhandler'), 'utf8') + '\nKeyBoardHandler', {
        document, window, console: {log: jest.fn()}, setInterval: jest.fn(),
        $: () => ({hasClass: () => false, filter: () => []}),
    });
    game.keyboardHandler = new Keyboard(game, app);
    document.body.classList.add('inventory');
    nav.panelChanged();
    press('Escape');
    expect(nav.activePanel()).toBe(root);
    press('d', {repeat: true});
    expect(nav.activePanel()).toBe(root);
    window.addEventListener('keydown', event => game.keyboardHandler.handleKeyDown(event));
    press('d');
    expect(nav.activePanel()).toBeNull();
    expect(game.click).toHaveBeenCalledWith({x: 5, y: 6, keyboard: true});
});

test('walking out of the bag skips the parent menu, while editing and modal choices keep their keys', () => {
    const {app, nav, element, document, byId, press} = setup();
    const bag = byId('inventory');
    document.body.classList.add('inventory');
    nav.panelChanged();
    press('a', {ctrlKey: true});
    press('s', {isComposing: true});
    expect(nav.activePanel()).toBe(bag);
    press('W');
    expect(nav.activePanel()).toBeNull();
    expect(app.fieldMenu.back).not.toHaveBeenCalled();

    const chat = byId('chatbox');
    chat.classList.add('active');
    const input = Object.assign(element('chatinput'), {editable: true});
    chat.children = [input];
    input.focus();
    press('s');
    expect(nav.activePanel()).toBe(chat);
    app.hideChat();
    byId('shop-confirmation').classList.remove('hidden');
    press('a');
    expect(nav.activePanel()).toBe(byId('shop-confirmation'));
});
