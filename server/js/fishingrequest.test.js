global.Types = {};
const Types = require('../../shared/js/gametypes');
const Lakes = require('./lakes');
const {requestFish} = require('./fishingrequest');
const {restoreFishingWeapon} = require('./fishingequipment');
const rods = Object.values(Types.Entities).filter(kind => typeof kind === 'number' && Types.isFishingRod(kind));
const rod = rods[0];
const willow = Types.getKindFromString('burrwood_willowrod');
beforeAll(() => {
    require('./fishingareas').installDefinitions(require('path').resolve(__dirname, '../..'), Lakes);
    require('../world-definitions/burrwood').register(require('./worlddefinitions').definitions);
});
let player, world, session, params, equipment;
const model = (level = 10) => ({getLevel: () => level, loadItemData: jest.fn().mockResolvedValue(), syncExperience: jest.fn()});
beforeEach(() => {
    player = {hasEnteredGame: true, hitPoints: 10, isDead: false, x: 4, y: 3, weapon: rod, nftWeapon: model(),
        getNFTWeapon: () => player.nftWeapon, getNFTSpecialItemActiveTrait: () => null,
        playerClassModifiers: {isModiferActive: () => false}, broadcast: jest.fn(), equip: kind => ({kind})};
    world = {id: 'world_one', map: {width: 20, height: 20, getLakeName: (x, y) => x === 4 && y === 4 ? 'cobFarmLake' : null},
        getPlayerById: () => player, announceSpawnFloat: jest.fn()};
    session = {mapId: 'world_one', entityId: 1};
    params = {lakeName: 'cobFarmLake', x: '4', y: '4'};
    equipment = {getInventory: jest.fn().mockResolvedValue({tools: []}), createRod: jest.fn(() => model())};
});
const cast = (s = session, p = params) => requestFish(s, {world_one: world}, p, 1000, equipment);
const ownRods = (...kinds) => equipment.getInventory.mockResolvedValue({tools: kinds.map(kind => ({nftId: Types.getKindAsString(kind).replace(/^NFT_/, '0x')}))});
function holdSword() {
    player.weapon = Types.Entities.SWORD1;
    player.nftWeapon = model();
    player.weaponLevel = 7;
    player.walletId = 'wallet';
    player.nftId = 'avatar';
}
function castBurrwood(lakeName) {
    const burrwood = {...world, id: 'world_burrwood', map: {...world.map, getLakeName: () => lakeName}};
    return requestFish({...session, mapId: 'burrwood'}, {burrwood}, {...params, lakeName}, 1000, equipment);
}

