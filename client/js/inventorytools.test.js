const fs = require('fs'), vm = require('vm');
global.Types = {};
const Types = require('../../shared/js/gametypes');

test('tool tags retain inventory-object behavior and include fishing rods', () => {
    for (const id of [Types.Entities.M88NSHOVEL, Types.Entities.M88NWATERCAN]) {
        expect(Types.hasTag(id, 'tool')).toBe(true);
        expect(Types.isTool(String(id))).toBe(true);
        expect(Types.isObject(id)).toBe(true);
        expect(Types.isItem(id)).toBe(true);
        expect(Types.isSpecialItem(id)).toBe(false);
        expect(Types.isDynamicNFT(id)).toBe(false);
    }
    const rod = Types.Entities.NFT_344a35ef18eafc0708b2e42b14443db0990fa39977d9347fb256905cbd5ba819;
    expect(Types.isTool(rod)).toBe(true);
    expect(Types.isSpecialItem(rod)).toBe(true);
    expect(Types.isTool(Types.Entities.M88NSEEDS)).toBe(false);
    expect(Types.isToolOfType('m88nshovel', 'shovel')).toBe(true);
    expect(Types.getToolAnimationSprite(Types.Entities.M88NWATERCAN)).toBe('tool-watering-can');
});

function setup() {
    const document = {createElement: tag => {
        const events = {};
        return {
            tag, value: '', children: [], dataset: {}, classList: {add: jest.fn(), remove: jest.fn(), toggle: jest.fn()},
            style: {setProperty: jest.fn(), removeProperty: jest.fn()},
            setAttribute(key, value) { this[key] = value; },
            addEventListener(name, callback) { events[name] = callback; },
            emit(name, event = {}) { events[name]?.(event); },
            querySelector(selector) {
                return flatten(this).find(child => (child.className || '').split(' ').includes(selector.slice(1)));
            },
            focus() { document.activeElement = this; this.emit('focus'); },
            click() { this.emit('click'); },
            append(...children) { this.children.push(...children); },
            replaceChildren(...children) { this.children = children; },
            replaceWith: jest.fn(), remove: jest.fn()
        };
    }};
    const content = document.createElement('div');
    const flatten = node => [node, ...node.children.flatMap(flatten)];
    const all = () => flatten(content);
    const find = id => all().find(node => node.id === id);
    document.getElementById = id => id === 'inventorycontent' ? content : find(id);
    const $ = () => ({addClass: jest.fn(), removeClass: jest.fn()});
    const axios = {get: jest.fn().mockResolvedValue({data: {}}), post: jest.fn().mockResolvedValue({})};
    let InventoryView, app, slots;
    const renderSpriteSlot = jest.fn().mockResolvedValue(true);
    const context = {document, Types, axios, console: {error: jest.fn()}, Date, setInterval, clearInterval, setTimeout, clearTimeout};
    vm.runInNewContext(fs.readFileSync(require.resolve('./inventoryview'), 'utf8'), {
        ...context, AltNames: require('../../shared/js/altnames'),
        loadAssetSprites: data => data.nftId.replace('0x', 'NFT_'),
        setDynamicNFTIconURL: data => '/assets/' + data.assetType + '/3/' + data.tokenHash + '.png',
        define: (deps, factory) => { InventoryView = factory({renderSpriteSlot, companionSource: key => ({url: '/companion/' + key + '.png'})}); }
    });
    vm.runInNewContext(fs.readFileSync(require.resolve('./app'), 'utf8'), {
        ...context, Class: {extend: methods => methods},
        define: (deps, factory) => { app = factory(...deps.map(id => ({jquery: $, inventoryview: InventoryView})[id])); }
    });
    app.storage = {sessionId: 'test'};
    app.game = {client: {sendEquipInventory: jest.fn()}, player: {switchWeapon: jest.fn()}, msToTime: () => '0:01', renderStatistics: jest.fn()};
    app.settings = {getInventorySlots: () => slots, setInventorySlots: value => { slots = value; }};
    app.hideWindows = () => { if (app.isInventoryVisible) app.hideInventory(); };
    app.cooldownMap = {};
    app.dynamicNFTData = {};
    app.consumeItem = jest.fn();
    app.markCooldownReady = jest.fn();
    app.consumableHud = {extensionSeconds: jest.fn(() => 0), sync: jest.fn(), syncEffects: jest.fn(), tick: jest.fn()};
    const open = data => {
        axios.get.mockResolvedValueOnce({data});
        return app.showInventory();
    };
    return {app, axios, document, open, find, all, renderSpriteSlot};
}

