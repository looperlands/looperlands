const express = require('express');
const fs = require('fs');
const vm = require('vm');
jest.mock('./worldclock', () => ({...jest.requireActual('./worldclock'), startAt: jest.fn(), syncPlayer: jest.fn()}));
const WorldClock = require('./worldclock');

// The legacy game-types module assigns its namespace on the global object.
global.Types = {};
const {installLocalLauncher, experienceAtLevel, buildCatalog} = require('./localplaytestlauncher');

const wallet = '0x1e8ab2cc09be581530bb9f3ac94353f6f7412239';
const avatar = '0xb69e3e44f58d5399faad29b94108a88dbed79e6a14c676fb202e817ac5697560';
const weapon = '0x82e68ef0bee270d142ae3ec162490c0fa2e88a273bb768687f2fee4f6930c741';
const apiKey = 'test-private-local-key';
const sessionId = 'c'.repeat(40);
const catalog = {
    items: [{id: '100', key: 'wood', name: 'Wood'}],
    quests: [{id: 'test-quest', name: 'Test quest'}],
    maps: [{id: 'm88n2', name: 'M88N2', checkpoints: [{id: 1, x: 2, y: 3, starting: true}]}],
    avatars: [{id: avatar, nftId: avatar, name: 'Test avatar', sprite: 'NFT_test-avatar'}],
    weapons: [
        {id: 'sword1', nftId: null, name: 'Basic sword', sprite: 'sword1', fixedLevel: 0},
        {id: weapon, nftId: weapon, name: 'Test weapon', sprite: 'NFT_test-weapon'}
    ],
    traits: ['fighter', 'ranger', 'tank', 'rogue'], maxLevel: 9999,
    defaults: {mapId: 'm88n2', checkpointId: 1, walletId: wallet, nftId: avatar, level: 1,
        weaponId: 'sword1', weaponLevel: 0, trait: 'fighter', title: ''}
};
const validSettings = {mapId: 'm88n2', checkpointId: 1, walletId: wallet, nftId: avatar,
    level: 12, weaponId: weapon, weaponLevel: 7, trait: 'ranger', title: 'Mapmaker'};
const environmentKeys = ['NODE_ENV', 'LOOPERLANDS_LOCAL_PLAYTEST', 'LOOPERLANDS_OWNERSHIP_BASE_URL', 'LOOPERLANDS_OWNERSHIP_API_KEY'];
let environment, server, baseUrl, platform, createSession, world;

beforeEach(() => {
    jest.clearAllMocks();
    environment = Object.fromEntries(environmentKeys.map(key => [key, process.env[key]]));
    process.env.NODE_ENV = 'development';
    process.env.LOOPERLANDS_LOCAL_PLAYTEST = '1';
    platform = {localPlaytest: true, prepareSession: jest.fn().mockResolvedValue(undefined),
        equip: jest.fn().mockResolvedValue({success: true}), setPlayerTitle: jest.fn().mockResolvedValue({})};
    createSession = jest.fn((req, res) => res.status(200).send({sessionId}));
    world = {isValidPosition: jest.fn((x, y) => x === 4 && y === 5)};
});

