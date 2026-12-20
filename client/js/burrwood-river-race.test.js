const vm = require('node:vm');
const fs = require('node:fs');
const map = require('../maps/world_client_burrwood.json');
const purl = require('../../tools/worlds/burrwood.json').dialogues.find(d => d.id === 'burrwood_purl');

function load(id, dependencies = {}, globals = {}) {
    let result;
    vm.runInNewContext(fs.readFileSync(require.resolve('./' + id), 'utf8'), {
        define: (ids, factory) => {result = factory(...ids.map(name => dependencies[name]));}, ...globals
    });
    return result;
}

const course = load('burrwood-river-course');
const river = course.chart(map);

test('the route passes under all four River Road bridges and every mark is in open water', () => {
    expect(river.bridges.map(b => [b.left / 16, b.right / 16])).toEqual([[31,36],[56,61],[84,89],[104,109]]);
    for (let x = course.start; x <= course.finish; x += 8) {
        expect(river.channel(x).room).toBeGreaterThanOrEqual(10);
        expect(Math.abs(river.level(x, 0) - river.level(x - 1, 0))).toBeLessThanOrEqual(1);
    }
    for (const {x, lane} of course.marks) {
        const y = river.level(x, lane);
        const tile = map.data[Math.floor(y / 16) * map.width + Math.floor(x / 16)];
        expect([].concat(tile).some(id => id >= 36 && id <= 42)).toBe(true);
    }
});

function follow(race) {
    const next = course.marks[race.next];
    return !next ? 0 : next.type === 'gust' ? next.lane : -Math.sign(next.lane);
}

function run(steer, boost) {
    const race = course.create(), events = [];
    while (!race.winner && race.tick < course.hz * 40) {
        if (boost) course.boost(race);
        const type = course.step(race, steer ? follow(race) : race.lane);
        if (type) events.push(type);
    }
    return {race, events};
}

test('following the current wins, using boosts alone loses, and every mark resolves once', () => {
    const passive = run(false, true);
    expect(passive.race.winner).toBe('purl');
    expect(passive.events).toEqual(expect.arrayContaining(['log', 'duck']));
    const skilled = run(true, false);
    expect(skilled.race.winner).toBe('you');
    expect(skilled.events).toEqual(Array(10).fill('gust'));
    const fast = run(true, true);
    expect(fast.race.tick).toBeLessThan(skilled.race.tick);
    const stopped = {...fast.race};
    course.step(fast.race, 1);
    expect(course.boost(fast.race)).toBe(false);
    expect(fast.race).toEqual(stopped);
});

test('the wind reserve recovers with time and steering stays inside the banks', () => {
    const race = course.create();
    expect(course.boost(race)).toBe(true);
    expect(course.boost(race)).toBe(false);
    for (let i = 0; i < 8 * course.hz; i++) course.step(race, -10);
    expect(race.lane).toBe(-1);
    expect(course.boost(race)).toBe(true);
});

function setup() {
    const graphics = {drawImage() {}, fillRect() {}, save() {}, restore() {}, translate() {}};
    const nodes = {};
    class Element extends EventTarget {
        constructor() {super(); this.style = {};}
        querySelector(selector) {return nodes[selector] ||= new Element();}
        getContext() {return graphics;}
        setAttribute() {}
        showModal() {this.open = true;}
        close() {this.open = false;}
        remove() {this.removed = true;}
        focus() {}
        setPointerCapture() {}
        getBoundingClientRect() {return {top: 0, height: 176};}
        emit(name, fields = {}) {this.dispatchEvent(Object.assign(new Event(name), fields));}
    }
    const document = Object.assign(new Element(), {createElement: () => new Element(), body: {append() {}}});
    const window = new Element();
    const localStorage = {getItem: jest.fn(), setItem: jest.fn()};
    let now = 0;
    const globals = {window, document, localStorage, performance: {now: () => now}, Image: class {}, AbortController};
    const deps = {'burrwood-river-course': course};
    deps['burrwood-river-view'] = load('burrwood-river-view', deps, globals);
    const Race = load('burrwood-river-race', deps, globals);
    const methods = load('app', {'burrwood-river-race': Race}, {Class: {extend: a => a}, setTimeout: jest.fn()});
    const npc = {id: 55, kind: purl.npc};
    const storage = {nftId: 'nft', walletId: 'wallet', dialogueHistory: () => ({isComplete: jest.fn()})};
    const game = {map, mapId: 'burrwood', storage, getEntityById: () => npc,
        conversationHold: {stop: jest.fn()}, makeChoice: jest.fn(), keyboardHandler: {handleBlur: jest.fn()},
        renderer: {tileset: {width: 1024}}, touchListener: {reset: jest.fn()},
        player: {getArmorSprite: () => null, stop: jest.fn(), disengage: jest.fn()}};
    game.app = {game, storage, settings: {getReducedMotion: () => true}, initResourcesDisplay() {},
        showDialoguePopup(dialogue, options) {this.popup = {dialogue, ...options};}};
    function greet(replyGroup = purl.start) {
        methods.showChoicesPopup.call(game.app, npc.id, {...purl.nodes[replyGroup], replyGroup});
        return game.app.popup;
    }
    function open() {
        const menu = greet();
        menu.onChoice(menu.dialogue.options.at(-1));
        const session = game.arcadeSession;
        session.canvas.height = 176;
        session.canvas.width = 320;
        session.view.art.onload();
        nodes['.action'].emit('click');
        return session;
    }
    function advance(ms) {
        for (let i = 0; i < ms; i += 50) {
            now += 50;
            game.arcadeSession.updateView();
        }
    }
    return {game, open, greet, advance, window, localStorage};
}