test('server accepts a nearby cast from a rod and records the exact saved table', async () => {
    expect((await cast()).body).toMatchObject({allowed: true, speed: expect.any(Number), fish: expect.any(String), rod: Types.getKindAsString(rod)});
    expect(player.pendingFish).toMatchObject({lakeName: 'cobFarmLake', mapId: 'world_one', spot: {x: 4, y: 4}, expiresAt: 61000});
    expect(Lakes.cobFarmLake.fish[player.pendingFish.name]).toBeDefined();
    expect(world.announceSpawnFloat).toHaveBeenCalledWith(player, 4, 4, undefined);
    expect(player.fishingSpot).toEqual({x: 4, y: 3});
    expect(equipment.getInventory).not.toHaveBeenCalled();
});
test.each(['COMPLETED', 'FINISHED'])('the %s postcard grants a matching float for the angler and nearby players, even away from Burrwood', async status => {
    session.gameData = {quests: {[status]: [{questKey: 'BURR_MORNING'}]}};
    const {body} = await cast();
    expect(body).toMatchObject({rod: Types.getKindAsString(rod), floatSprite: 'float-burrwood_sunrise'});
    expect(world.announceSpawnFloat).toHaveBeenCalledWith(player, 4, 4, body.floatSprite);
});
test('a cast cannot claim the Sunrise Float from request data or an unfinished quest', async () => {
    session.gameData = {quests: {IN_PROGRESS: [{id: 'BURR_MORNING'}], COMPLETED: [{id: 'BURR_FISH'}]}};
    const {body} = await cast(session, {...params, floatSprite: 'float-burrwood_sunrise'});
    expect(body.allowed).toBe(true);
    expect(body.floatSprite).toBeUndefined();
    expect(world.announceSpawnFloat).toHaveBeenCalledWith(player, 4, 4, undefined);
});
test.each([
    ['dead', p => p.isDead = true], ['not entered', p => p.hasEnteredGame = false],
    ['sword without a rod', p => p.weapon = Types.Entities.SWORD1], ['diagonal', p => p.x = 3],
    ['distant', p => p.y = 1], ['standing on water', p => p.y = 4], ['rod too low', p => p.nftWeapon = model(0)]
])('rejects %s without starting a cast', async (name, change) => {
    change(player);
    expect((await cast()).body.allowed).toBe(false);
    expect(player.pendingFish).toBeUndefined();
    expect(world.announceSpawnFloat).not.toHaveBeenCalled();
});
test.each([{x: '4.5'}, {x: '99'}, {lakeName: 'cobFarmRiver'}, {lakeName: 'missing'}, {y: 'NaN'}])('rejects forged water %j', async extra => {
    expect((await cast(session, {...params, ...extra})).body.allowed).toBe(false);
    expect(player.pendingFish).toBeUndefined();
    expect(equipment.getInventory).not.toHaveBeenCalled();
});
test('expired sessions and departed players return an actionable rejection', async () => {
    expect((await cast(null)).status).toBe(404);
    world.getPlayerById = () => null;
    expect((await cast()).body.allowed).toBe(false);
});
test('a sword holder automatically uses an owned rod and restores the loaded weapon intact', async () => {
    holdSword(); ownRods(rod);
    const sword = player.nftWeapon;
    expect((await cast()).body.allowed).toBe(true);
    expect(equipment.getInventory).toHaveBeenCalledWith('wallet', 'avatar');
    expect(player.weapon).toBe(rod);
    expect(player.broadcast).toHaveBeenCalledWith({kind: rod}, false);
    restoreFishingWeapon(player);
    expect(player).toMatchObject({weapon: Types.Entities.SWORD1, weaponLevel: 7});
    expect(player.nftWeapon).toBe(sword);
    expect(player.broadcast).toHaveBeenLastCalledWith({kind: Types.Entities.SWORD1}, false);
});
test('a saved inventory rod enables level one fishing without a platform tool and restores the original equipment', async () => {
    holdSword();
    const sword = player.nftWeapon;
    expect(Types.isTool(willow)).toBe(true);
    expect(Types.isSpecialItem(willow)).toBe(false);
    session.gameData = {items: {[willow]: 1}};
    expect((await cast()).body).toMatchObject({allowed: true, rod: 'burrwood_willowrod'});
    expect(player.weapon).toBe(willow);
    expect(player.getNFTWeapon()).toBeUndefined();
    expect(equipment.createRod).not.toHaveBeenCalled();
    player.pendingFish = null;
    expect((await cast()).body.allowed).toBe(true);
    player.pendingFish = null;
    world.map.getLakeName = () => 'burrwoodReeds';
    expect((await cast(session, {...params, lakeName: 'burrwoodReeds'})).body).toMatchObject({allowed: false, reqLevel: 2});
    expect(session.gameData.items[willow]).toBe(1);
    restoreFishingWeapon(player);
    expect(player.nftWeapon).toBe(sword);
    expect(player.weapon).toBe(Types.Entities.SWORD1);
});
test('the Willow Rod reaches the millpool from Pike’s dock and cannot select it from the dam bank', async () => {
    const {width, height, fishingTiles} = require('../maps/world_server_burrwood.json');
    world.map = {width, height, getLakeName: (x, y) => fishingTiles[y * width + x]};
    holdSword();
    session.gameData = {items: {[willow]: 1}};
    const target = {x: 15, y: 121, lakeName: 'burrwoodMillpool'};
    Object.assign(player, {x: 25, y: 107});
    expect((await cast(session, target)).body.allowed).toBe(false);
    expect((await cast(session, {...target, x: 24, y: 107})).body.allowed).toBe(false);
    expect(player.pendingFish).toBeUndefined();
    Object.assign(player, {x: 15, y: 119});
    const {body} = await cast(session, target);
    expect(body).toMatchObject({allowed: true, rod: 'burrwood_willowrod'});
    expect(Lakes.burrwoodMillpool.fish[body.fish]).toBeDefined();
    expect(player.pendingFish).toMatchObject({lakeName: target.lakeName, name: body.fish});
    expect(world.announceSpawnFloat).toHaveBeenCalledTimes(1);
});