const gold = String(Types.Entities.GOLD);
const items = {
    [gold]: {qty: 3, consumable: true, image: 'item-GOLD', description: 'Consumable resource', effect: 'Restores 50 HP'},
    [Types.Entities.M88NSHOVEL]: {qty: 1, image: 'item-m88nshovel', description: 'Shovel'},
    [Types.Entities.M88NWATERCAN]: {qty: 2, image: 'item-m88nwatercan', description: 'Watering can'},
    [Types.Entities.M88NSEEDS]: {qty: 5, image: 'item-m88nseeds', description: 'Seeds'}
};

test('tagged tools and rods share a section beside items without filtering, duplicating or activating anything', async () => {
    const {app, open, all, find} = setup();
    await open({items, special: [{nftId: 'fishingrod', name: 'Fishing rod', level: 1}]});
    const tools = find('inventory-tools').children;
    expect(tools.map(node => node.id).sort()).toEqual(['item_fishingrod', 'item_' + Types.Entities.M88NSHOVEL,
        'item_' + Types.Entities.M88NWATERCAN].sort());
    expect(find('inventory-items').children).toContain(find('item_' + Types.Entities.M88NSEEDS));
    expect(all().filter(node => node.dataset.item && !node.hidden)).toHaveLength(5);
    find('item_' + Types.Entities.M88NSHOVEL).click();
    expect(find('count_' + Types.Entities.M88NWATERCAN).textContent).toBe(2);
    find('item_' + gold).focus();
    expect(all().find(node => node.className === 'bag-details').textContent).toContain('Restores 50 HP');
    expect(app.consumeItem).not.toHaveBeenCalled();
    expect(app.game.client.sendEquipInventory).not.toHaveBeenCalled();
    expect(app.game.player.switchWeapon).not.toHaveBeenCalled();
});

test('one click reaches a companion even with more gear than fits in a section', async () => {
    const {open, all, find, axios, document} = setup();
    const inventory = Array.from({length: 32}, (_, n) => ({nftId: 'gear' + n, name: 'Gear ' + n}));
    await open({inventory, items, bots: [{nftId: 'NFT_123', name: 'Bud'}]});
    expect(document.activeElement).toBe(find('item_gear0'));
    expect(find('inventory-weapons').children).toHaveLength(32);
    expect(all().some(node => node.dataset.bagFilter)).toBe(false);
    const companion = find('inventory-companions').children[0];
    expect(companion.hidden).toBeFalsy();
    companion.click();
    expect(axios.post).toHaveBeenCalledWith('/session/test/newBot', {botNftId: '0x123'});
});

test('a large category opens to a searchable grid and back restores the overview', async () => {
    const {app, open, all, find, document} = setup();
    const inventory = Array.from({length: 100}, (_, n) => ({nftId: 'gear' + n, name: 'Gear ' + n}));
    await open({inventory, items});
    const heading = all().find(node => node['aria-controls'] === 'inventory-weapons');
    const grid = find('inventory-weapons');
    grid.scrollTop = 500;
    heading.click();
    expect(heading['aria-pressed']).toBe('true');
    expect(find('item_' + gold).hidden).toBe(true);
    expect(grid.children.filter(item => !item.hidden)).toHaveLength(100);
    const search = all().find(node => node.type === 'search');
    search.value = ' Gear 99 ';
    search.emit('input');
    expect(grid.scrollTop).toBe(0);
    expect(grid.children.filter(item => !item.hidden)).toEqual([find('item_gear99')]);
    search.emit('keydown', {key: 'Enter', preventDefault: jest.fn()});
    expect(document.activeElement).toBe(find('item_gear99'));
    expect(app.inventoryView.back()).toBe(true);
    expect(grid.children.filter(item => !item.hidden)).toHaveLength(100);
    expect(app.inventoryView.back()).toBe(true);
    expect(heading['aria-pressed']).toBe('false');
    expect(find('item_' + gold).hidden).toBe(false);
    expect(app.inventoryView.back()).toBe(false);
    expect(app.game.client.sendEquipInventory).not.toHaveBeenCalled();
});

