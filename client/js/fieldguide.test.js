const fs = require('fs');
const path = require('path');
const vm = require('vm');
let Guide;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'fieldguide.js'), 'utf8'), {
    define: (dependencies, factory) => {Guide = factory({}, {bat: {width: 32, height: 48, animations: {idle_down: {row: 8}}}});}
});
const unknown = {id: 'hidden', category: 'monsters', state: 'unknown', name: null, completion: 'defeat'};
const encountered = {...unknown, id: 'known', name: 'Bat', state: 'discovered'};
const completed = {...encountered, id: 'done', state: 'completed'};
test('secret banners queue outside the closed Journal, honour reduced motion and leave with the game', () => {
    jest.useFakeTimers();
    try {
        let Journal;
        const element = () => ({
            children: [], classList: new Set(), setAttribute(key, value) {this[key] = value;},
            append(...items) {this.children.push(...items);}, replaceChildren() {this.children = [];},
            addEventListener() {}, removeEventListener() {}, remove: jest.fn()
        });
        const frame = element(), document = {...element(), body: element(), createElement: element, getElementById: () => frame};
        vm.runInNewContext(fs.readFileSync(require.resolve('./fieldguide'), 'utf8'), {
            document, window: element(), define: (_, factory) => {Journal = factory({}, {});},
            setTimeout, clearTimeout, setInterval, clearInterval
        });
        const settings = {getReducedMotion: () => false};
        const guide = new Journal({settings, game: {started: true}});
        const status = frame.children.find(child => child.role === 'status');
        const banner = () => status.children[0];
        guide.revealSecret('First story', 'Mystery solved');
        guide.revealSecret('Koi');
        expect(guide.root.hidden).toBe(true);
        expect(banner().children.map(el => el.textContent)).toEqual(expect.arrayContaining(['Mystery solved', 'First story']));
        expect(banner().classList.has('fg-secret-animated')).toBe(true);
        settings.getReducedMotion = () => true;
        jest.advanceTimersToNextTimer();
        expect(banner().children.map(el => el.textContent)).toEqual(expect.arrayContaining(['Secret uncovered', 'Koi']));
        expect(banner().classList.has('fg-secret-animated')).toBe(false);
        jest.advanceTimersByTime(5000);
        expect(banner()).toBeUndefined();
        guide.revealSecret('Last story');
        guide.destroy();
        expect(status.remove).toHaveBeenCalled();
        expect(jest.getTimerCount()).toBe(0);
    } finally {jest.useRealTimers();}
});