test('a starter Willow Rod catches Petalfin in Plum Forest but cannot claim its pond from the brook', async () => {
    const {width, height, fishingTiles} = require('../maps/world_server_burrwood.json');
    world.map = {width, height, getLakeName: (x, y) => fishingTiles[y * width + x]};
    holdSword();
    session.mapId = 'burrwood';
    session.gameData = {items: {[willow]: 1}};
    const lakeName = world.map.getLakeName(132, 943);
    const attempt = (x, y) => requestFish(session, {burrwood: world}, {x, y, lakeName}, 1000, equipment);
    Object.assign(player, {x: 124, y: 136});
    expect((await attempt(124, 137)).body.allowed).toBe(false);
    expect(player.pendingFish).toBeUndefined();
    Object.assign(player, {x: 132, y: 944});
    const utils = require('./utils');
    const roll = jest.spyOn(utils, 'random').mockReturnValue(0);
    const pick = jest.spyOn(utils, 'shuffleAndGetRandom').mockImplementation(pool => pool.find(id => id === 'petalfin'));
    try {
        const {body} = await attempt(132, 943);
        expect(body).toMatchObject({allowed: true, rod: 'burrwood_willowrod', fish: 'petalfin'});
        expect(player.pendingFish).toMatchObject({name: 'petalfin', lakeLvl: 1, spot: {x: 132, y: 943}});
    } finally {
        roll.mockRestore();
        pick.mockRestore();
    }
});

test('Lavaland needs the first Willow upgrade and rejects casts on the deck or with a forged pool', async () => {
    const {width, height, fishingTiles} = require('../maps/world_server_burrwood.json');
    world.map = {width, height, getLakeName: (x, y) => fishingTiles[y * width + x]};
    holdSword();
    Object.assign(player, {x: 44, y: 951});
    session.mapId = 'burrwood';
    session.gameData = {items: {[willow]: 1}, choices: []};
    const target = {x: 46, y: 951, lakeName: 'burrwoodLava'};
    const attempt = params => requestFish(session, {burrwood: world}, params, 1000, equipment);
    expect((await attempt(target)).body).toMatchObject({allowed: false, reqLevel: 2});
    session.gameData.choices.push('burr:willow:knot');
    expect((await attempt({...target, x: 45})).body.allowed).toBe(false);
    expect((await attempt({...target, lakeName: 'mainLava'})).body.allowed).toBe(false);
    expect(player.pendingFish).toBeUndefined();
    const {body} = await attempt(target);
    expect(body).toMatchObject({allowed: true, rod: 'burrwood_willowrod'});
    expect(Lakes.burrwoodLava.fish[body.fish]).toBeDefined();
    expect(player.pendingFish).toMatchObject({lakeName: target.lakeName, name: body.fish, spot: {x: 46, y: 951}});
});

