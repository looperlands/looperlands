const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
    const key = {dataset: {pad: 'Y'}, textContent: 'Z'};
    const button = {dataset: {action: 'inventory'}, focus: jest.fn(), scrollIntoView: jest.fn()};
    const root = Object.assign(new EventTarget(), {
        hidden: true, querySelectorAll: () => [key], querySelector: selector => selector === 'button' ? button : {},
        contains: element => element === button,
    });
    const panel = {classList: {contains: () => false}};
    const nodes = {
        'field-menu': root, 'field-menu-toggle': {setAttribute: jest.fn()},
        'bar-container': new EventTarget(), 'dialogue-popup': panel,
    };
    const FieldMenu = vm.runInNewContext(fs.readFileSync(require.resolve('./fieldmenu'), 'utf8'), {
        define: factory => factory(), document: {getElementById: id => nodes[id]},
    });
    const app = {
        menuNavigation: {isSuspended: jest.fn(), activePanel: () => panel},
        hideWindows: jest.fn(), hideChat: jest.fn(), progressionCards: {closeAll: jest.fn()},
        toggleInventory: jest.fn(),
    };
    return {menu: new FieldMenu(app), app, key, button, panel};
}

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
