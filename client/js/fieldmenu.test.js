const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
    const key = {dataset: {pad: 'Y'}, textContent: 'Z'};
    const button = {dataset: {action: 'inventory'}, focus: jest.fn(), scrollIntoView: jest.fn()};
    const companionRow = {dataset: {action: 'companion'}, focus: jest.fn(), scrollIntoView: jest.fn(), hidden: true};
    const root = Object.assign(new EventTarget(), {
        hidden: true, querySelectorAll: () => [key], querySelector: selector => selector === 'button' ? button :
            selector === '[data-action="companion"]' ? companionRow : {},
        contains: element => element === button || element === companionRow,
    });
    const panel = {classList: {contains: () => false}};
    const nodes = {
        'field-menu': root, 'field-menu-toggle': {setAttribute: jest.fn()},
        'bar-container': new EventTarget(), 'dialogue-popup': panel, companion: {dataset: {action: 'companion'}, hidden: true},
    };
    const FieldMenu = vm.runInNewContext(fs.readFileSync(require.resolve('./fieldmenu'), 'utf8'), {
        define: factory => factory(), document: {getElementById: id => nodes[id]},
    });
    const app = {
        menuNavigation: {isSuspended: jest.fn(), activePanel: () => panel},
        hideWindows: jest.fn(), hideChat: jest.fn(), progressionCards: {closeAll: jest.fn(), close: jest.fn(), toggle: jest.fn()},
        toggleInventory: jest.fn(), browserFullscreenAvailable: () => false,
    };
    return {menu: new FieldMenu(app), app, key, button, panel, companionRow, nodes};
}

test('a companion appears in the menu when equipped, and Back restores the menu only for that entry', () => {
    const {app, menu, panel, companionRow, nodes} = setup();
    menu.open();
    expect(companionRow.hidden).toBe(true);
    nodes.companion.hidden = false;
    menu.open();
    expect(companionRow.hidden).toBe(false);
    menu.activate(companionRow);
    expect(app.progressionCards.toggle).toHaveBeenCalledWith('companion', undefined);
    expect(menu.back(panel)).toBe(true);
    expect(companionRow.focus).toHaveBeenCalled();
    menu.activate(nodes.companion);
    expect(menu.back(panel)).toBe(false);
});

test.each([['companion', 'companion'], ['character', 'avatar'], ['weapon', 'weapon']])(
    'one tap on %s toggles that card and closes other cards', (action, selected) => {
        const {app, nodes} = setup();
        const cards = app.progressionCards;
        const bar = nodes['bar-container'];
        bar.closest = () => ({dataset: {action}});
        const tap = new Event('click');
        bar.dispatchEvent(tap);
        expect(cards.toggle).toHaveBeenCalledWith(selected, tap);
        expect(cards.close.mock.calls.flat()).toEqual(['avatar', 'weapon', 'companion'].filter(type => type !== selected));
        expect(cards.closeAll).not.toHaveBeenCalled();
    });

test('Show hints closes the menu and uses the same toggle as H', () => {
    const {app, button, menu} = setup();
    const label = {}, hints = {querySelector: () => label, setAttribute: jest.fn()};
    const find = menu.root.querySelector;
    menu.root.querySelector = s => s.includes('hints') ? hints : find(s);
    app.game = {objectiveGuide: {available: () => true, enabled: false, toggle: jest.fn()}};
    menu.open();
    expect(label.textContent).toBe('Show hints');
    button.dataset.action = 'hints';
    menu.activate(button);
    expect(menu.isOpen()).toBe(false);
    expect(app.game.objectiveGuide.toggle).toHaveBeenCalledTimes(1);
    app.game.objectiveGuide.enabled = true;
    menu.open();
    expect(label.textContent).toBe('Hide hints');
});

test('the menu opens the album without firing the shutter', () => {
    const {app, button, menu} = setup();
    app.christmasPostcards = {available: true, openAlbum: jest.fn(), takePhoto: jest.fn()};
    menu.open();
    button.dataset.action = 'album';
    menu.activate(button);
    expect(app.christmasPostcards.openAlbum).toHaveBeenCalledWith(button);
    expect(app.christmasPostcards.takePhoto).not.toHaveBeenCalled();
});

test('back restores the selected row only for an action taken from inside the menu', () => {
    const {app, menu, panel, button} = setup();
    menu.open();
    menu.activate(button);
    expect(menu.isOpen()).toBe(false);
    expect(menu.back(panel)).toBe(true);
    expect(menu.isOpen()).toBe(true);
    expect(button.focus).toHaveBeenCalledTimes(2);
    menu.activate({dataset: {action: 'inventory'}});
    expect(app.toggleInventory).toHaveBeenCalledTimes(2);
    expect(menu.back(panel)).toBe(false);
    expect(menu.isOpen()).toBe(false);
});

test('a later unrelated panel or field dismissal cannot restore an old menu', () => {
    const {menu, panel, button} = setup();
    menu.open();
    menu.activate(button);
    expect(menu.back({})).toBe(false);
    menu.open();
    menu.activate(button);
    menu.forget();
    expect(menu.back(panel)).toBe(false);
});

test('switching input changes hints without activating a selection or bypassing a modal', () => {
    const {app, menu, key, button} = setup();
    menu.setController(true);
    expect(key.textContent).toBe('Y');
    menu.setController(false);
    expect(key.textContent).toBe('Z');
    app.menuNavigation.isSuspended.mockReturnValue(true);
    menu.open();
    menu.activate(button);
    expect(app.toggleInventory).not.toHaveBeenCalled();
    expect(menu.isOpen()).toBe(false);
});

test('browser fullscreen follows the current browser state when the menu reopens', () => {
    const {app, menu} = setup();
    const button = {dataset: {action: 'fullscreen'}};
    const find = menu.root.querySelector;
    menu.root.querySelector = s => s.includes('fullscreen') ? button : find(s);
    menu.open();
    expect(button.hidden).toBe(true);
    app.browserFullscreenAvailable = () => true;
    app.isBrowserFullscreen = () => false;
    app.setBrowserFullscreen = jest.fn();
    menu.open();
    expect(button.textContent).toBe('Full screen');
    menu.activate(button);
    expect(app.setBrowserFullscreen).toHaveBeenCalledWith(true);
    expect(menu.isOpen()).toBe(false);
    app.isBrowserFullscreen = () => true;
    menu.open();
    expect(button.textContent).toBe('Exit full screen');
    menu.activate(button);
    expect(app.setBrowserFullscreen).toHaveBeenLastCalledWith(false);
});
