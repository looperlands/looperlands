const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
    function element() {
        const classes = new Set();
        return {
            children: [], style: {setProperty(key, value) {this[key] = value;}}, events: {}, textContent: '',
            classList: {toggle(name, on) {if (on) classes.add(name); else classes.delete(name);},
                contains: name => classes.has(name), remove: name => classes.delete(name)},
            append(...items) {this.children.push(...items);},
            prepend(...items) {this.children.unshift(...items);},
            replaceChildren(...items) {this.children = items;},
            get lastChild() {return this.children.at(-1);},
            setAttribute(key, value) {this[key] = value;},
            toggleAttribute(key, on) {this[key] = on;},
            addEventListener(event, fn) {this.events[event] = fn;},
            querySelector() {return this.children[0].children[0];},
            getBoundingClientRect() {return {top: 640, right: 1000};}
        };
    }
    const ids = {companion: {...element(), hidden: true}, 'companion-timer': element()};
    const document = {getElementById: id => ids[id] ||= element(), createElement: element,
        body: element(), addEventListener() {}};
    const context = {document, Date, window: element(), innerWidth: 1024, innerHeight: 768, setInterval, clearInterval};
    const load = (file, define) => vm.runInNewContext(fs.readFileSync(require.resolve(file), 'utf8'), {...context, define});
    const status = load('./companionstatus', factory => factory());
    const art = {render: jest.fn(), cancel: jest.fn(), sources: () => [], companionSources: () => []};
    const Cards = load('./progressioncards', (_, factory) => factory(art, status));
    const app = {storage: {}, settings: {getReducedMotion: () => true}, summonInventoryCompanion: jest.fn(),
        consumableHud: {companionEffects: jest.fn(() => []), clearCompanionEffects: jest.fn()}};
    const game = {started: true, sessionId: 'owner', mapId: 'main', player: {name: 'River', getWeaponName: () => 'sword1'},
        renderStatistics: jest.fn()};
    const cards = new Cards(app, game);
    const update = (extra = {}) => cards.update({avatarLevelInfo: {currentLevel: 40, percentage: '0.00'}, ...extra});
    return {app, game, cards, update, art, slot: ids.companion, timer: ids['companion-timer']};
}

const bot = {name: 'Biscuit', currentLevel: 11, percentage: '68.25', assetId: '0xpet', entityId: 7,
    evolution: {levels: [3, 6, 9, 12], level: 11}};
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('Looper and companion milestones follow their own earned levels, including during a temporary level override', () => {
    const {cards, update, slot} = setup();
    update({avatarEvolution: {level: 4, levels: [4, 17, 40]}, botInfo: bot});
    const {avatar, companion, weapon} = cards.cards;
    expect(avatar.timeline.children[1].children.map(step => step['aria-label'])).toEqual([
        'Level 4 unlocked', 'Level 17 next', 'Level 40 locked'
    ]);
    expect(avatar.timeline.children[2].textContent).toBe('Earned level 4');
    expect(weapon.timeline.hidden).toBe(true);
    expect(companion.timeline.children[0].lastChild.textContent).toBe('Level 12');
    expect(companion.name.textContent).toBe('Biscuit');
    expect(companion.track['aria-valuenow']).toBe('68.25');
    expect(slot.hidden).toBe(false);
    expect(cards.opened.size).toBe(0);
    cards.toggle('companion');
    update({avatarEvolution: {level: 40, levels: [4, 17, 40]}, botInfo: {...bot, assetId: '0xother', evolution: undefined}});
    expect(avatar.timeline.children[0].textContent).toBe('All forms unlocked');
    expect(companion.timeline.hidden).toBe(true);
    expect(companion.timeline.children).toEqual([]);
    update();
    expect(avatar.timeline.hidden).toBe(true);
    expect(slot.hidden).toBe(true);
    expect(companion.el.hidden).toBe(true);
    cards.toggle('companion');
    expect(cards.opened.size).toBe(0);
});

test('companion level and XP share one row without losing fractional progress or leaking the old timeline', () => {
    const {cards, update, slot} = setup();
    update({botInfo: {...bot, name: 'Ribbon 082', currentLevel: 5, percentage: '18.30',
        evolution: {levels: [3, 6, 9, 12], level: 5}}});
    const {front, percent, level, timeline, status} = cards.cards.companion;
    expect(front.children.find(el => el.children.includes(level)).children).toContain(percent);
    expect(percent.textContent).toBe('18.3% XP');
    expect(slot.title).toBe('Ribbon 082 · Lv 5 · 18.3% XP');
    expect(timeline.children[1].children.map(step => step['aria-label'])).toEqual([
        'Level 3 unlocked', 'Level 6 next', 'Level 9 locked', 'Level 12 locked'
    ]);
    expect(status.list.children[0].textContent).toBe('No active buffs');
    cards.toggle('companion');
    expect(slot['aria-expanded']).toBe('true');
    update({botInfo: {...bot, percentage: '68.00', evolution: undefined}});
    expect(percent.textContent).toBe('68% XP');
    expect(timeline.hidden).toBe(true);
    cards.closeAll();
    expect(slot['aria-expanded']).toBe('false');
});

test('the closed HUD prioritizes XP and respects hidden effect timers, while recovery always ends with a manual summon', async () => {
    const {cards, update, app, timer, slot} = setup();
    app.consumableHud.companionEffects.mockReturnValue([
        {id: 'companion:meleeDamageDealt', label: '2x melee damage', seconds: 12, icon: 'img/3/item-m88nluckyclover.png'},
        {id: 'companion:xp', label: '3x XP', seconds: 102, icon: 'img/3/item-m88ngoldclover.png'}
    ]);
    update({botInfo: bot});
    expect(timer.textContent).toBe('1:42');
    expect(timer.children[0].src).toBe('img/3/item-m88ngoldclover.png');
    cards.open('companion');
    const {list, action} = cards.cards.companion.status;
    expect(list.children.map(row => row.children[0].src)).toEqual(['img/3/item-m88nluckyclover.png', 'img/3/item-m88ngoldclover.png']);
    expect(list.children.map(row => row.lastChild.textContent)).toEqual(['0:12', '1:42']);
    app.settings.getEffectTimersEnabled = () => false;
    cards.tick();
    expect(timer.hidden).toBe(true);
    expect(list.children.map(row => row.textContent)).toEqual(['2x melee damage', '3x XP']);
    update({botInfo: {...bot, recoveryMs: 1250}});
    expect(slot['data-recovering']).toBe(true);
    expect(timer.hidden).toBe(false);
    expect(timer.textContent).toBe('0:02');
    expect(action.hidden).toBe(true);
    jest.advanceTimersByTime(1500);
    expect(action.hidden).toBe(false);
    expect(action.textContent).toBe('Summon Biscuit');
    expect(timer.textContent).toBe('Ready');
    expect(app.summonInventoryCompanion).not.toHaveBeenCalled();
    await action.events.click();
    expect(app.summonInventoryCompanion).toHaveBeenCalledWith({nftId: '0xpet'});
    update({botInfo: {...bot, entityId: 8}});
    expect(slot['data-recovering']).toBe(false);
    expect(action.hidden).toBe(true);
});

test('travel clears the old companion card, pending artwork and effects', () => {
    const {app, game, cards, update, slot, art} = setup();
    update({botInfo: bot});
    cards.open('companion');
    game.mapId = 'elsewhere';
    cards.tick();
    expect(slot.hidden).toBe(true);
    expect(art.cancel).toHaveBeenCalledWith(slot);
    expect(cards.opened.size).toBe(0);
    expect(app.consumableHud.clearCompanionEffects).toHaveBeenCalled();
});