test('a new angler in Burrwood gets directions to the free rod without changing other maps', async () => {
    holdSword();
    const result = await castBurrwood('cobFarmLake');
    expect(result.body).toMatchObject({allowed: false, error: expect.stringMatching(/Bobbin.*Stump Square pier/)});
    expect((await cast()).body.error).not.toContain('Bobbin');
});
test('a level three Willow Rod does not displace a level two NFT rod at the reeds', async () => {
    holdSword(); ownRods(rod);
    equipment.createRod.mockReturnValue(model(2));
    session.gameData = {items: {[willow]: 1}, choices: ['burr:willow:knot', 'burr:willow:guide']};
    expect((await castBurrwood('burrwoodReeds')).body.rod).toBe(Types.getKindAsString(rod));
});
test('the last-used rod is preferred, and a no-longer-owned rod is replaced by an owned one', async () => {
    holdSword(); ownRods(rod, rods[1]); player.lastFishingRod = rods[1];
    await cast(); expect(player.weapon).toBe(rods[1]);
    restoreFishingWeapon(player); player.pendingFish = null; ownRods(rod);
    await cast(); expect(player.weapon).toBe(rod);
});
test.each(['missing', 'low-level', 'inventory-error', 'load-error'])('%s rods leave the weapon equipped', async state => {
    holdSword(); ownRods(rod);
    const sword = player.nftWeapon;
    if (state === 'missing') ownRods();
    if (state === 'low-level') equipment.createRod.mockReturnValue(model(0));
    if (state === 'inventory-error') equipment.getInventory.mockRejectedValue(new Error('offline'));
    if (state === 'load-error') equipment.createRod.mockReturnValue({...model(), loadItemData: jest.fn().mockRejectedValue(new Error('offline'))});
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect((await cast()).body.allowed).toBe(false);
    expect(player.weapon).toBe(Types.Entities.SWORD1); expect(player.nftWeapon).toBe(sword);
    expect(player.broadcast).not.toHaveBeenCalled(); expect(player.fishingRequest).toBeNull();
    error.mockRestore();
});
test.each(['move', 'death', 'disconnect', 'cancel', 'equipment', 'map'])('a pending rod lookup cannot cast after %s', async state => {
    holdSword();
    let finish;
    equipment.getInventory.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const pending = cast();
    if (state === 'move') player.x = 9;
    if (state === 'death') player.isDead = true;
    if (state === 'disconnect') player.disconnected = true;
    if (state === 'cancel') player.fishingRequest = null;
    if (state === 'equipment') player.weapon = Types.Entities.SWORD2;
    if (state === 'map') world.getPlayerById = () => null;
    finish({tools: [{nftId: Types.getKindAsString(rod)}]});
    expect((await pending).body.allowed).toBe(false);
    expect(player.broadcast).not.toHaveBeenCalled(); expect(player.pendingFish).toBeUndefined();
});
test('rod level data finishes loading before a cast is approved', async () => {
    let finish;
    player.fishingRodReady = new Promise(resolve => { finish = resolve; });
    player.nftWeapon = model(0);
    const pending = cast();
    expect(world.announceSpawnFloat).not.toHaveBeenCalled();
    player.nftWeapon.getLevel = () => 10; finish();
    expect((await pending).body.allowed).toBe(true);
});
test('parallel or repeated cast requests cannot replace an active catch', async () => {
    const first = cast();
    expect((await cast()).body.allowed).toBe(false);
    await first;
    const fish = player.pendingFish;
    expect((await cast()).body.allowed).toBe(false);
    expect(player.pendingFish).toBe(fish);
});
test('the Willow Rod rereads local upgrades between casts and stays level one elsewhere', async () => {
    holdSword();
    session.gameData = {items: {[willow]: 1}, choices: ['burr:willow:knot']};
    expect((await castBurrwood('burrwoodReeds')).body).toMatchObject({allowed: true, rod: 'burrwood_willowrod'});
    player.pendingFish = null;
    expect((await castBurrwood('burrwoodSpring')).body).toMatchObject({allowed: false, reqLevel: 3});
    session.gameData.choices.push('burr:willow:guide');
    expect((await castBurrwood('burrwoodSpring')).body).toMatchObject({allowed: true, rod: 'burrwood_willowrod'});
    player.pendingFish = null;
    world.map.getLakeName = () => 'burrwoodReeds';
    expect((await cast(session, {...params, lakeName: 'burrwoodReeds'})).body).toMatchObject({allowed: false, reqLevel: 2});
});
test('an upgrade without an owned Willow Rod cannot start a cast', async () => {
    holdSword();
    session.gameData = {items: {[willow]: 0}, choices: ['burr:willow:knot', 'burr:willow:guide']};
    expect((await castBurrwood('burrwoodSpring')).body.allowed).toBe(false);
    expect(world.announceSpawnFloat).not.toHaveBeenCalled();
});
test.each(['equipped', 'inventory'])('an underlevelled %s NFT rod yields to the upgraded Willow without sharing its trait', async source => {
    const nft = model(1);
    player.lastFishingRod = rod;
    if (source === 'equipped') player.nftWeapon = nft;
    else {
        holdSword();
        ownRods(rod);
        equipment.createRod.mockReturnValue(nft);
    }
    player.getNFTSpecialItemActiveTrait = () => player.getNFTWeapon() === nft ? 'double_catch' : undefined;
    session.gameData = {items: {[willow]: 1}, choices: ['burr:willow:knot', 'burr:willow:guide']};
    const {body} = await castBurrwood('burrwoodReeds');
    expect(body).toMatchObject({allowed: true, rod: 'burrwood_willowrod', difficulty: Lakes.getDifficulty(3, 'burrwoodReeds').difficulty});
    expect(player.getNFTWeapon()).toBeUndefined();
    expect(player.pendingFish.double).toBe(false);
    expect(player.lastFishingRod).toBe(rod);
    expect(nft.syncExperience).toHaveBeenCalledTimes(source === 'equipped' ? 1 : 0);
});
test('a held Willow Rod can switch to a stronger NFT rod and use its trait without losing the saved sword', async () => {
    holdSword();
    const sword = player.nftWeapon, nft = model(3);
    session.gameData = {items: {[willow]: 1}, choices: ['burr:willow:knot']};
    expect((await castBurrwood('burrwoodReeds')).body.rod).toBe('burrwood_willowrod');
    player.pendingFish = null;
    ownRods(rod);
    equipment.createRod.mockReturnValue(nft);
    player.getNFTSpecialItemActiveTrait = () => player.getNFTWeapon() === nft ? 'double_catch' : undefined;
    expect((await castBurrwood('burrwoodSpring')).body.rod).toBe(Types.getKindAsString(rod));
    expect(player.pendingFish.double).toBe(true);
    expect(player.getNFTWeapon()).toBe(nft);
    restoreFishingWeapon(player);
    expect(player.getNFTWeapon()).toBe(sword);
});