function revealGuide() {
    let Reveals, Journal, visible;
    const storage = () => {
        const data = new Map();
        return {getItem: key => data.get(key), setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key)};
    };
    const window = {localStorage: storage(), sessionStorage: storage(), IntersectionObserver: class {
        constructor(callback) {visible = (slot, ratio) => callback([{target: slot, isIntersecting: ratio > 0, intersectionRatio: ratio}], this);}
        observe() {} unobserve() {}
    }};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'fieldguidereveals.js'), 'utf8'), {define: factory => {Reveals = factory();}});
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'fieldguide.js'), 'utf8'), {
        window, define: (deps, factory) => {Journal = factory({}, {}, Reveals);}
    });
    const guide = (nftId, f2p = false, sessionId = 'one') => Object.assign(Object.create(Journal.prototype), {
        app: {storage: {nftId, f2p}, sessionId}, view: 'quests', opened: true, load: jest.fn()
    });
    return {guide, window, visible: (slot, ratio) => visible(slot, ratio)};
}
test('unseen monster milestones survive reopening and wait for the matching Guide state', () => {
    const {guide} = revealGuide(), id = 'ab'.repeat(12), first = guide('avatar');
    first.recordMonsters([{id, discovered: true}, {id, completed: true}]);
    expect(first.load).not.toHaveBeenCalled();
    const reopened = guide('avatar'), cues = reopened.monsterReveals();
    expect(cues.forEntry({...unknown, id})).toBeNull();
    expect(cues.forEntry({...completed, category: 'fish', id})).toBeNull();
    expect(guide('another-avatar').monsterReveals().forEntry({...completed, id})).toBeNull();
    const discovery = cues.forEntry({...encountered, id});
    expect(discovery).toEqual({discovered: true, completed: false});
    cues.seen(id, discovery);
    expect(cues.forEntry({...encountered, id})).toBeNull();
    expect(cues.forEntry({...completed, id})).toEqual({discovered: false, completed: true});
    reopened.view = 'field-guide';
    reopened.recordMonsters([{id, completed: true}]);
    expect(reopened.load).toHaveBeenCalledTimes(1);
});
test('scrolling a queued monster into view plays the reveal and stamp once per avatar', () => {
    const h = revealGuide(), guide = h.guide('avatar'), id = '12'.repeat(12);
    guide.recordMonsters([{id, discovered: true, completed: true}]);
    const classes = new Set(['fg-reveal-pending', 'fg-first-encounter', 'fg-first-defeat']);
    const slot = {dataset: {fgFocus: id}, classList: {contains: name => classes.has(name),
        replace(from, to) {classes.delete(from); classes.add(to);}}};
    guide.root = {querySelectorAll: () => [slot], contains: el => el === slot};
    guide.showVisibleReveals();
    h.visible(slot, 0.1);
    expect(classes.has('fg-reveal-playing')).toBe(false);
    expect(h.guide('avatar').monsterReveals().forEntry({...completed, id})).toEqual({discovered: true, completed: true});
    h.visible(slot, 1);
    expect(classes.has('fg-reveal-playing')).toBe(true);
    expect(h.guide('avatar').monsterReveals().forEntry({...completed, id})).toBeNull();
});
test('free-to-play cues follow the session and blocked browser storage still permits a reveal', () => {
    const h = revealGuide(), guest = h.guide('avatar', true), id = 'cd'.repeat(12);
    guest.recordMonsters([{id, discovered: true}]);
    expect(h.guide('avatar', true, 'two').monsterReveals().forEntry({...encountered, id})).toBeNull();
    expect(h.guide('avatar').monsterReveals().forEntry({...encountered, id})).toBeNull();
    Object.defineProperty(h.window, 'localStorage', {get() {throw new Error('Storage blocked');}});
    const offline = h.guide('avatar');
    offline.recordMonsters([{id, discovered: true}]);
    expect(offline.monsterReveals().forEntry({...encountered, id})).toEqual({discovered: true, completed: false});
});
test('Current map shows active and completed local quests without changing the other views', () => {
    const records = [{id: 'local', status: 'IN_PROGRESS', mapIds: ['main']},
        {id: 'shared', status: 'COMPLETED', mapIds: ['main', 'cave']},
        {id: 'other', status: 'IN_PROGRESS', mapIds: ['farm']}, {id: 'unscoped', status: 'IN_PROGRESS'}];
    expect(Guide.filterQuests(records, 'current-map', 'main').map(q => q.id)).toEqual(['local', 'shared']);
    expect(Guide.filterQuests(records, 'current-map', 'cave').map(q => q.id)).toEqual(['shared']);
    expect(Guide.filterQuests(records, 'current-map', 'unknown')).toEqual([]);
    expect(Guide.filterQuests(records, 'IN_PROGRESS', 'main').map(q => q.id)).toEqual(['local', 'other', 'unscoped']);
    expect(Guide.filterQuests(records, 'all', 'main')).toHaveLength(4);
});
test('entry status distinguishes encountering a monster from beating it', () => {
    expect(Guide.status(encountered)).toBe('Encountered');
    expect(Guide.status(completed)).toBe('Defeated');
});
test('receiving a fish does not label it caught', () => {
    expect(Guide.status({...encountered, category: 'fish', completion: 'catch'})).toBe('Obtained · Not caught');
});
function fieldGuidePages(mysteries) {
    let Journal;
    const element = tag => ({
        tag, children: [], dataset: {}, style: {setProperty() {}},
        append(...nodes) {this.children.push(...nodes);},
        hasChildNodes() {return !!this.textContent || this.children.length > 0;},
        setAttribute(key, value) {this[key] = value;},
        addEventListener(event, handler) {this[event] = handler;}
    });
    vm.runInNewContext(fs.readFileSync(require.resolve('./fieldguide'), 'utf8'), {
        document: {createElement: element}, define: (_, factory) => {Journal = factory({}, {});}
    });
    const flatten = item => [item, ...item.children.flatMap(flatten)];
    const guide = Object.assign(Object.create(Journal.prototype), {
        data: {totals: {total: 8, discovered: 4, completed: 3}, mysteries, temporary: true},
        guidePage: 'collection', selected: 'monster',
        section: category => element(category),
        render() {
            const panel = element('section');
            this.renderGuide(panel);
            this.nodes = flatten(panel);
        }
    });
    guide.render();
    return guide;
}
test('the Guide replaces a hint with the answer and crosses off the title only when solved', () => {
    const guide = fieldGuidePages([{title: 'A second voice', hint: 'Call down the well.'}, {title: 'Another hour', answer: 'The clock was slow.'}]);
    const page = key => guide.nodes.find(item => item.dataset.fgFocus === 'page-' + key);
    const descriptions = () => guide.nodes.filter(item => item.tag === 'p').map(item => item.textContent);
    const solved = () => guide.nodes.filter(item => item.tag === 's').map(item => item.textContent);
    expect(page('collection')['aria-pressed']).toBe('true');
    expect(page('mysteries').children[0].textContent).toBe('1 / 2 solved');
    expect(guide.nodes.some(item => item.textContent === '3 / 8 completed')).toBe(true);
    expect(descriptions()).toEqual([]);
    page('mysteries').click();
    expect(guide.selected).toBeNull();
    expect(page('mysteries')['aria-pressed']).toBe('true');
    expect(guide.nodes.some(item => item.textContent === '3 / 8 completed')).toBe(false);
    expect(guide.nodes.some(item => item.textContent === 'A second voice')).toBe(true);
    expect(solved()).toEqual(['Another hour']);
    expect(descriptions()).toEqual(['Call down the well.', 'The clock was slow.']);
    expect(guide.nodes.filter(item => item.className === 'fg-mystery-hint').map(item => item.textContent)).toEqual(['Call down the well.']);
    expect(guide.nodes.some(item => item.textContent?.includes('this session'))).toBe(true);
    guide.data.mysteries[0].answer = 'The well echoed.';
    guide.render();
    expect(guide.nodes.some(item => item.textContent === '2 / 2 solved')).toBe(true);
    expect(solved()).toEqual(['A second voice', 'Another hour']);
    expect(descriptions()).toEqual(['The well echoed.', 'The clock was slow.']);
    expect(guide.nodes.some(item => item.className === 'fg-mystery-hint')).toBe(false);
    page('collection').click();
    expect(descriptions()).toEqual([]);
    expect(page('mysteries').children[0].textContent).toBe('2 / 2 solved');
    expect(guide.nodes.some(item => item.textContent === '3 / 8 completed')).toBe(true);
});
test('entries without hints retain focusable titles in server order without empty descriptions', () => {
    const guide = fieldGuidePages([{title: 'The attic'}, {title: 'An early train'}]);
    guide.nodes.find(item => item.dataset.fgFocus === 'page-mysteries').click();
    const rows = guide.nodes.filter(item => item.tag === 'li');
    expect(rows.map(row => row.children[1].textContent)).toEqual(['The attic', 'An early train']);
    expect(rows.every(row => row.tabIndex === 0)).toBe(true);
    expect(guide.nodes.some(item => item.textContent === '0 / 2 solved')).toBe(true);
    expect(guide.nodes.filter(item => item.tag === 's' || item.tag === 'p')).toEqual([]);
});
test.each([undefined, []])('maps without mysteries (%j) keep the original collection without extra controls', mysteries => {
    const {nodes} = fieldGuidePages(mysteries);
    expect(nodes.some(item => item.tag === 'nav')).toBe(false);
    expect(nodes.map(item => item.tag)).toEqual(expect.arrayContaining(['items', 'fish', 'monsters']));
});
test('tall sprite frames fit the slot without revealing other rows of the atlas', () => {
    const style = Guide.spriteStyle('bat');
    expect(style.height).toBe('48px');
    expect(style.backgroundPosition).toBe('0px -384px');
    expect(Number(style.transform.slice(6, -1)) * 48).toBeLessThanOrEqual(40);
    expect(Guide.spriteStyle('missing')).toBeNull();
    const enlarged = Guide.spriteStyle('bat', 128, 4);
    expect(Number(enlarged.transform.slice(6, -1)) * 48).toBe(128);
    expect(enlarged.backgroundPosition).toBe(style.backgroundPosition);
});
test('only supported quest medals reference the existing atlas', () => {
    expect(Guide.medalStyle(3)).toEqual({backgroundPosition: '-48px -222px'});
    expect(Guide.medalStyle(20)).toEqual({backgroundPosition: '-264px -274px'});
    for (const invalid of [undefined, null, 0, -1, 21, '3', 1.5]) expect(Guide.medalStyle(invalid)).toBeNull();
});
test('entry details float beside the tile and flip left at the viewport edge', () => {
    const tile = {left: 100, right: 156, top: 180, bottom: 236, width: 56};
    expect(Guide.popoverPosition(tile, {width: 280, height: 180}, {width: 1000, height: 700})).toEqual({left: 164, top: 180});
    expect(Guide.popoverPosition({...tile, left: 900, right: 956}, {width: 280, height: 180}, {width: 1000, height: 700})).toEqual({left: 612, top: 180});
});
test('narrow-screen details fit above or below their tile and stay inside the viewport', () => {
    const tile = {left: 124, right: 180, top: 250, bottom: 306, width: 56};
    expect(Guide.popoverPosition(tile, {width: 276, height: 180}, {width: 300, height: 500})).toEqual({left: 12, top: 62});
    expect(Guide.popoverPosition({...tile, top: 20, bottom: 76}, {width: 276, height: 180}, {width: 300, height: 500})).toEqual({left: 12, top: 84});
});
test('the fixed Journal uses its own scroll containers for clipping, independent of page scrolling', () => {
    let Loaded;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'fieldguide.js'), 'utf8'), {
        define: (dependencies, factory) => {Loaded = factory({}, {});},
        document: {documentElement: {clientWidth: 900}}, window: {innerHeight: 600},
        getComputedStyle: () => ({overflowX: 'auto', overflowY: 'auto'})
    });
    let tile = {left: 55, right: 111, top: 424, bottom: 480, width: 56};
    const details = {style: {}, getBoundingClientRect: () => ({width: 280, height: 250})};
    const root = {parentElement: {getBoundingClientRect: () => {throw new Error('Page clipping must not affect a fixed overlay');}},
        querySelector: selector => selector === '.fg-selected' ? anchor : details};
    const column = {parentElement: root, getBoundingClientRect: () => ({left: 53, right: 318, top: 164, bottom: 487})};
    const anchor = {parentElement: column, getBoundingClientRect: () => tile};
    Loaded.prototype.positionDetails.call({root, opened: true});
    expect(details.hidden).toBe(false);
    expect(details.style.left).toBe('119px');
    tile = {...tile, top: 80, bottom: 136};
    Loaded.prototype.positionDetails.call({root, opened: true});
    expect(details.hidden).toBe(true);
});
test('a response from the previous map cannot appear after the player changes map', async () => {
    const source = fs.readFileSync(path.join(__dirname, 'fieldguide.js'), 'utf8');
    let resolve, Loaded;
    vm.runInNewContext(source, {define: (dependencies, factory) => {Loaded = factory({}, {});}, axios: {get: () => new Promise(done => {resolve = done;})}});
    const instance = Object.create(Loaded.prototype);
    Object.assign(instance, {opened: true, request: 0, mapId: 'first', app: {sessionId: 'session', game: {mapId: 'first'}}, render: jest.fn()});
    const request = instance.load();
    instance.app.game.mapId = 'second';
    resolve({data: {map: 'first', entries: []}});
    await request;
    expect(instance.data).toBeUndefined();
    expect(instance.render).not.toHaveBeenCalled();

    instance.guidePage = 'mysteries';
    const next = instance.load();
    resolve({data: {map: 'second', entries: []}});
    await next;
    expect(instance.guidePage).toBe('collection');
});
test('Escape closes the guide and keyboard events never reach movement handlers', () => {
    const guide = {opened: true, close: jest.fn()};
    const event = {key: 'Escape', preventDefault: jest.fn(), stopImmediatePropagation: jest.fn()};
    Guide.prototype.keyboard.call(guide, event);
    expect(guide.close).toHaveBeenCalled();
    expect(event.stopImmediatePropagation).toHaveBeenCalled();
});
test('Journal shortcuts switch between Quests and Field Guide and preserve text input', () => {
    const guide = {opened: true, view: 'field-guide', switchView: jest.fn(), close: jest.fn()};
    const event = {key: 'x', target: {matches: () => false}, preventDefault: jest.fn(), stopImmediatePropagation: jest.fn()};
    Guide.prototype.keyboard.call(guide, event);
    expect(guide.switchView).toHaveBeenCalledWith('quests');
    guide.view = 'quests';
    Guide.prototype.keyboard.call(guide, event);
    expect(guide.close).toHaveBeenCalled();
    guide.switchView.mockClear(); guide.close.mockClear();
    event.target.matches = () => true;
    Guide.prototype.keyboard.call(guide, event);
    expect(guide.close).not.toHaveBeenCalled();
    expect(guide.switchView).not.toHaveBeenCalled();
});
function renderQuest(quest, {sprites = {}, Types, mapId = 'burrwood', sceneId, setupElement, clock = 0, sky, photoStore, onOpen} = {}) {
    let Journal, notebook, couriers;
    const element = () => ({
        children: [], dataset: {}, style: {setProperty() {}}, classList: {add() {}},
        append(...nodes) {this.children.push(...nodes);},
        replaceChildren(...nodes) {this.children = nodes;},
        setAttribute(name, value) {this[name] = value;},
        addEventListener(name, callback) {this[name] = callback;}
    });
    const document = {createElement(tag) {
        const child = element();
        setupElement?.(tag, child);
        return child;
    }};
    vm.runInNewContext(fs.readFileSync(require.resolve('./courier-journal'), 'utf8'), {
        document, define: (_, factory) => {couriers = factory(require('./couriers-worker'), {
            enabled: game => game.trail !== false, setEnabled: (game, enabled) => {game.trail = enabled;}
        });}
    });
    vm.runInNewContext(fs.readFileSync(require.resolve('./sky-notebook'), 'utf8'), {
        document, URL,
        define: (_, factory) => {notebook = factory(require('./burrwoodsky-worker'), require('./worldtime-worker'), photoStore);}
    });
    vm.runInNewContext(fs.readFileSync(require.resolve('./fieldguide'), 'utf8'), {
        document, Types, define: (_, factory) => {Journal = factory({}, sprites, null, notebook, couriers, null, require('./burrwood-moments-worker'));}
    });
    const panel = element();
    const game = {mapId, player: {getScene: () => ({id: sceneId})}, getWorldTime: () => clock, worldAmbience: {config: {sky}}};
    const journal = {quests: [quest], questFilter: 'all', app: {game}};
    Journal.prototype.renderQuests.call(journal, panel);
    onOpen?.(journal);
    const flatten = item => [item, ...item.children.flatMap(flatten)];
    return flatten(panel);
}

