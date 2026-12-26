const House = require('./burrwood-house');
const {holdsLooper} = require('../js/looperholdings');
const map = require('../maps/world_server_burrwood.json');

function fixture() {
    const arena = {id: 615, isFull: jest.fn(), isEmpty: jest.fn()};
    const house = new House({chestAreas: [arena], map: {
        doors: map.doors,
        getSceneAt: (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h),
        getCheckpoint: id => map.checkpoints.find(cp => cp.id === id)
    }});
    const session = {walletId: 'owner', nftId: 'other-equipped-avatar'};
    const player = {...session, hasEnteredGame: true, isBot: () => false, x: 74, y: 115,
        setPosition(x, y) {Object.assign(this, {x, y});}};
    const platform = {holdsLooper: jest.fn().mockResolvedValue(true)};
    return {house, arena, session, player, platform, request: () => house.authorize(player, session, platform)};
}

const key = 'Burrwood · Woodland Folk';
const address = '0x' + 'ab'.repeat(20);
const token = {chainId: 8453, type: 'erc721', contractAddress: '0xae29961b083b77dd63f467ef2197f75a3da93f69'};
const wallet = {walletAddress: address, chainId: 8453};
const held = {assetType: 'looper', collection: key, token, holders: [{balance: 1, wallet}]};

test('one registered Woodland Folk on Base qualifies regardless of other avatars', () => {
    const data = {loopers: [{collection: 'Other'}, held]};
    expect(holdsLooper(data, key, address.toUpperCase())).toBe(true);
    expect(holdsLooper(data, 'Other', address)).toBe(false);
    expect(holdsLooper(data, key, '0x' + 'cd'.repeat(20))).toBe(false);
    expect(() => holdsLooper({}, key, address)).toThrow();
});

test.each([
    ['wrong project', {collection: 'Woodland Folk'}],
    ['wrong contract', {token: {...token, contractAddress: address}}],
    ['wrong chain', {token: {...token, chainId: 1}}],
    ['wrong token type', {token: {...token, type: 'erc1155'}}],
    ['no token', {token: null}],
    ['wrong asset type', {assetType: 'item'}],
    ['wrong holder chain', {holders: [{balance: 1, wallet: {...wallet, chainId: 1}}]}],
    ['transferred', {holders: [{balance: 0, wallet}]}],
    ['rented or pending', {holders: [], rentals: [{wallet}], reservation: true}],
    ['unrelated holder', {holders: [{balance: 1, wallet: {...wallet, walletAddress: '0x' + '01'.repeat(20)}}]}]
])('the same display name cannot grant entry for %s', (_, override) => {
    expect(holdsLooper({loopers: [{...held, ...override}]}, key, address)).toBe(false);
});

test('each entrance authorizes one crossing by this avatar, with free exits', async () => {
    const {house, player, request, platform} = fixture();
    expect(house.canWalk(player, 43, 767)).toBe(false);
    expect(house.canTeleport(player, 43, 767)).toBe(false);
    expect(await request()).toBe(true);
    expect(house.canTeleport({...player}, 43, 767)).toBe(false);
    expect(house.canTeleport(player, 43, 767)).toBe(true);
    expect(house.canTeleport(player, 43, 767)).toBe(false);
    player.setPosition(67, 771);
    expect(house.canWalk(player, 18, 758)).toBe(true);
    expect(house.canWalk(player, 100, 770)).toBe(false);
    expect(house.canTeleport(player, 100, 770)).toBe(false);
    expect(await request()).toBe(true);
    expect(house.canTeleport(player, 100, 770)).toBe(true);
    player.setPosition(100, 768);
    expect(house.canTeleport(player, 43, 767)).toBe(false);
    expect(house.canTeleport(player, 67, 770)).toBe(true);
    player.setPosition(43, 768);
    expect(house.canTeleport(player, 74, 116)).toBe(true);
    expect(platform.holdsLooper).toHaveBeenCalledTimes(2);
});

test('a guest, an absent actor or walking away during lookup cannot unlock a doorway', async () => {
    const {house, player, request, platform} = fixture();
    platform.holdsLooper.mockResolvedValueOnce(false);
    expect(await request()).toBe(false);
    expect(house.canTeleport(player, 43, 767)).toBe(false);
    const check = request();
    player.setPosition(74, 116);
    expect(await check).toBe(false);
    player.setPosition(74, 115);
    expect(house.canTeleport(player, 43, 767)).toBe(false);
    player.walletId = 'someone-else';
    expect(await request()).toBe(false);
    expect(platform.holdsLooper).toHaveBeenCalledTimes(2);
});

test('a saved private checkpoint requires ownership, even if the player logs in outside', async () => {
    const {house, player, platform, session} = fixture();
    player.lastCheckpoint = {id: 47, x: 99, y: 769};
    platform.holdsLooper.mockRejectedValueOnce(new Error('offline'));
    await house.checkSpawn(player, session, platform);
    expect(player).toMatchObject({x: 74, y: 116, lastCheckpoint: {id: 46}});
    expect(session.checkpointId).toBe(46);
    player.setPosition(42, 756);
    await house.checkSpawn(player, session, platform);
    expect(player).toMatchObject({x: 42, y: 756});
    platform.holdsLooper.mockResolvedValueOnce(false);
    await house.checkSpawn(player, session, platform);
    expect(player).toMatchObject({x: 74, y: 116});
});

test('only clearing a fully populated lantern court lights the square', () => {
    const {house, arena, player} = fixture();
    arena.isEmpty.mockReturnValue(true);
    house.tick();
    expect(house.packet(player)).toBeUndefined();
    arena.isFull.mockReturnValueOnce(true);
    arena.isEmpty.mockReturnValueOnce(false);
    house.tick();
    house.tick();
    expect(house.packet(player).rendererExtensions[0].id).toBe('burrwood-roots');
    expect(house.packet({x: 42, y: 756}).rendererExtensions.map(extension => extension.id)).toEqual(['photo-wall']);
});

test('each lower floor blocks shortcuts, allows the climb back and rechecks a saved boss landing', async () => {
    const {house, player, request, platform, session} = fixture();
    const landing = id => map.checkpoints.find(cp => cp.id === id);
    const deepest = landing(55);
    expect(house.canTeleport(player, deepest.x, deepest.y)).toBe(false);
    player.setPosition(100, 770);
    for (const id of [49, 51, 53, 55, 56, 54, 52, 50]) {
        const cp = landing(id);
        const door = map.doors.find(d => d.tx >= cp.x && d.tx < cp.x + cp.w && d.ty >= cp.y && d.ty < cp.y + cp.h);
        expect(house.canWalk(player, door.x, door.y)).toBe(true);
        expect(house.canWalk(player, door.tx, door.ty)).toBe(false);
        player.setPosition(door.x, door.y);
        if (id % 2 === 1) {
            expect(house.canTeleport(player, door.tx, door.ty)).toBe(false);
            expect(await request()).toBe(true);
        }
        expect(house.canTeleport(player, door.tx, door.ty)).toBe(true);
        player.setPosition(door.tx, door.ty);
    }
    expect(house.canWalk(player, 100, 770)).toBe(true);
    expect(platform.holdsLooper).toHaveBeenCalledTimes(4);
    player.setPosition(74, 116);
    player.lastCheckpoint = deepest;
    session.checkpointId = deepest.id;
    platform.holdsLooper.mockResolvedValueOnce(false);
    await house.checkSpawn(player, session, platform);
    expect(player.lastCheckpoint.id).toBe(46);
    expect(session.checkpointId).toBe(46);
});
