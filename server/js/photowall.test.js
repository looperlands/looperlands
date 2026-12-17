global.Types = {};
const {createHash} = require('node:crypto');
const wall = require('./photowall');
const {frames} = require('./quests/burrwood-bestiary');
const {flushPendingWrites} = require('./dao');
const House = require('../world-definitions/burrwood-house');
jest.mock('./dao', () => ({flushPendingWrites: jest.fn()}));
jest.mock('./quests/quests', () => ({questsByID: {BURR_PHOTOS: {name: 'Wildlife'}}}));

const env = process.env;
beforeEach(() => {
    process.env = {...env, NODE_ENV: 'production'};
    flushPendingWrites.mockReset();
});
afterEach(() => {process.env = env; jest.restoreAllMocks();});

const pixels = 'A'.repeat(73600), book = 'BURR_PHOTOS';
const digest = createHash('sha256').update(pixels).digest('hex');
const proof = '4b295acd0335867f2d6ccf50f27a6103a1b96bdf49e2a12618f22db5a99fcd25';

function setup() {
    const session = {walletId: '0x' + '11'.repeat(20), nftId: '0xavatar', wallGrant: 'signed-grant', mapId: 'burrwood',
        gameData: {items: {[frames.get(book)]: 1}}};
    const cache = new Map([['session', session]]);
    const house = new House({id: 'world_burrwood', map: {doors: []}});
    house.rooms = [{x: 32, y: 748, w: 30, h: 26}];
    const player = {walletId: session.walletId, nftId: session.nftId, hasWallGrant: true, sessionId: 'session',
        x: 39, y: 753, hasEnteredGame: true, isBot: () => false, send: jest.fn(),
        server: {id: 'world_burrwood', server: {cache}, scenes: new Map([['collection-doors', house]])}};
    const platform = {apiKey: 'test-only', photoWall: jest.fn()};
    const request = async (...args) => {
        player.send.mockClear();
        await wall.command(player, platform, 4, args);
        return player.send.mock.calls.at(-1)?.[0][2];
    };
    return {player, platform, session, house, request, cache};
}

const gallery = {slots: [{label: 'Pico', pixels, wallet: 'private'}], waitingCount: 0, capacity: 30,
    mine: {id: 1, position: 1}, balances: {BURR_PHOTOS: 0, BURR_PORTRAITS: 1, BURR_FIELD_GUIDE: 0}, books: []};

test('a live game uses the signed session, never the loopback flag or supplied identity', async () => {
    const {player, platform, request, session} = setup();
    process.env.WOODLAND_PHOTO_WALL_ENABLED = '1';
    player.hasWallGrant = false;
    expect(await request('view')).toBeUndefined();
    expect(wall.certify(platform, player, book, digest)).toBeUndefined();
    player.hasWallGrant = true;
    expect(wall.enabled('world_main', true)).toBe(false);
    expect(await request('view', 'forged')).toEqual({error: 'invalid'});
    expect(await request('submit', book, proof, pixels, false)).toEqual({error: 'invalid'});
    expect(await request('submit', book, proof, 'bad', true)).toEqual({error: 'invalid'});
    delete session.wallGrant;
    expect(await request('view')).toEqual({error: 'access'});
    expect(platform.photoWall).not.toHaveBeenCalled();
});

test('view-only members see the gallery without updating avatar inventory or exposing owner controls', async () => {
    const {platform, request, session} = setup();
    platform.photoWall.mockResolvedValue({...gallery, readOnly: true});
    expect(await request('view')).toEqual({slots: [{label: 'Pico', pixels}], capacity: 30, waitingCount: 0, readOnly: true});
    expect(session.gameData.items[frames.get(book)]).toBe(1);
});

test('camera receipt matches Platform and only the limited print reaches the wall', async () => {
    const {player, platform, request, session, house} = setup();
    expect(wall.certify(platform, player, book, digest)).toEqual({book, proof});
    expect(wall.certify(platform, player, 'wrong', digest)).toBeUndefined();
    platform.photoWall.mockResolvedValue(gallery);
    const result = await request('submit', book, proof, pixels, true);
    expect(platform.photoWall).toHaveBeenCalledWith({action: 'submit', book, proof, pixels, consentToDisplay: true},
        expect.objectContaining({wallGrant: 'signed-grant'}));
    expect(result).toEqual({slots: [{label: 'Pico', pixels}], mine: gallery.mine, books: [], capacity: 30, waitingCount: 0});
    expect(session.gameData.items[frames.get(book)]).toBe(0);
    expect(house.photoWallRevision).toBe(1);
    await request('withdraw', 1);
    expect(platform.photoWall).toHaveBeenLastCalledWith({action: 'withdraw', entryId: 1}, expect.objectContaining({wallGrant: 'signed-grant'}));
});

test('the clubhouse shows empty frames without a grant and never requests private prints', async () => {
    const {player, platform, request, house} = setup();
    player.hasWallGrant = false;
    expect(house.packet(player)).toEqual({rendererExtensions: [
        {id: 'photo-wall', script: 'photo-wall-worker.js', data: {x: 39, y: 752}}
    ]});
    expect(await request('display')).toBeUndefined();
    expect(platform.photoWall).not.toHaveBeenCalled();
    player.y = 121;
    expect(house.packet(player)).toBeUndefined();
});

test('room refresh is read only and late replies cannot disclose images outside the room', async () => {
    const {player, platform, request, house} = setup();
    player.y += 5;
    jest.spyOn(Date, 'now').mockReturnValue(120000);
    const first = house.packet(player).photoWallRevision;
    Date.now.mockReturnValue(180000);
    expect(house.packet(player).photoWallRevision).toBeGreaterThan(first);
    expect(await request('view')).toEqual({error: 'access'});
    platform.photoWall.mockResolvedValueOnce({prints: [pixels], private: true});
    expect(await request('display')).toEqual({prints: [pixels]});
    platform.photoWall.mockImplementationOnce(() => {player.y = 121; return {prints: [pixels]};});
    expect(await request('display')).toEqual({error: 'access'});
    expect(flushPendingWrites).not.toHaveBeenCalled();
});

test('a late successful submission updates the balance but keeps the gallery in the room', async () => {
    const {player, platform, request, session} = setup();
    platform.photoWall.mockImplementationOnce(() => {player.y += 6; return gallery;});
    expect(await request('submit', book, proof, pixels, true)).toEqual({error: 'access'});
    expect(session.gameData.items[frames.get(book)]).toBe(0);
});

test('failed writes, rejected membership and malformed replies do not change the cache', async () => {
    const {request, platform, session} = setup();
    flushPendingWrites.mockRejectedValueOnce(new Error('offline'));
    expect(await request('view')).toEqual({error: 'unavailable'});
    expect(platform.photoWall).not.toHaveBeenCalled();
    platform.photoWall.mockResolvedValueOnce({error: 'woodland_folk_required'}).mockResolvedValueOnce({error: 'wall_queue_full'})
        .mockResolvedValueOnce({...gallery, balances: {}}).mockRejectedValueOnce(new Error('offline'));
    for (const error of ['access', 'full', 'unavailable', 'unavailable']) expect(await request('view')).toEqual({error});
    expect(session.gameData.items[frames.get(book)]).toBe(1);
});