test('a quest completed on an older save keeps its ending without offering later additions as tasks', () => {
    const all = renderQuest({id: 'old', name: 'Old job', status: 'COMPLETED', desc: 'The sluice is open.', amount: 2, progressCount: 1,
        objectives: [{label: 'Find the keeper', count: 1, amount: 1, done: true}, {label: 'Retrieve washers', count: 0, amount: 1, done: false}]});
    const text = all.map(node => node.textContent).join(' ');
    expect(text).toContain('The sluice is open.');
    expect(text).toContain('Find the keeper');
    expect(text).not.toMatch(/Retrieve washers|2 \/ 2|Next step/);
});

test('multi-line dialogue keeps its sentence breaks without HTML or extra punctuation', () => {
    const all = renderQuest({id: 'fishing', name: 'Fishing', status: 'COMPLETED', level: 8,
        longDesc: ['Talk to <b>the angler</b>.', 'Bring a rod.<br />Meet by the pier.']});
    const text = all.map(node => node.textContent);
    expect(text).toContain('Talk to the angler.\nBring a rod.\nMeet by the pier.');
    expect(text).toContain('Level 8');
});

test('an active objective keeps its count beside the direction without listing the same step twice', () => {
    const desc = 'Gather the spare gears.';
    const all = renderQuest({id: 'gear', name: 'Repair', status: 'IN_PROGRESS', desc,
        objectives: [{label: desc, count: 2, amount: 3, done: false}, {label: 'Talk to Pike.', count: 0, amount: 1, done: false}]});
    const text = all.map(node => node.textContent).filter(Boolean);
    expect(text.filter(value => value === desc)).toHaveLength(1);
    expect(text).toEqual(expect.arrayContaining(['Next step', '2 / 3', 'Talk to Pike.', '0 / 1']));
});