test('Purl’s greeting keeps the authored replies. Neither the local game nor other NPCs take a server reply', () => {
    const {game, greet, open} = setup();
    const {dialogue, onChoice} = greet();
    expect(dialogue.options.slice(0, -1)).toEqual(purl.nodes.hello.options);
    expect(dialogue.options.at(-1).text).toMatch(/race/i);
    const session = open();
    expect(game.conversationHold.stop).toHaveBeenCalled();
    expect(game.makeChoice).not.toHaveBeenCalled();
    session.close();
    onChoice(dialogue.options[0]);
    expect(game.makeChoice).toHaveBeenCalledWith(55, purl.nodes.hello.options[0].goto, expect.any(Function));
    expect(greet('story').dialogue.options).toEqual(purl.nodes.story.options);
    game.mapId = 'main';
    expect(greet().dialogue.options).toEqual(purl.nodes.hello.options);
    game.mapId = 'burrwood';
    game.getEntityById = () => ({kind: 123});
    expect(greet().dialogue.options).toEqual(purl.nodes.hello.options);
});

test('the race pauses on blur, releases steering and tears down through the arcade lifecycle', () => {
    const {game, open, advance, window} = setup();
    const session = open();
    expect(game.minigameLoaded).toBe(true);
    advance(3100);
    session.dialog.emit('keydown', {code: 'ArrowUp'});
    advance(600);
    expect(session.race.lane).toBe(-1);
    window.emit('blur');
    const before = {...session.race};
    advance(500);
    expect(session.race).toEqual(before);
    session.pause.emit('click');
    session.canvas.emit('pointerdown', {pointerId: 5, button: 0, isPrimary: true, clientY: 165});
    advance(800);
    expect(session.race.lane).toBe(1);
    session.canvas.emit('pointercancel', {pointerId: 5});
    session.dialog.emit('keydown', {code: 'Space'});
    expect(session.race.boost).toBeGreaterThan(0);
    session.dialog.emit('cancel');
    expect(game.arcadeSession).toBeNull();
    expect(game.minigameLoaded).toBe(false);
    expect(session.dialog.removed).toBe(true);
    session.close();
    expect(game.touchListener.reset).toHaveBeenCalledTimes(2);
});

test('a lost race can be retried and only a winning time is saved for this avatar', () => {
    const {open, advance, localStorage} = setup();
    const session = open();
    advance(35000);
    expect(session.race.winner).toBe('purl');
    expect(localStorage.setItem).not.toHaveBeenCalled();
    session.action.emit('click');
    advance(3000);
    for (let i = 0; i < 700 && !session.race.winner; i++) {
        const {mid, room} = river.channel(session.race.x);
        session.canvas.emit('pointerdown', {pointerId: 1, button: 0, isPrimary: true,
            clientY: mid + room * follow(session.race) - session.view.top});
        advance(50);
    }
    expect(session.race.winner).toBe('you');
    expect(localStorage.setItem).toHaveBeenCalledWith(expect.stringContaining('["wallet","nft"]'), String(session.race.tick));
    session.close();
});
