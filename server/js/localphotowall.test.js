global.Types = {};
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {LocalPlatformClient} = require('./localplatformclient');
const wall = require('./photowall');
const House = require('../world-definitions/burrwood-house');
const map = require('../maps/world_server_burrwood.json');
const {frames} = require('./quests/burrwood-bestiary');
const book = 'BURR_PHOTOS', other = 'BURR_PORTRAITS';
jest.mock('./dao', () => ({flushPendingWrites: jest.fn()}));
jest.mock('./quests/quests', () => ({questsByID: {
    BURR_PHOTOS: {name: 'Wildlife'}, BURR_PORTRAITS: {name: 'Portraits'}
}}));

let platform, dataDir, house;
const env = process.env;
beforeEach(() => {
    process.env = {...env, NODE_ENV: 'development', LOOPERLANDS_LOCAL_PLAYTEST: '1',
        LOOPERLANDS_BIND_ADDRESS: '127.0.0.1', WOODLAND_PHOTO_WALL_ENABLED: '1'};
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'photo-wall-'));
    platform = new LocalPlatformClient({dataDir});
    house = new House({map: {...map, getSceneAt: (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)}});
});
afterEach(() => {
    process.env = env;
    fs.rmSync(dataDir, {recursive: true, force: true});
});

function actor(id, seed = true) {
    const session = {walletId: 'private-' + id, nftId: 'avatar-' + id, title: 'Visitor ' + id, mapId: 'burrwood',
        localDoorAccess: 'allow-all', gameData: {items: {}}};
    if (seed) platform.prepareSession({...session, finishedQuests: [book, other],
        startingInventory: [book, other].map(key => ({item: frames.get(key), amount: 1}))});
    const cache = new Map([[id, session]]);
    const player = {...session, sessionId: id, ...wall.tile, y: wall.tile.y + 1, hasEnteredGame: true,
        isBot: () => false, server: {id: 'world_burrwood', server: {cache}, scenes: new Map([['collection-doors', house]])}};
    const request = async (...args) => {
        let reply;
        const caller = Object.assign(Object.create(player), {send: row => {reply = row[2];}});
        await wall.command(caller, platform, 1, args);
        return reply;
    };
    function submission(key = book) {
        const pixels = Buffer.alloc(184 * 100 * 3, id).toString('base64');
        return ['hang', key, String(frames.get(key)).padStart(32, '0'), pixels, true];
    }
    const balance = () => platform.readAsset(session.nftId).items[frames.get(book)];
    return {player, session, request, submission, balance};
}

test('the approach from the table to the photo wall is walkable and clear of foreground furniture', () => {
    const client = require('../../client/maps/world_client_burrwood.json');
    const {x, y} = wall.tile;
    for (let row = y; row <= y + 3; row++) {
        const cell = row * map.width + x;
        expect(map.collisions).not.toContain(cell);
        expect(client.collisions).not.toContain(cell);
        expect([].concat(client.data[cell]).filter(gid => client.high.includes(gid))).toEqual([]);
    }
});

test('loopback playtest only, authenticated near the real clubhouse wall, including after an async check', async () => {
    const a = actor(1);
    expect(house.room(a.player.x, a.player.y).name).toBe('The Long Table');
    expect(map.collisions).not.toContain(a.player.y * map.width + a.player.x);
    delete process.env.WOODLAND_PHOTO_WALL_ENABLED;
    expect(await a.request('view')).toBeUndefined();
    process.env.WOODLAND_PHOTO_WALL_ENABLED = '1';
    process.env.NODE_ENV = 'production';
    expect(await a.request('view')).toBeUndefined();
    process.env.NODE_ENV = 'development';
    a.session.localDoorAccess = 'local';
    expect(await a.request('view')).toEqual({error: 'access'});
    a.session.localDoorAccess = 'allow-all';
    a.player.x = 74;
    expect(await a.request('view')).toEqual({error: 'access'});
    a.player.x = wall.tile.x;
    house.owns = async () => {a.session.nftId = 'switched'; return true;};
    expect(await a.request('view')).toEqual({error: 'access'});
});