test('a ready quest shows the return direction and retains the earned objective counts', () => {
    const all = renderQuest({id: 'gear', name: 'Repair', status: 'IN_PROGRESS', readyToReport: true,
        desc: 'Return to Pike.', objectives: [{label: 'Gather the spare gears.', count: 3, amount: 3, done: true}]});
    const text = all.map(node => node.textContent);
    expect(text).toEqual(expect.arrayContaining(['Ready to report', 'Return to Pike.', '3 / 3']));
    expect(text).not.toContain('Next step');
});

test('a portrait grid keeps saved sightings and offers individual hints for the missing photos', () => {
    const quest = require('../../tools/quests/burrwood.json').quests.find(q => q.id === 'BURR_PHOTOS');
    const objectives = quest.objectives.map((o, i) => ({...o, amount: 1, done: i < 2}));
    const all = renderQuest({id: quest.id, name: quest.name, status: 'IN_PROGRESS', objectives});
    const cards = all.find(x => x.className === 'journal-portraits').children;
    expect(cards).toHaveLength(16);
    expect(cards.filter(c => c.className.includes('taken'))).toHaveLength(2);
    const hint = all.find(x => x.className === 'journal-portrait-hint');
    expect(hint.textContent).toBe(objectives[2].label);
    cards.at(-1).click();
    expect(hint.textContent).toBe(objectives.at(-1).label);
    expect(cards.at(-1)['aria-pressed']).toBe('true');
    for (const card of cards) expect(fs.existsSync(__dirname + '/../' + card.children[0].src)).toBe(true);
});