afterEach(async () => {
    if (server) {
        const running = server;
        server = undefined;
        await new Promise((resolve, reject) => running.close(error => error ? reject(error) : resolve()));
    }
    for (const [key, value] of Object.entries(environment)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
});

async function start(testCatalog = catalog) {
    const app = express();
    app.use(express.json());
    server = await new Promise(resolve => {
        const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    const installed = installLocalLauncher(app, {worlds: () => ({[testCatalog.maps[0]?.id]: world}), platform, createSession,
        appUrl: baseUrl, apiKey, catalog: testCatalog});
    return installed;
}

test('resume reads the current avatar checkpoint at launch, with a safe fallback and explicit overrides', async () => {
    platform.savedCheckpoint = jest.fn().mockReturnValueOnce(8).mockReturnValueOnce(99);
    const map = catalog.maps[0];
    await start({...catalog, maps: [{...map, checkpoints: [...map.checkpoints, {id: 8, x: 14, y: 8}]}]});
    for (const [checkpointId, expected] of [['resume', '8'], ['resume', '1'], [8, '8']]) {
        expect((await post({...validSettings, checkpointId})).status).toBe(200);
        expect(createSession.mock.calls.at(-1)[0].body.checkpointId).toBe(expected);
    }
    expect(platform.savedCheckpoint).toHaveBeenCalledWith(avatar, 'm88n2');
    expect(platform.savedCheckpoint).toHaveBeenCalledTimes(2);
});

function post(settings = validSettings, headers = {}) {
    return fetch(baseUrl + '/local/api/session', {method: 'POST',
        headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify(settings)});
}

test.each([
    ['production', '1'], ['test', '1'], ['development', 'true'], ['development', '0']
])('the launcher is absent for NODE_ENV=%s and local flag=%s', async (nodeEnv, flag) => {
    process.env.NODE_ENV = nodeEnv;
    process.env.LOOPERLANDS_LOCAL_PLAYTEST = flag;
    expect(await start()).toBe(false);
    expect((await fetch(baseUrl + '/local/')).status).toBe(404);
    expect((await fetch(baseUrl + '/local/api/catalog')).status).toBe(404);
    expect((await fetch(baseUrl + '/local/api/burrwood-mysteries')).status).toBe(404);
    expect((await post()).status).toBe(404);
    expect(platform.prepareSession).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
});

test('local development serves a browser launcher and a catalog without exposing its API key', async () => {
    expect(await start()).not.toBe(false);
    const page = await fetch(baseUrl + '/local/');
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toMatch(/<html/i);
    expect(html).not.toContain(apiKey);
    const response = await fetch(baseUrl + '/local/api/catalog');
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toMatchObject(catalog);
    expect(JSON.stringify(json)).not.toContain(apiKey);
    for (const match of html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css))(?:["'])/g)) {
        const asset = await fetch(new URL(match[1], baseUrl + '/local/'));
        expect({url: match[1], status: asset.status}).toEqual({url: match[1], status: 200});
        expect(await asset.text()).not.toContain(apiKey);
    }
});

test('selected settings create a fresh session using the server-held API key and local equipment state', async () => {
    await start();
    const response = await post({...validSettings, x: 4, y: 5, xp: 999, f2p: true}, {Origin: baseUrl});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({sessionId,
        url: '/?sessionId=' + sessionId + '&previewClock=1&shadowProxies=0'});
    expect(createSession).toHaveBeenCalledTimes(1);
    const [request] = createSession.mock.calls[0];
    expect(request.headers['x-api-key']).toBe(apiKey);
    expect(request.body).toMatchObject({walletId: wallet, nftId: avatar, mapId: 'm88n2', checkpointId: '1',
        xp: experienceAtLevel(12), weapon, trait: 'ranger', title: 'Mapmaker', f2p: false, x: 4, y: 5});
    expect(platform.prepareSession).toHaveBeenCalledWith(expect.objectContaining({walletId: wallet,
        nftId: weapon, xp: experienceAtLevel(7)}));
    expect(platform.equip).toHaveBeenCalledWith(wallet, avatar, weapon);
    expect(world.isValidPosition).toHaveBeenCalledWith(4, 5);
});

test('a stage supplies its own identity and progress and refuses unrecognised stages', async () => {
    world.isValidPosition.mockReturnValue(true);
    platform.unusedAsset = rows => rows.find(row => row.nftId);
    platform.seedTestCharacter = jest.fn();
    await start({...catalog, maps: [{...catalog.maps[0], id: 'burrwood'}]});
    expect((await post({burrwoodStage: 'unknown'})).status).toBe(400);
    expect(platform.seedTestCharacter).not.toHaveBeenCalled();
    const result = await post({burrwoodStage: 'reed', walletId: wallet, x: 1, y: 2, localDoorAccess: 'allow-all'});
    expect((await result.json()).url).toContain('questHints=1');
    expect(platform.seedTestCharacter).toHaveBeenCalledWith(avatar, expect.objectContaining({items: expect.objectContaining({'1800000042': 2})}));
    expect(createSession.mock.calls[0][0].body).toMatchObject({mapId: 'burrwood', x: 145, y: 284, localDoorAccess: 'local'});
    expect(createSession.mock.calls[0][0].body.walletId).not.toBe(wallet);
});

test('the local walkthrough follows Field Guide order and points to the actual story stops', async () => {
    await start();
    const response = await fetch(baseUrl + '/local/api/burrwood-mysteries');
    expect(response.status).toBe(200);
    const {entries, finale} = await response.json();
    const {stories, residentStories} = require('../world-definitions/burrwood-mysteries');
    const preview = ({title, hint}) => ({title, hint});
    expect(entries.map(preview)).toEqual([...stories, ...residentStories].map(preview));
    const map = require('../maps/world_server_burrwood.json');
    const walls = new Set(map.collisions);
    expect(new Set(entries.map(e => e.id)).size).toBe(23);
    for (const entry of [...entries, finale]) {
        expect(entry.hint).toBeTruthy();
        expect(entry.answer).toBeTruthy();
        for (const stop of entry.stops) {
            expect(stop.title).toBeTruthy();
            expect(walls.has(stop.x + map.width * stop.y)).toBe(false);
            expect(map.scenes.some(s => s.x <= stop.x && s.x + s.w > stop.x && s.y <= stop.y && s.y + s.h > stop.y)).toBe(true);
        }
    }
    expect(entries.flatMap(e => e.stops.filter(s => s.icon).map(s => s.icon))).toEqual(['item-burrwood_starletter', 'item-burrwood_sockpin']);
    const ticket = entries.find(e => e.id === 'minute');
    expect(ticket.stops.map(s => s.npc)).toEqual(['burrwood_purl', 'burrwood_vellum', 'burrwood_fenn', 'burrwood_sloe']);
    expect(ticket.stops[3].optional).toBe(true);
    expect(finale.stops.map(s => s.npc)).toEqual(['burrwood_sloe', 'burrwood_tansy']);
});

test('a basic sword can start a session without creating an NFT weapon', async () => {
    await start();
    const response = await post({...validSettings, weaponId: 'sword1', weaponLevel: 0});
    expect(response.status).toBe(200);
    expect(createSession.mock.calls[0][0].body.weapon).toBe('sword1');
    expect(platform.prepareSession.mock.calls.some(([settings]) => settings.nftId === 'sword1')).toBe(false);
});

test.each(['00:00', '08:00', '17:30', '23:59'])('starting at %s updates the shared clock and existing players after session creation', async timeOfDay => {
    world.players = {first: {id: 1}, second: {id: 2}};
    await start();
    expect((await post({...validSettings, timeOfDay})).status).toBe(200);
    expect(WorldClock.startAt).toHaveBeenCalledWith(timeOfDay);
    expect(WorldClock.startAt.mock.invocationCallOrder[0]).toBeGreaterThan(createSession.mock.invocationCallOrder[0]);
    expect(WorldClock.syncPlayer.mock.calls).toEqual([[world.players.first], [world.players.second]]);
});

test.each([undefined, '', null])('an unset starting time (%s) preserves the current world clock', async timeOfDay => {
    await start();
    expect((await post({...validSettings, timeOfDay})).status).toBe(200);
    expect(WorldClock.startAt).not.toHaveBeenCalled();
});

test.each([503, 502])('a failed session (%s) does not change the world clock', async status => {
    createSession.mockImplementation((req, res) => status === 503
        ? res.status(503).json({error: 'Game unavailable'}) : res.status(200).json({sessionId: null}));
    await start();
    expect((await post({...validSettings, timeOfDay: '20:00'})).status).toBe(status);
    expect(WorldClock.startAt).not.toHaveBeenCalled();
    expect(WorldClock.syncPlayer).not.toHaveBeenCalled();
});

test.each(['local', 'allow-all', 'live'])('door mode %s and selected starting progress reach the new session', async localDoorAccess => {
    process.env.LOOPERLANDS_OWNERSHIP_BASE_URL = 'https://example.invalid';
    process.env.LOOPERLANDS_OWNERSHIP_API_KEY = 'server-secret';
    await start();
    const response = await post({...validSettings, localDoorAccess,
        startingInventory: [{item: '100', amount: 12}], finishedQuests: ['test-quest']});
    expect(response.status).toBe(200);
    expect(createSession.mock.calls[0][0].body).toMatchObject({localDoorAccess,
        startingInventory: [{item: '100', amount: 12}], finishedQuests: ['test-quest']});
    const json = await (await fetch(baseUrl + '/local/api/catalog')).json();
    expect(json.liveOwnershipAvailable).toBe(true);
    expect(JSON.stringify(json)).not.toContain('server-secret');
});

test('live checks without server configuration are rejected before modifying progress', async () => {
    delete process.env.LOOPERLANDS_OWNERSHIP_BASE_URL;
    delete process.env.LOOPERLANDS_OWNERSHIP_API_KEY;
    await start();
    expect((await post({...validSettings, localDoorAccess: 'live'})).status).toBe(400);
    expect(platform.prepareSession).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
});

test.each([
    ['invalid time', {timeOfDay: '24:00'}],
    ['invalid minutes', {timeOfDay: '12:60'}],
    ['partial time', {timeOfDay: '8:00'}],
    ['seconds in time', {timeOfDay: '08:00:30'}],
    ['non-string time', {timeOfDay: 8}],
    ['array time', {timeOfDay: ['08:00']}],
    ['invalid access mode', {localDoorAccess: 'anything'}],
    ['unknown starting item', {startingInventory: [{item: '99999', amount: 1}]}],
    ['negative item amount', {startingInventory: [{item: '100', amount: -1}]}],
    ['fractional item amount', {startingInventory: [{item: '100', amount: 1.5}]}],
    ['duplicate items', {startingInventory: [{item: '100', amount: 1}, {item: '100', amount: 2}]}],
    ['unknown finished quest', {finishedQuests: ['missing']}],
    ['duplicate quests', {finishedQuests: ['test-quest', 'test-quest']}],
    ['unknown map', {mapId: 'not-a-map'}],
    ['unknown checkpoint', {checkpointId: 99}],
    ['unknown avatar', {nftId: '0x' + 'f'.repeat(64)}],
    ['invalid wallet', {walletId: 'mapmaker'}],
    ['short wallet', {walletId: '0x1234'}],
    ['unknown weapon', {weaponId: 'unknown'}],
    ['custom level on a bundled weapon', {weaponId: 'sword1', weaponLevel: 8}],
    ['unknown trait', {trait: 'superhero'}],
    ['blank player name', {title: ''}],
    ['too long player name', {title: 'a'.repeat(25)}],
    ['HTML player name', {title: '<b>Mapmaker</b>'}],
    ['zero avatar level', {level: 0}],
    ['too high avatar level', {level: 10000}],
    ['fractional avatar level', {level: 1.5}],
    ['non-numeric avatar level', {level: 'abc'}],
    ['zero weapon level', {weaponLevel: 0}],
    ['too high weapon level', {weaponLevel: 10000}],
    ['fractional weapon level', {weaponLevel: 1.5}],
    ['only x coordinate', {x: 4}],
    ['only y coordinate', {y: 5}],
    ['fractional coordinate', {x: 4.5, y: 5}],
    ['blocked position', {x: 99, y: 99}]
])('%s is rejected before changing local progress', async (description, changes) => {
    await start();
    const response = await post({...validSettings, ...changes});
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(expect.objectContaining({error: expect.any(String)}));
    expect(platform.prepareSession).not.toHaveBeenCalled();
    expect(platform.equip).not.toHaveBeenCalled();
    expect(platform.setPlayerTitle).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
});

test('a cross-origin page cannot change local playtest progress', async () => {
    await start();
    const response = await post(validSettings, {Origin: 'https://unrelated.example'});
    expect(response.status).toBe(403);
    expect(platform.prepareSession).not.toHaveBeenCalled();
    expect(platform.equip).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
});

test('a browser form submission is rejected before changing local playtest progress', async () => {
    await start();
    const response = await fetch(baseUrl + '/local/api/session', {method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: 'mapId=m88n2'});
    expect(response.status).toBe(415);
    expect(platform.prepareSession).not.toHaveBeenCalled();
    expect(createSession).not.toHaveBeenCalled();
});

test('a meaningful session error reaches the launcher instead of an invalid game URL', async () => {
    createSession.mockImplementation((req, res) => res.status(503).json({status: false, error: 'Server update is in progress'}));
    await start();
    const response = await post();
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toBe('Server update is in progress');
    expect(body.url).toBeUndefined();
});

test('a missing session ID cannot become a successful launch URL', async () => {
    createSession.mockImplementation((req, res) => res.status(200).json({sessionId: null}));
    await start();
    const response = await post();
    expect(response.status).toBeGreaterThanOrEqual(400);
    const body = await response.json();
    expect(body.error).toEqual(expect.any(String));
    expect(body.url).toBeUndefined();
});

test.each([1, 2, 12, 9999])('the XP preset produces level %i using the actual game formula', level => {
    const module = {exports: {}};
    vm.runInNewContext(fs.readFileSync(require.resolve('./formulas'), 'utf8'), {
        module, exports: module.exports, process: {env: {}},
        require: name => name === 'node-cron' ? {schedule: () => {}} : {}
    });
    const xp = experienceAtLevel(level);
    expect(Number.isSafeInteger(xp)).toBe(true);
    expect(module.exports.level(xp)).toBe(level);
});


test('the catalog includes only loaded maps and bundled assets for the known mapmaker avatar', () => {
    const generated = buildCatalog({
        m88n2: {map: {isLoaded: true, width: 10, height: 20,
            checkpoints: {1: {id: 1, x: 2, y: 3}}, startingAreas: [{id: 1}]}},
        loading: {map: {isLoaded: false}}
    });
    expect(generated.maps).toEqual([{id: 'm88n2', name: 'm88n2', width: 10, height: 20,
        checkpoints: [{id: 1, x: 2, y: 3, starting: true}]}]);
    expect(generated.avatars).toContainEqual(expect.objectContaining({nftId: avatar}));
    expect(generated.weapons).toContainEqual(expect.objectContaining({id: 'sword1', nftId: null, fixedLevel: 0}));
    expect(generated.defaults).toMatchObject({mapId: 'm88n2', nftId: avatar, weaponId: 'sword1'});
});

test('loading maps return a useful error and the catalog recovers when maps become available', async () => {
    const loadingCatalog = {...catalog, maps: []};
    await start(loadingCatalog);
    const initial = await fetch(baseUrl + '/local/api/catalog');
    expect(initial.status).toBe(503);
    expect(await initial.json()).toEqual({error: expect.any(String)});
    loadingCatalog.maps = catalog.maps;
    const ready = await fetch(baseUrl + '/local/api/catalog');
    expect(ready.status).toBe(200);
    expect((await ready.json()).maps).toEqual(catalog.maps);
});

test('the playtest catalog includes fishing rods and their tool-level limits',()=>{
    const types=require('../../shared/js/gametypes');const generated=buildCatalog({});
    const rods=generated.weapons.filter(row=>types.isFishingRod(types.getKindFromString(row.id)));
    expect(rods.length).toBeGreaterThan(0);expect(rods.every(row=>row.fishingRod&&row.maxLevel===45)).toBe(true);
});
test.each([1,2,12,45])('fishing preset level %i matches the game tool XP curve',level=>{
    const xp=require('./localplaytestlauncher').fishingExperienceAtLevel(level);expect(Number.isSafeInteger(xp)).toBe(true);const module={exports:{}};vm.runInNewContext(fs.readFileSync(require.resolve('./formulas'),'utf8'),{module,exports:module.exports,process:{env:{}},require:name=>name==='node-cron'?{schedule:()=>{}}:{}});expect(module.exports.toolLevel(xp)).toBe(level);
});
test('maps with a starter rod quest can be played from scratch without automatically receiving a loaner', async () => {
    const rod = {...catalog.weapons[1], fishingRod: true, maxLevel: 45};
    await start({...catalog, weapons: [catalog.weapons[0], rod], quests: [{id: 'intro', grantsRod: true, mapId: validSettings.mapId}]});
    const response = await post({...validSettings, weaponId: 'sword1', weaponLevel: 0});
    expect(response.status).toBe(200);
    expect(platform.prepareSession).not.toHaveBeenCalledWith(expect.objectContaining({nftId: weapon}));
});
test('fishing sessions prepare rod XP and a supported fishing trait',async()=>{
    const rod={...catalog.weapons[1],fishingRod:true,maxLevel:45};await start({...catalog,weapons:[catalog.weapons[0],rod]});
    const response=await post({...validSettings,weaponLevel:12});expect(response.status).toBe(200);
    expect(platform.prepareSession).toHaveBeenCalledWith(expect.objectContaining({nftId:weapon,xp:1024000,trait:'upper_hand'}));
});