test('any album photo fits an inventory frame without quest progress, then only its owner can replace it', async () => {
    const a = actor(1), b = actor(2);
    const shot = a.submission(), second = b.submission()[3];
    for (const bad of [shot.with(1, 'unknown'), shot.with(2, 'bad'), shot.with(3, 'bad'), shot.with(4, false)]) {
        expect(await a.request(...bad)).toEqual({error: 'invalid'});
    }
    platform.change(state => {
        state.assets[a.session.nftId].quests = [];
        delete state.assets[a.session.nftId].items[frames.get(other)];
    });
    expect((await a.request('view')).books.map(row => row.book)).toEqual([book]);
    expect((await a.request(...shot)).mine.id).toBe(1);
    expect(a.balance()).toBe(0);
    expect(await b.request('replace', 1, second, true)).toEqual({error: 'invalid'});
    expect(await a.request('replace', 1, second, false)).toEqual({error: 'invalid'});
    for (const pixels of [second, shot[3], second]) {
        const updated = await a.request('replace', 1, pixels, true);
        expect(updated.mine).toEqual({id: 1, position: 1});
        expect(updated.slots[0].pixels).toBe(pixels);
        expect(a.balance()).toBe(0);
    }
    expect((await a.request(...shot)).slots[0].pixels).toBe(second);
    await a.request('withdraw', 1);
    expect(await a.request('replace', 1, second, true)).toEqual({error: 'invalid'});
    expect(await a.request(...shot.with(2, 'b'.repeat(32)))).toEqual({error: 'missing'});
});

test('failed save, competing clicks, login, owner-only removal and lost replies preserve a single debit', async () => {
    const a = actor(1), b = actor(2), shot = a.submission();
    jest.spyOn(fs, 'renameSync').mockImplementationOnce(() => {throw Error('storage full');});
    expect(await a.request(...shot)).toEqual({error: 'unavailable'});
    expect(a.balance()).toBe(1);
    const results = await Promise.all([a.request(...shot), a.request(...shot)]);
    expect(results[0].mine).toEqual({id: 1, position: 1});
    expect(results[1].mine).toEqual(results[0].mine);
    expect(a.session.gameData.items[frames.get(book)]).toBe(0);
    expect(await a.request(...shot.with(2, 'b'.repeat(32)))).toEqual({error: 'missing'});
    expect((await b.request('view')).mine).toBeUndefined();
    expect(await b.request('withdraw', 1)).toEqual({error: 'invalid'});
    platform = new LocalPlatformClient({dataDir});
    const back = actor(1, false);
    expect((await back.request(...shot)).slots).toHaveLength(1);
    expect(back.balance()).toBe(0);
    expect((await back.request('withdraw', 1)).slots).toHaveLength(0);
    expect((await back.request(...shot)).slots).toHaveLength(0);
    expect(platform.state.wall[0].pixels).toBeUndefined();
    expect(back.balance()).toBe(0);
    expect((await back.request(...back.submission(other))).mine.id).toBe(2);
});