test('A Quiet Second keeps its chosen directions as watch windows change and credits only saved photos', () => {
    const {quest: book} = require('../../server/js/quests/a-quiet-second');
    const objectives = book.objectives.map(s => ({...s, done: s.id === 'swift'}));
    const quest = {...book, status: 'IN_PROGRESS', objectives};
    let journal;
    const clock = hour => require('./worldtime-worker').duration * hour / 24;
    const page = renderQuest(quest, {clock: clock(6.5), onOpen: j => {journal = j;}});
    expect(page.find(el => el.className === 'journal-icon').dataset.emblem).toBe('camera');
    expect(page.find(el => el.className === 'journal-illustration').dataset.scene).toBe('moments');
    expect(fs.existsSync(path.join(__dirname, '../img/journal/moments.png'))).toBe(true);
    const cards = page.find(el => el.className === 'journal-portraits').children;
    const hint = page.find(el => el.className === 'journal-portrait-hint');
    expect(cards.filter(card => card.className.includes('taken'))).toHaveLength(1);
    for (const [i, step] of objectives.entries()) {
        const card = cards[i];
        const art = fs.readFileSync(path.join(__dirname, '..', card.children[0].src));
        expect(art.toString('ascii', 1, 4)).toBe('PNG');
        expect(card['aria-label']).toContain(step.done ? 'Taken' : 'To find');
        card.click();
        expect(hint.textContent).toBe(step.label);
    }
    const watch = id => cards[objectives.findIndex(o => o.id === id)].children.at(-1).textContent;
    expect(watch('stag')).toBe('Watch now');
    expect(watch('deep')).toBe('Any time');
    expect(watch('hollow')).toBe('19:00–05:00 · Snow-free only');
    expect(cards.at(-1)['aria-label']).toContain('Snow-free only');
    journal.app.game.getWorldTime = () => clock(1);
    journal.notebook.update();
    expect(watch('stag')).toBe('06:20–06:40 / 17:20–17:40');
    expect(watch('hollow')).toBe('Watch now · Snow-free only');
    expect(cards.at(-1)['aria-label']).toContain('Watch now · Snow-free only');
    expect(cards.at(-1)['aria-pressed']).toBe('true');
    expect(hint.textContent).toBe(objectives.at(-1).label);
    const ready = renderQuest({...quest, readyToReport: true, desc: book.returnHint,
        objectives: objectives.map(o => ({...o, done: true}))});
    expect(ready.find(el => el.className === 'journal-description').textContent).toBe(book.returnHint);
    expect(ready.filter(el => el.className === 'journal-watch')).toHaveLength(0);
});