test('a denied recast leaves the already equipped rod and remembered weapon intact', async () => {
    holdSword(); ownRods(rod);
    const sword = player.nftWeapon;
    await cast();
    const equippedRod = player.nftWeapon;
    player.pendingFish = null;
    equippedRod.getLevel = () => 0;
    expect((await cast()).body.allowed).toBe(false);
    expect(player.weapon).toBe(rod); expect(player.nftWeapon).toBe(equippedRod);
    expect(player.fishingWeapon.nftWeapon).toBe(sword);
    expect(equipment.getInventory).toHaveBeenCalledTimes(1);
});

test.each([[1, 0, 998], [20, 998, 0]])('Starfall doubles the level %i target and keeps a legendary from either roll', async (level, first, second) => {
    const {mix} = require('../../shared/js/burrwood-brewing');
    const ingredients = require('../world-definitions/burrwood-ingredients');
    const itemEffects = require('../world-definitions/burrwood-brew-effects')(world);
    world.scenes = {itemEffects};
    player.nftWeapon = model(level);
    const {width, fishingTiles} = require('../maps/world_server_burrwood.json');
    const bend = fishingTiles[122 * width + 132];
    const normal = Lakes.getDifficulty(level, bend);
    itemEffects.apply(player, mix(ingredients.get('fallstar'), ingredients.get('petalfin'), ingredients.get('glasslotus')), Date.now());
    const roll = jest.spyOn(require('./utils'), 'random').mockReturnValueOnce(first).mockReturnValueOnce(second);
    try {
        const {body} = await castBurrwood(bend);
        expect(body).toMatchObject({allowed: true, fish: 'willowveil', difficulty: 2 * normal.difficulty, bullseyeSize: normal.bullseye});
        expect(roll).toHaveBeenCalledTimes(2);
        expect(player.pendingFish).toMatchObject({name: 'willowveil', double: false});
    } finally {roll.mockRestore();}
});

test('a fishing bonus rolls on the verified table and scales the target without awarding extra catches', async () => {
    const fishing = jest.fn(() => ({width: .85, reroll: true}));
    world.scenes = {itemEffects: {fishing}};
    const pick = jest.spyOn(Lakes, 'getRandomFish').mockReturnValue('willowveil');
    try {
        expect((await castBurrwood('burrwoodBrook')).body).toMatchObject({allowed: true, fish: 'willowveil',
            difficulty: Math.round(.85 * Lakes.getDifficulty(10, 'burrwoodBrook').difficulty)});
        expect(fishing).toHaveBeenCalledWith(player, 4, 4, null);
        expect(pick).toHaveBeenCalledWith('burrwoodBrook', true);
        expect(player.pendingFish.double).toBe(false);
        await castBurrwood('burrwoodBrook');
        expect(fishing).toHaveBeenCalledTimes(1);
    } finally {pick.mockRestore();}
});