test('one player can spend stacked and different frames, then manage each print independently after login', async () => {
    const a = actor(1), visitor = actor(2);
    platform.change(state => {state.assets[a.session.nftId].items[frames.get(book)] = 2;});
    const first = a.submission(), second = first.with(2, 'b'.repeat(32)).with(3, visitor.submission()[3]);
    const third = a.submission(other);
    expect((await a.request(...first)).books.map(b => [b.book, b.quantity])).toEqual([[book, 1], [other, 1]]);
    await visitor.request(...visitor.submission());
    const two = await a.request(...second);
    expect(two.myEntries).toEqual([{id: 1, position: 1}, {id: 3, position: 3}]);
    expect(two.slots.map(slot => slot.pixels)).toEqual([first[3], visitor.submission()[3], second[3]]);
    expect(await a.request(...second)).toEqual(two);
    expect(a.balance()).toBe(0);
    expect((await a.request(...third)).books).toEqual([]);
    expect(a.session.gameData.items[frames.get(other)]).toBe(0);
    expect(await a.request(...third.with(2, 'c'.repeat(32)))).toEqual({error: 'missing'});
    expect((await visitor.request('view')).myEntries).toEqual([{id: 2, position: 2}]);
    expect(await visitor.request('withdraw', 3)).toEqual({error: 'invalid'});

    platform = new LocalPlatformClient({dataDir});
    const back = actor(1, false);
    const replacement = 'C'.repeat(73600);
    const changed = await back.request('replace', 3, replacement, true);
    expect(changed.myEntries).toEqual([...two.myEntries, {id: 4, position: 4}]);
    expect(changed.slots.map(slot => slot.pixels)).toEqual([first[3], visitor.submission()[3], replacement, third[3]]);
    expect(await back.request(...second)).toEqual(changed);
    const left = await back.request('withdraw', 3);
    expect(left.myEntries).toEqual([{id: 1, position: 1}, {id: 4, position: 3}]);
    expect(left.books).toEqual([]);
    expect(await back.request(...second)).toEqual(left);
});

test('six named slots, 24 FIFO places, no owner IDs and no charge on overflow', async () => {
    const people = Array.from({length: 31}, (_, i) => actor(i));
    for (const person of people.slice(0, 30)) await person.request(...person.submission());
    const last = people[30], view = await last.request('view');
    expect(view.waitingCount).toBe(24);
    expect(view.slots.map(slot => slot.label)).toEqual([0,1,2,3,4,5].map(i => 'Visitor ' + i));
    expect(Object.keys(view.slots[0])).toEqual(['label', 'pixels']);
    expect(await last.request(...last.submission())).toEqual({error: 'full'});
    expect(last.balance()).toBe(1);
    expect(await people[0].request(...people[0].submission(other))).toEqual({error: 'full'});
    expect((await people[0].request('view')).books).toEqual([{book: other, name: 'Portraits', quantity: 1}]);
    const queued = await people[29].request('replace', 30, last.submission()[3], true);
    expect(queued.mine.position).toBe(30);
    expect(queued.slots).toEqual(view.slots);
    expect((await people[1].request('withdraw', 2)).slots[5].label).toBe('Visitor 6');
    expect((await last.request(...last.submission())).mine.position).toBe(30);
});

test('clubhouse visitors see only the six displayed prints from across the room, never the queue or album', async () => {
    house.world.id = 'world_burrwood';
    const guests = Array.from({length: 7}, (_, i) => actor(i + 1));
    const visitor = actor(8);
    visitor.player.y += 6;
    expect(house.packet(visitor.player)).toMatchObject({photoWallRevision: 0});
    for (const guest of guests) await guest.request(...guest.submission());
    const prints = guests.map(guest => guest.submission()[3]);
    expect(await visitor.request('display')).toEqual({prints: prints.slice(0, 6)});
    expect(house.packet(visitor.player)).toMatchObject({photoWallRevision: 7});
    for (const command of [['view'], visitor.submission(), ['withdraw', 1]]) {
        expect(await visitor.request(...command)).toEqual({error: 'access'});
    }
    await guests[0].request('withdraw', 1);
    expect(house.packet(visitor.player)).toMatchObject({photoWallRevision: 8});
    expect(await visitor.request('display')).toEqual({prints: prints.slice(1)});
    visitor.session.localDoorAccess = 'local';
    expect(await visitor.request('display')).toEqual({error: 'access'});
    visitor.session.localDoorAccess = 'allow-all';
    house.owns = async () => {visitor.player.y = 115; return true;};
    expect(await visitor.request('display')).toEqual({error: 'access'});
    expect(house.packet(visitor.player)).toBeUndefined();
});