test('a wildlife book handed in before the extra species still displays its eleven earned portraits', () => {
    const quest = require('../../tools/quests/burrwood.json').quests.find(q => q.id === 'BURR_PHOTOS');
    const objectives = quest.objectives.map((o, i) => ({...o, amount: 1, done: i < 11}));
    const all = renderQuest({id: quest.id, name: quest.name, status: 'COMPLETED', objectives});
    expect(all.find(x => x.className === 'journal-portraits').children).toHaveLength(11);
    expect(all.map(x => x.textContent)).toContain('11 / 11 portraits');
});

describe('Burrwood illustrated pages', () => {
    global.Types = {};
    const {WorldDefinitions} = require('../../server/js/worlddefinitions');
    const registry = new WorldDefinitions();
    require('../../server/world-definitions/burrwood').register(registry);
    const quests = [...require('../../tools/quests/burrwood.json').quests, ...registry.quests];
    const entities = require('../../shared/js/mapmakerentities.json');
    const sprites = Object.fromEntries(entities.map(({sprite}) => [sprite.id, sprite]));
    const Types = require('../../shared/js/gametypes');

    test('each stamp keeps its own bag, envelope and route, with the trail switch only on the completed page', () => {
        const quest = quests.find(q => q.id === 'BURR_COURIERS');
        const page = (done, status = 'IN_PROGRESS') => renderQuest({...quest, status,
            objectives: quest.objectives.map((row, i) => ({...row, done: i < done}))});
        const first = page(3);
        const stamps = first.filter(el => el.className === 'courier-stamp');
        expect(stamps).toHaveLength(12);
        expect(stamps.slice(0, 3).map(tile => tile.dataset.state)).toEqual([undefined, 'held', 'lost']);
        expect(first.find(el => el.className === 'courier-toggle')).toBeUndefined();
        const note = first.find(el => el.className === 'courier-note');
        expect(note.children[1].textContent).toContain('left boot');
        stamps[2].click();
        expect(note.children[1].textContent).toContain('northern ponds');
        expect(page(24).find(el => el.className === 'courier-note').children[1].textContent).toContain('plank');
        const toggle = page(0, 'COMPLETED').find(el => el.className === 'courier-toggle');
        expect(toggle['aria-pressed']).toBe('true');
        toggle.click();
        expect(toggle['aria-pressed']).toBe('false');
    });

    test('the plum quest leads with the trail outside the forest, the next dormouse inside and Petal after rescue', () => {
        const quest = quests.find(q => q.id === 'BURR_PLUM');
        const page = (sceneId, rescued) => {
            const objectives = quest.objectives.map((step, index) => ({...step, amount: 1, count: Number(index < rescued), done: index < rescued}));
            const next = objectives.find(step => !step.done);
            return renderQuest({...quest, status: 'IN_PROGRESS', readyToReport: !next, objectives,
                desc: next?.label || quest.returnHint, longDesc: quest.longText}, {sceneId})
                .filter(node => node.className === 'journal-description').map(node => node.textContent);
        };
        expect(page(4, 0)).toEqual([expect.stringMatching(/bridge.*balloon.*southwest.*portal.*south.*Plum Forest/)]);
        expect(page(4, 1)).toEqual([quest.longText]);
        expect(page(991, 0)).toEqual([expect.stringContaining('Figlet')]);
        expect(page(991, 1)).toEqual([expect.stringContaining('Smudge')]);
        expect(page(991, 3)).toEqual([expect.stringContaining('leaf nest')]);
        expect(page(991, 4)).toEqual([expect.stringContaining('Petal')]);
        expect(page(4, 4)).toEqual([quest.returnHint]);
    });

    test('every authored and registered quest keeps its own illustration across maps and progress states', () => {
        const scenes = new Set();
        for (const quest of quests) {
            const page = (status, mapId) => {
                const art = renderQuest({...quest, status}, {sprites, Types, mapId})
                    .find(item => item.className === 'journal-illustration');
                return art.dataset.scene || art.style.backgroundPosition;
            };
            const scene = page('IN_PROGRESS', 'burrwood');
            expect(page('COMPLETED', 'main')).toBe(scene);
            expect(scene).toMatch(/^(?:yarn|morning|sky|couriers|lights|moments|lunchbox|quartz-choir|dormice|\d+(?:\.\d+)?% \d+(?:\.\d+)?%)$/);
            scenes.add(scene);
        }
        expect(scenes.size).toBe(quests.length);
        const other = renderQuest({id: 'FISHERMAN_QUEST_1', status: 'IN_PROGRESS'});
        expect(other.find(item => item.className === 'journal-landscape').dataset.scene).toBe('pond');
    });

    test('the sketchbook shows the weather window, current preparation and only the active page’s local prints', async () => {
        const quest = quests.find(q => q.id === 'BURR_SKY_PIECES');
        const objectives = quest.objectives.map(step => ({...step, done: step.id === 'dive'}));
        const photoStore = {findSubjects: jest.fn(async () => new Map([['The Golden Dive · Sunrise', new Blob(['pic'])]]))};
        const sky = {active: true, preparations: {frogs: 1}, forecast: {rain: {start: 0, end: 10000}, snow: {start: 1800000, end: 1900000}}};
        let journal;
        const page = renderQuest({...quest, objectives, status: 'IN_PROGRESS'}, {sky, photoStore, onOpen: j => {journal = j;}});
        expect(page.find(n => n.dataset.scene === 'sky').textContent).toContain('Rain now   ·   Snow 12:00');
        expect(photoStore.findSubjects).not.toHaveBeenCalled();
        page.find(n => n.textContent === 'Encounters').click();
        const strip = page.find(n => n.className === 'sky-strip');
        strip.children[1].click();
        expect(page.find(n => n.className === 'sky-caption').children.at(-1).textContent).toMatch(/middle reed/);
        await new Promise(resolve => setImmediate(resolve));
        expect(strip.children[0].children.at(-1).src).toMatch(/^blob:/);
        expect(journal.skySelection).toBe(13);
        journal.notebook.close();
    });

    test('Mothkin’s page illustrates the shawl with the balls of yarn', () => {
        const quest = quests.find(q => q.id === 'BURR_STITCH');
        const page = renderQuest({...quest, status: 'IN_PROGRESS'}, {sprites, Types});
        expect(page.find(item => item.className === 'journal-illustration').dataset.scene).toBe('yarn');
    });

    const pigments = {
        alderdace: ['e7f5e7', 'fff0cf'], briarbarb: ['ee5663', 'b39a7e'], kingfisherdart: ['619ae8', 'cfb899'],
        sundewgoby: ['ff8c6b', 'ddc6a5'], lanternbelly: ['ffce53', 'f1ddba'], echoeel: ['313061', '8b7059'],
        spraywing: ['219ea3', 'c2ab8c']
    };
    const species = Object.keys(pigments);
    // Two mirrored rows put each pigment in different places across the scene.
    function postcardPixels(earned) {
        const colours = species.map(id => pigments[id][earned.includes(id) ? 0 : 1]);
        const rgba = [...colours, ...colours.reverse()].map(hex => hex + 'ff').join('');
        return new Uint8ClampedArray(Buffer.from(rgba, 'hex'));
    }

    function renderPostcard(quest) {
        let pixels;
        const images = [];
        const context = {
            drawImage() {pixels = postcardPixels(species);},
            getImageData() {return {data: pixels.slice()};},
            putImageData({data}) {pixels = data;}
        };
        const page = renderQuest(quest, {setupElement(tag, el) {
            if (tag === 'img') images.push(el);
            if (tag === 'canvas') el.getContext = () => context;
        }});
        const art = images.find(image => image.src === 'img/journal/morning.png');
        Object.assign(art, {naturalWidth: 7, naturalHeight: 2});
        art.onload();
        expect(page.find(el => el.dataset.scene === 'morning')).toMatchObject({width: 7, height: 2});
        return {page, pixels};
    }

    test.each([null, ...species])('the sketch reveals only the finished species’ colour (%s)', finished => {
        const quest = quests.find(q => q.id === 'BURR_MORNING');
        const objectives = quest.objectives.map(o => ({...o, done: o.id === finished})).reverse();
        const {pixels} = renderPostcard({...quest, status: 'IN_PROGRESS', objectives});
        expect(pixels).toEqual(postcardPixels([finished]));
    });

    test('Minnow’s postcard shows each fish colour and keeps partial counts at every pier', () => {
        const quest = quests.find(q => q.id === 'BURR_MORNING');
        const objectives = quest.objectives.map(o => {
            const done = o.id === 'briarbarb' || o.id === 'spraywing';
            return {...o, done, count: done ? o.amount : 1};
        });
        const {page, pixels} = renderPostcard({...quest, status: 'IN_PROGRESS', objectives, longDesc: quest.longText, desc: objectives[0].label});
        const catches = page.find(el => el.className === 'journal-catches');
        expect(fs.existsSync(path.join(__dirname, '../img/journal/morning.png'))).toBe(true);
        expect(page.find(el => el.className === 'journal-description').textContent).toBe(quest.longText);
        expect(pixels).toEqual(postcardPixels(['spraywing', 'briarbarb']));
        expect(catches.children).toHaveLength(7);
        expect(page.map(el => el.textContent)).toContain('2 / 7 colours for Minnow');
        for (const [i, {id, label, amount, count, done}] of objectives.entries()) {
            expect(catches.children[i].className === 'journal-complete').toBe(done);
            const [fish, swatch, direction, progress] = catches.children[i].children;
            expect(fish.src).toBe('img/1/' + id + '.png');
            expect(fs.existsSync(path.join(__dirname, '..', fish.src))).toBe(true);
            expect(swatch.style.backgroundColor).toBe('#' + pigments[id][0]);
            expect(swatch['aria-label']).toMatch(/^[a-z ]+$/i);
            expect(direction.textContent).toBe(label);
            expect(progress.textContent).toBe(count + ' / ' + amount);
        }
    });

    test('the complete postcard remains in the Journal through the hand-in and ending', () => {
        const quest = quests.find(q => q.id === 'BURR_MORNING');
        const objectives = quest.objectives.map(o => ({...o, count: o.amount, done: true}));
        for (const [status, desc] of [['IN_PROGRESS', quest.returnHint], ['COMPLETED', quest.endText]]) {
            const {page, pixels} = renderPostcard({...quest, objectives, status, desc, readyToReport: status === 'IN_PROGRESS'});
            expect(page.find(el => el.className === 'journal-description').textContent).toBe(desc);
            expect(page.map(el => el.textContent)).toContain('7 / 7 colours for Minnow');
            expect(pixels).toEqual(postcardPixels(species));
        }
    });

    test.each(['BURR_FIELD_GUIDE', 'BURR_PORTRAITS', 'BURR_LIGHTS'])('%s shows the front of every subject and keeps directions selectable', id => {
        const quest = quests.find(q => q.id === id);
        const objectives = quest.objectives.map((o, i) => ({...o, done: i === 0}));
        const page = renderQuest({...quest, objectives, status: 'IN_PROGRESS'}, {sprites, Types});
        const cards = page.find(item => item.className === 'journal-portraits').children;
        const hint = page.find(item => item.className === 'journal-portrait-hint');
        expect(hint.textContent).toBe(objectives[1].label);
        expect(cards).toHaveLength(objectives.length);
        for (const [i, step] of objectives.entries()) {
            const subject = step.target.split(':')[1];
            const {sprite} = entities.find(entry => entry.id === subject || String(entry.kind) === subject);
            const file = 'img/1/' + sprite.id + '.png';
            const style = cards[i].children[0].style;
            expect(style.backgroundImage).toBe('url("' + file + '")');
            const row = sprite.animations.idle_down.row;
            expect(style.backgroundPosition).toBe('0px ' + (-row * sprite.height) + 'px');
            const png = fs.readFileSync(path.join(__dirname, '..', file));
            expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(sprite.width);
            expect(png.readUInt32BE(20)).toBeGreaterThanOrEqual((row + 1) * sprite.height);
            cards[i].click();
            expect(hint.textContent).toBe(step.label);
        }
    });

    test('a completed book retains its ending and only credited portraits when the village grows', () => {
        const quest = quests.find(q => q.id === 'BURR_PORTRAITS');
        const objectives = quest.objectives.map((o, i) => ({...o, done: i === 0}));
        const page = renderQuest({...quest, objectives, status: 'COMPLETED', desc: quest.endText}, {sprites, Types});
        const cards = page.find(item => item.className === 'journal-portraits').children;
        expect(cards).toHaveLength(1);
        cards[0].click();
        expect(page.find(item => item.className === 'journal-description').textContent).toBe(quest.endText);
        expect(page.find(item => item.className === 'journal-portrait-hint').textContent).toBe(objectives[0].label);
    });
});

test('the quest tab loads existing quest records rather than inventing new progress', async () => {
    let Loaded;
    const records = [{id: 'existing', name: 'A local adventure', status: 'IN_PROGRESS', objectives: [{label: 'Talk to a friend', count: 0, amount: 1}]}];
    const get = jest.fn().mockResolvedValue({data: records});
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'fieldguide.js'), 'utf8'), {define: (dependencies, factory) => {Loaded = factory({}, {});}, axios: {get}});
    const guide = Object.create(Loaded.prototype);
    Object.assign(guide, {opened: true, request: 0, mapId: 'main', view: 'quests', app: {sessionId: 'session', game: {mapId: 'main'}}, render: jest.fn()});
    await guide.load();
    expect(get.mock.calls[0][0]).toBe('/session/session/quests');
    expect(guide.quests).toBe(records);
    expect(guide.data).toBeUndefined();
});