test('searching effects and assigning from the tag never spends a consumable', async () => {
    const {app, open, all, find} = setup();
    await open({items});
    const search = all().find(node => node.type === 'search');
    const tag = name => all().find(node => node.className === 'bag-' + name);
    search.value = '50 hp';
    search.emit('input');
    expect(tag('name').textContent).toBe('Consumable resource');
    tag('assign').click();
    expect(search.disabled).toBe(true);
    find('consumableSlot1').click();
    expect(search.disabled).toBe(false);
    expect(app.settings.getInventorySlots()).toEqual([Number(gold)]);
    find('consumableSlot2').click();
    search.value = 'unknown item';
    search.emit('input');
    expect(tag('action').hidden).toBe(true);
    expect(app.inventoryView.back()).toBe(true);
    expect(app.consumeItem).not.toHaveBeenCalled();
    search.value = 'resource';
    search.emit('input');
    tag('action').click();
    expect(app.consumeItem).toHaveBeenCalledWith(gold);
});

test('direct, two-step, mouse and drag assignments persist slots and never consume an item', async () => {
    const {app, open, find, document} = setup();
    await open({items});
    const consumable = find('item_' + gold);
    consumable.emit('bag-assign', {detail: 2});
    consumable.emit('bag-assign', {detail: 0});
    expect(document.activeElement.id).toBe('consumableSlot1');
    find('consumableSlot3').click();
    find('consumableSlot1').click();
    consumable.click();
    const drop = value => find('consumableSlot4').emit('drop', {preventDefault: jest.fn(), dataTransfer: {getData: () => value}});
    drop('not an item');
    drop(String(Types.Entities.M88NSHOVEL));
    expect(app.settings.getInventorySlots()).toEqual(Array(3).fill(Number(gold)));
    drop(gold);
    expect(app.settings.getInventorySlots()).toEqual(Array(4).fill(Number(gold)));
    expect(app.consumableHud.tick).toHaveBeenCalledTimes(4);
    expect(app.consumeItem).not.toHaveBeenCalled();
    expect(app.isInventoryVisible).toBe(true);
});

test('the detail card keeps the four quick slots below Assign across selections', async () => {
    const {open, all, find} = setup();
    await open({items});
    find('item_' + gold).focus();
    const tag = all().find(node => node['aria-label'] === 'Item details');
    const slots = tag.children.at(-1);
    expect(tag.children.at(-2).hidden).toBe(false);
    expect(tag.children.at(-2).textContent).toBe('Assign slot');
    expect(slots['aria-label']).toBe('Quick slots');
    expect(slots.children).toEqual([1, 2, 3, 4].map(number => find('consumableSlot' + number)));
    find('item_' + Types.Entities.M88NSHOVEL).focus();
    expect(tag.children.at(-1)).toBe(slots);
    await open({inventory: [{nftId: 'sword1'}]});
    expect(find('consumableSlot1')).toBeUndefined();
});

test('back cancels a quick-slot choice and restores focus without using the item', async () => {
    const {app, open, find, document} = setup();
    await open({items});
    const consumable = find('item_' + gold);
    consumable.emit('bag-assign', {detail: 0});
    expect(app.inventoryView.cancelAssignment()).toBe(true);
    expect(document.activeElement).toBe(consumable);
    expect(app.inventoryView.cancelAssignment()).toBe(false);
    expect(app.settings.getInventorySlots()).toBeUndefined();
    expect(app.consumeItem).not.toHaveBeenCalled();
});

