global.Types = {};
global.quests = [];
jest.mock('../js/dao', () => ({saveMobKillEvent: jest.fn()}));
jest.mock('../js/formulas', () => ({level: () => 1}));
jest.mock('../js/discord', () => ({}));
jest.mock('../js/message', () => ({Notify: class {constructor(text) {this.text = text;}}}));
jest.mock('../js/looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {}}));

const fs = require('fs');
const os = require('os');
const path = require('path');
const {NpcMemory} = require('../js/npcmemory');
const {WorldDefinitions} = require('../js/worlddefinitions');
require('../js/quests/quests');
const {PlayerEventBroker} = require('../js/quests/playereventbroker');
const entities = require('../../shared/js/mapmakerentities.json');
const map = require('../maps/world_server_burrwood.json');
const kitchen = require('./burrwood-kitchen');
const guide = require('./burrwood-hints');

let now;
beforeEach(() => {
    now = Date.parse('2026-12-20T23:59:50Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => jest.restoreAllMocks());

function setup(memory = new NpcMemory()) {
    const registry = new WorldDefinitions();
    registry.register('burrwood', kitchen);
    registry.register('burrwood', guide);
    const session = {entityId: 25, mapId: 'burrwood', nftId: 'avatar', walletId: 'wallet',
        gameData: {quests: {}, items: {pear: 100, curl: 100}, choices: []}};
    const cache = new Map([['S', session]]);
    const world = {id: 'world_burrwood', npcs: {}, server: {npcMemory: memory, cache},
        map: {mobAreas: map.roamingAreas, getSceneAt: (x, y) => map.scenes.find(s =>
            x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)},
        getPlayerById: id => id === player.id ? player : null, pushToPlayer: jest.fn()};
    const player = {...session, id: 25, hasEnteredGame: true, sessionId: 'S', server: world, x: 145, y: 280};
    world.scenes = registry.create(world);
    const broker = new PlayerEventBroker(player);
    const routes = {}, endpoint = '/session/:sessionId/midnight-kitchen';
    registry.installHttp({
        get: (url, handler) => {if (url === endpoint) routes.get = handler;},
        post: (url, handler) => {if (url === endpoint) routes.post = handler;}
    }, {cache, worlds: () => ({burrwood: world})});
    function request(body) {
        const response = {code: 200, set() {return this;}, status(n) {this.code = n; return this;},
            json(data) {return {code: this.code, data};}, sendStatus(code) {return {code};}};
        return (body ? routes.post : routes.get)({params: {sessionId: 'S'}, body}, response);
    }
    const read = () => request().data;
    const goal = () => guide.hints(session.gameData, {}, world, player).goals.find(g => g.id === kitchen.id);
    const kill = food => broker.killMobEvent({kind: food.kind});
    const accept = () => request({action: 'accept', key: read().key}).data;
    return {read, request, accept, goal, player, session, world, memory, kill};
}

test('live combat collects one portion per ingredient only after acceptance, leaving normal loot and quests alone', async () => {
    const {read, request, accept, goal, player, session, world, kill} = setup();
    const [pear, curl] = read().ingredients;
    const {key} = read();
    const cook = {action: 'cook', key, items: [pear.item, curl.item]};
    const packet = () => world.scenes.packet(player);
    expect(packet().rendererExtensions).toContainEqual({id: kitchen.id, script: 'burrwood-kitchen-worker.js', data: {x: 145, y: 279}});
    const revision = packet().hintRevision;
    await kill(pear);
    expect(goal()).toBeUndefined();
    expect(request(cook).code).toBe(409);
    expect(accept()).toMatchObject({active: true, served: 0, points: 0});
    expect(packet().hintRevision).not.toBe(revision);
    expect(goal()).toMatchObject({x: 163, y: 285, active: true});
    await kill({kind: 0});
    await kill(pear);
    await kill(pear);
    expect(world.pushToPlayer).toHaveBeenCalledTimes(1);
    expect(goal()).toMatchObject({x: 163, y: 292});
    expect(request(cook).code).toBe(409);
    await kill(curl);
    expect(goal()).toMatchObject({x: 145, y: 279});
    expect(world.pushToPlayer.mock.lastCall[1].text).toContain('Return to Morel');
    expect(request({...cook, items: [pear.item, pear.item]}).code).toBe(400);
    expect(request({...cook, items: 'anything'}).code).toBe(400);
    expect(request({action: 'serve', key, points: 500}).code).toBe(409);
    expect(request(cook).data.heat).toBeDefined();
    expect(request({action: 'serve', key}).data).toMatchObject({miss: true, points: 0});
    now += 2000;
    expect(request({action: 'serve', key, points: 500}).data).toMatchObject({served: 1, points: 5});
    expect(read().ingredients.every(i => !i.collected)).toBe(true);
    expect(session.gameData).toEqual({quests: {}, items: {pear: 100, curl: 100}, choices: [],
        mobKills: {[pear.kind]: 3, [curl.kind]: 1, 0: 1}});
});

test('three valid dishes earn up to 15 Daily Kitchen points. Receipts survive restarts and expire at UTC midnight', async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kitchen-'));
    const filename = path.join(folder, 'memory.json');
    try {
        const {player, memory, accept, read, request, goal, kill} = setup(new NpcMemory(filename));
        memory.remember('burrwood', 'morel', player, 'old-story');
        const first = accept();
        let key;
        for (let served = 1; served <= 3; served++) {
            const order = read();
            key = order.key;
            for (const food of order.ingredients) {
                const {x, y} = goal();
                const mob = entities.find(entry => entry.kind === food.kind);
                expect(mob.gameplay.drops['burrwood_' + food.item]).toBeGreaterThan(0);
                expect(map.roamingAreas.some(a => a.type === mob.id && a.nb &&
                    x >= a.x && x < a.x + a.width && y >= a.y && y < a.y + a.height)).toBe(true);
                await kill(food);
            }
            const items = order.ingredients.map(food => food.item).reverse();
            expect(request({action: 'cook', items, key}).code).toBe(200);
            now += 2000;
            expect(request({action: 'serve', key}).data).toMatchObject({served, points: served * 5, servedGuest: order.guest});
            expect(request({action: 'serve', key})).toMatchObject({code: 409, data: {served, points: served * 5}});
        }
        expect(goal()).toBeUndefined();
        expect(read().ingredients).toEqual([]);
        expect(request({action: 'accept', key: read().key}).code).toBe(409);
        const resumed = setup(new NpcMemory(filename));
        expect(resumed.read()).toMatchObject({points: 15, served: 3});
        expect(resumed.request({action: 'serve', key}).code).toBe(409);
        now = Date.parse('2026-12-21T00:00:00Z');
        expect(resumed.read()).toMatchObject({active: false, served: 0, points: 0});
        expect(resumed.request({action: 'accept', key: first.key}).code).toBe(409);
        expect(resumed.accept().guest).not.toEqual(first.guest);
        expect(resumed.memory.has('burrwood', kitchen.id, player, first.day)).toBe(false);
        expect(resumed.memory.has('burrwood', 'morel', player, 'old-story')).toBe(true);
    } finally {fs.rmSync(folder, {recursive: true, force: true});}
});

test('only the connected player can start or serve at the pot', () => {
    const {session, player, request, read, accept} = setup();
    const {key} = accept();
    for (const change of [{x: 12}, {isDead: true}, {isBot: () => true}, {walletId: 'other'},
        {disconnected: true}, {sessionId: 'other'}, {hasEnteredGame: false}, {nftId: 'other'}]) {
        const original = {...player};
        Object.assign(player, change);
        expect(request().code).toBe(403);
        expect(request({action: 'accept', key}).code).toBe(403);
        for (const name in change) player[name] = original[name];
    }
    session.nftId = player.nftId = 'other';
    expect(read().active).toBe(false);
    session.mapId = 'main';
    expect(request().code).toBe(404);
});

test('failed saves never award portions or points and allow a safe retry', async () => {
    const {accept, request, memory, kill, read} = setup();
    const {ingredients, key} = accept();
    const fail = () => {throw new Error('disk full');};
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const save = jest.spyOn(memory, 'remember').mockImplementationOnce(fail);
    await kill(ingredients[0]);
    expect(read().ingredients[0].collected).toBe(false);
    for (const food of ingredients) await kill(food);
    request({key, action: 'cook', items: ingredients.map(i => i.item)});
    now += 2000;
    save.mockImplementationOnce(fail);
    expect(request({key, action: 'serve'}).code).toBe(503);
    expect(read().points).toBe(0);
    expect(request({key, action: 'serve'}).data.points).toBe(5);
});
