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
        tag, children: [], dataset: {},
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
        data: {totals: {total: 1}, mysteries, temporary: true},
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
test('the Guide tracks mysteries separately and only crosses off titles when the answer arrives', () => {
    const guide = fieldGuidePages([{title: 'A second voice'}, {title: 'Another hour', answer: 'The clock was slow.'}]);
    const page = key => guide.nodes.find(item => item.dataset.fgFocus === 'page-' + key);
    const answers = () => guide.nodes.filter(item => item.tag === 'p').map(item => item.textContent);
    const solved = () => guide.nodes.filter(item => item.tag === 's').map(item => item.textContent);
    expect(page('collection')['aria-pressed']).toBe('true');
    expect(page('mysteries').children[0].textContent).toBe('1 / 2 solved');
    expect(answers()).toEqual([]);
    page('mysteries').click();
    expect(guide.selected).toBeNull();
    expect(page('mysteries')['aria-pressed']).toBe('true');
    expect(guide.nodes.some(item => item.textContent === 'A second voice')).toBe(true);
    expect(solved()).toEqual(['Another hour']);
    expect(answers()).toEqual(['The clock was slow.']);
    expect(guide.nodes.some(item => item.textContent?.includes('this session'))).toBe(true);
    guide.data.mysteries[0].answer = 'The well echoed.';
    guide.render();
    expect(page('mysteries').children[0].textContent).toBe('2 / 2 solved');
    expect(solved()).toEqual(['A second voice', 'Another hour']);
    expect(answers()).toEqual(['The well echoed.', 'The clock was slow.']);
    page('collection').click();
    expect(answers()).toEqual([]);
});
test('maps without mysteries keep the original collection without extra controls', () => {
    const {nodes} = fieldGuidePages();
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
test('a quest completed on an older save keeps its ending without offering later additions as tasks', () => {
    let Journal;
    const element = () => ({children: [], dataset: {}, style: {setProperty() {}}, classList: {add() {}},
        append(...nodes) {this.children.push(...nodes);}, setAttribute() {}, addEventListener() {}});
    vm.runInNewContext(fs.readFileSync(require.resolve('./fieldguide'), 'utf8'), {
        document: {createElement: element}, define: (_, factory) => {Journal = factory({}, {});}
    });
    const panel = element();
    const quests = [{id: 'old', name: 'Old job', status: 'COMPLETED', desc: 'The sluice is open.', amount: 2, progressCount: 1,
        objectives: [{label: 'Find the keeper', count: 1, amount: 1, done: true}, {label: 'Retrieve washers', count: 0, amount: 1, done: false}]}];
    Journal.prototype.renderQuests.call({quests, questFilter: 'COMPLETED', app: {game: {mapId: 'one'}}}, panel);
    const text = node => [node.textContent, ...node.children.map(text)].join(' ');
    expect(text(panel)).toContain('The sluice is open.');
    expect(text(panel)).toContain('Find the keeper');
    expect(text(panel)).not.toMatch(/Retrieve washers|2 \/ 2|Next step/);
});
test('a portrait grid keeps saved sightings and offers individual hints for the missing photos', () => {
    let Journal;
    const element = () => ({children: [], dataset: {}, style: {setProperty() {}}, classList: {add() {}},
        append(...nodes) {this.children.push(...nodes);}, setAttribute(k,v) {this[k]=v;}, addEventListener(k,fn) {this[k]=fn;}});
    vm.runInNewContext(fs.readFileSync(require.resolve('./fieldguide'), 'utf8'), {
        document: {createElement: element}, define: (_, factory) => {Journal = factory({}, {});}
    });
    const quest = require('../../tools/quests/burrwood.json').quests.find(q => q.id === 'BURR_PHOTOS');
    const objectives = quest.objectives.map((o, i) => ({...o, amount: 1, done: i < 2}));
    const quests = [{id: quest.id, name: quest.name, status: 'IN_PROGRESS', objectives}];
    const panel = element();
    Journal.prototype.renderQuests.call({quests, questFilter: 'IN_PROGRESS', app: {game: {mapId: 'burrwood'}}}, panel);
    const flatten = item => [item, ...item.children.flatMap(flatten)];
    const all = flatten(panel);
    const cards = all.find(x => x.className === 'journal-portraits').children;
    expect(cards).toHaveLength(11);
    expect(cards.filter(c => c.className.includes('taken'))).toHaveLength(2);
    const hint = all.find(x => x.className === 'journal-portrait-hint');
    expect(hint.textContent).toBe(objectives[2].label);
    cards[7].click();
    expect(hint.textContent).toBe(objectives[7].label);
    expect(cards[7]['aria-pressed']).toBe('true');
    for (const card of cards) expect(fs.existsSync(__dirname + '/../' + card.children[0].src)).toBe(true);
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