test('a cooling consumable can be assigned, but only activated once its cooldown expires', async () => {
    jest.useFakeTimers();
    try {
        const {app, open, find} = setup();
        app.cooldownMap[gold] = Date.now() + 1000;
        await open({items});
        const item = find('item_' + gold);
        item.click();
        item.emit('bag-assign', {detail: 1});
        expect(app.consumeItem).not.toHaveBeenCalled();
        expect(app.settings.getInventorySlots()).toEqual([Number(gold)]);
        jest.advanceTimersByTime(1100);
        expect(app.markCooldownReady).toHaveBeenCalledWith(gold);
        item.click();
        expect(app.consumeItem).toHaveBeenCalledWith(gold);
        expect(app.isInventoryVisible).toBe(false);
        expect(jest.getTimerCount()).toBe(0);
    } finally { jest.useRealTimers(); }
});

test('an evolved companion displays its earned sprite and summons by the original ID alone', async () => {
    const {open, all, find, axios} = setup();
    await open({bots: [{nftId: 'NFT_123', name: 'Bud', level: 8, evolutionSprite: 'grown', dynamicNFTData: {tokenHash: 'base'}}]});
    expect(all().some(node => node.src === '/companion/grown.png')).toBe(true);
    find('item_NFT_123').click();
    expect({...axios.post.mock.calls[0][1]}).toStrictEqual({botNftId: '0x123'});
});

test('calling from the card submits once, keeps the window open and refreshes stats and buffs', async () => {
    const {app, axios} = setup();
    const companion = {nftId: '0x123'};
    app.hideInventory = jest.fn();
    app.hideWindows = jest.fn();
    const first = app.summonInventoryCompanion(companion);
    expect(await app.summonInventoryCompanion(companion)).toBe(false);
    expect(await first).toBe(true);
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(axios.post).toHaveBeenCalledWith('/session/test/newBot', {botNftId: '0x123'});
    expect(app.game.renderStatistics).toHaveBeenCalledTimes(1);
    expect(axios.get).toHaveBeenCalledWith('/session/test/inventory');
    expect(app.consumableHud.syncEffects).toHaveBeenCalledTimes(1);
    expect(app.hideInventory).not.toHaveBeenCalled();
    expect(app.hideWindows).not.toHaveBeenCalled();
});

test('a rejected summon allows retry and a late success cannot refresh the next session', async () => {
    const {app, axios} = setup();
    const companion = {nftId: 'NFT_123'};
    app.showMessage = jest.fn();
    axios.post.mockRejectedValueOnce({response: {data: {error: 'Your companion is recovering.'}}});
    expect(await app.summonInventoryCompanion(companion)).toBe(false);
    expect(app.showMessage).toHaveBeenCalledWith('Your companion is recovering.');
    const retry = app.summonInventoryCompanion(companion);
    app.storage.sessionId = 'next';
    expect(await retry).toBe(false);
    expect(axios.post).toHaveBeenCalledTimes(2);
    expect(app.game.renderStatistics).not.toHaveBeenCalled();
    expect(axios.get).not.toHaveBeenCalled();
});

test('only activation equips a weapon or summons a companion', async () => {
    const {app, axios, open, find} = setup();
    const weapon = {nftId: 'sword1', level: 1, weaponName: 'Sword'};
    const bot = {nftId: 'NFT_123', name: 'Bud', level: 3};
    await open({inventory: [weapon], bots: [bot]});
    expect(app.game.client.sendEquipInventory).not.toHaveBeenCalled();
    find('item_sword1').click();
    expect(app.game.client.sendEquipInventory).toHaveBeenCalledWith(Types.getKindFromString('sword1'), 'sword1');
    expect(app.game.player.switchWeapon).toHaveBeenCalledWith('sword1');
    expect(app.isInventoryVisible).toBe(false);
    await open({bots: [bot]});
    find('item_NFT_123').click();
    expect(axios.post).toHaveBeenCalledWith('/session/test/newBot', {botNftId: '0x123'});
    expect(app.isInventoryVisible).toBe(false);
});

test('closing a loading bag invalidates its response, including after a retry', async () => {
    const {app, axios, open, all} = setup();
    let finish;
    axios.get.mockReturnValueOnce(new Promise(resolve => {finish = resolve;}));
    const old = app.showInventory();
    app.hideInventory();
    axios.get.mockRejectedValueOnce(new Error('offline'));
    await app.showInventory();
    expect(all().some(node => node.textContent === 'Retry')).toBe(true);
    await open({items: {}});
    finish({data: {items}});
    await old;
    expect(all().some(node => node.textContent === 'Your bag is empty.')).toBe(true);
    expect(app.consumableHud.sync).toHaveBeenCalledTimes(1);
});

test('empty sections keep their position and never take initial focus', async () => {
    const {open, all, find, document} = setup();
    await open({items});
    const sections = all().filter(node => node.className === 'bag-grid');
    expect(sections.map(node => node.id)).toEqual(['inventory-weapons', 'inventory-tools', 'inventory-items', 'inventory-companions']);
    expect(sections[0].children[0].textContent).toBe('Empty');
    expect(sections[3].children[0].textContent).toBe('Empty');
    expect(document.activeElement).toBe(find('inventory-tools').children[0]);
});

test('gear shows equipped state, level adjustments, trait, class and XP without changing equipment', async () => {
    const {app, open, all, find} = setup();
    app.game.player.getWeaponName = () => 'sword1';
    app.game.player.canHoldWeapon = false;
    await open({inventory: [{nftId: 'sword1', weaponName: 'Sword', level: 8, normalLevel: 12, xp: 12600, trait: 'speed', class: 'Rare'}],
        special: [{nftId: 'fishingrod', name: 'Willow rod', level: 2, trait: 'Lucky'}]});
    const text = name => all().find(node => node.className === name).textContent;
    expect(text('bag-name')).toBe('Sword');
    expect(text('bag-action')).toBe('Equipped');
    expect(text('bag-meta')).toBe('Level 8 (base 12)');
    expect(text('bag-attribute')).toBe('Trait · Speed');
    expect(text('bag-details')).toContain('between attacks');
    expect(text('bag-notes')).toBe('Rare · 12,600 XP');
    expect(find('weapon-appearance-notice').hidden).toBe(false);
    find('item_fishingrod').focus();
    expect(text('bag-action')).toBe('Equip');
    expect(text('bag-meta')).toBe('Level 2');
    expect(text('bag-attribute')).toBe('Trait · Lucky');
    expect(text('bag-details')).toContain('rarer fish');
    expect(text('bag-notes')).toBe('');
    expect(app.game.client.sendEquipInventory).not.toHaveBeenCalled();
    app.game.player.canHoldWeapon = true;
    app.updateWeaponAppearanceNotice();
    expect(find('weapon-appearance-notice').hidden).toBe(true);
});

test('unlevelled starter gear omits placeholder stats but keeps its trait', async () => {
    const {open, find} = setup();
    await open({inventory: [{nftId: 'axe', weaponName: 'Axe', level: -1, normalLevel: -1, xp: -1, trait: 'regular'}]});
    const axe = find('item_axe');
    expect(axe['aria-label']).toBe('Equip Axe Trait · Regular');
    expect(axe.children.some(child => child.className === 'bag-level')).toBe(false);
});

test('trait names and item effects are searchable without mixing their descriptions or cooldowns', async () => {
    const {app, open, all, find} = setup();
    const text = name => all().find(node => node.className === name).textContent;
    const stew = Types.Entities.GRAVEYARD_STEW;
    await open({special: [{nftId: 'fishingrod', name: 'Willow rod', trait: 'upper_hand'}], items: {
        [stew]: {qty: 4, consumable: true, description: 'The spoon moves.', effect: 'Restores 75 HP', maxCooldown: 30000},
        cobparadisefish: {qty: 2, consumable: 'hp', description: '5% hp', effect: '+5% max health for 10 min'}
    }});
    expect(text('bag-attribute')).toBe('Trait · Upper Hand');
    expect(text('bag-details')).toContain('bullseye');
    const search = all().find(node => node.type === 'search');
    search.value = 'upper hand';
    search.emit('input');
    expect(find('item_fishingrod').hidden).toBe(false);
    search.value = '75 HP';
    search.emit('input');
    expect(text('bag-name')).toBe('Graveyard Stew');
    expect(text('bag-attribute')).toBe('Effect');
    expect(text('bag-details')).toBe('Restores 75 HP');
    expect(text('bag-notes')).toBe('The spoon moves.');
    expect(text('bag-cooldown')).toBe('30s cooldown');
    search.value = 'max health';
    search.emit('input');
    expect(text('bag-name')).toBe('paradise fish');
    expect(text('bag-cooldown')).toBe('');
    expect(text('bag-notes')).toBe('');
    find('item_cobparadisefish').emit('bag-assign', {detail: 1});
    expect(app.settings.getInventorySlots()).toEqual(['cobparadisefish']);
    expect(app.consumeItem).not.toHaveBeenCalled();
});

test('inspecting legacy consumables keeps the effect and full quantity together', async () => {
    const {app, open, all} = setup();
    await open({items: {[gold]: {...items[gold], description: 'Dessert - Restores 75 HP', effect: '', qty: 123}}});
    expect(all().find(node => node.className === 'bag-name').textContent).toBe('Dessert');
    expect(all().find(node => node.className === 'bag-details').textContent).toBe('Restores 75 HP');
    expect(all().find(node => node.className === 'bag-meta').textContent).toBe('123 in your bag');
    expect(app.consumeItem).not.toHaveBeenCalled();
});

test('a missing inventory icon uses the full sprite without replacing the clickable button', async () => {
    const {app, open, find, renderSpriteSlot} = setup();
    await open({inventory: [{nftId: 'snow', level: 37}]});
    const button = find('item_snow'), image = button.children[0];
    expect(renderSpriteSlot).not.toHaveBeenCalled();
    await image.onerror();
    expect(renderSpriteSlot).toHaveBeenCalledWith(expect.objectContaining({className: 'bag-art'}),
        app.game, 'snow', 'img/1/snow.png');
    expect(image.replaceWith).toHaveBeenCalledWith(renderSpriteSlot.mock.calls[0][0]);
    button.click();
    expect(app.game.client.sendEquipInventory).toHaveBeenCalledTimes(1);
});

test('dynamic sheets keep a plain image fallback when the artwork cannot be read', async () => {
    const {app, open, find, renderSpriteSlot} = setup();
    renderSpriteSlot.mockResolvedValue(false);
    const dynamicNFTData = {nftId: '0x123', tokenHash: 'snow', assetType: 'ranged_weapon'};
    await open({inventory: [{nftId: 'NFT_123', dynamicNFTData}]});
    const image = find('item_NFT_123').children[0];
    expect(renderSpriteSlot).toHaveBeenCalledWith(expect.anything(), app.game, 'NFT_123', '/assets/ranged_weapon/1/snow.png');
    await renderSpriteSlot.mock.results[0].value;
    expect(image.src).toBe('/assets/ranged_weapon/1/snow.png');
    expect(image.className).toBe('bag-frame');
});

test('a scene herb is inspectable and a potion stack can be pinned without drinking it', async () => {
    const {open, app, find} = setup();
    const art = {sheet: 'test', columns: 8, rows: 10, row: 0};
    await open({items: {herb_leaf: {name: 'Leaf', qty: 1, art}, 'brew-a': {name: 'Brew', consumable: true, qty: 3, art}}});
    find('item_herb_leaf').click();
    find('consumableSlot1').click();
    find('item_brew-a').click();
    expect(app.settings.getInventorySlots()[0]).toBe('brew-a');
    expect(app.consumeItem).not.toHaveBeenCalled();
    app.consumeSlot(0);
    expect(app.consumeItem).toHaveBeenCalledWith('brew-a');
    app.hideInventory();
});
