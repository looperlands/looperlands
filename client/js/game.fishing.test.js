const fs = require('fs');
const vm = require('vm');
global.Types = {};

function setup() {
    let barVisible = false;
    const modules = Object.fromEntries(['mob', 'player', 'item', 'npc', 'chest'].map(name => [name, class {}]));
    const axios = {get: jest.fn()};
    const sandbox = {
        define(dependencies, factory) {
            modules.current = typeof dependencies === 'function' ? dependencies()
                : factory(...dependencies.map(name => modules[name]));
        },
        axios, console: {error: jest.fn()}, setTimeout, clearTimeout, setInterval, clearInterval,
        Date, Math, Types: require('../../shared/js/gametypes'), AltNames: {getName: fish => fish},
        $: selector => ({hasClass: name => selector === '#fishingbar' && name === 'active' && barVisible,
            filter: () => [], is: () => false}),
    };
    vm.createContext(sandbox);
    for (const name of ['lib/class', 'float', 'game']) {
        vm.runInContext(fs.readFileSync(require.resolve(`./${name}`), 'utf8'), sandbox);
        modules[name] = modules.current;
    }
    const game = Object.assign(Object.create(modules.game.prototype), {
        sessionId: 'session', player: {id: 1, isFishing: false, orientation: 'right',
            getWeaponName: () => 'rod', getOrientationTo: () => 'right', hasTarget: () => false, idle: jest.fn(),
            animate: jest.fn()},
        map: {getBaseLakeName: () => undefined, getLakeName: () => 'm88nDreamPond1', isDoor: () => false, isColliding: () => true}, floats: {}, fish: {},
        fishingData: {fishName: null, fishPos: 0}, renderer: {scale: 1}, camera: {isVisible: () => true},
        app: {setFish: jest.fn(), setFishPos: jest.fn(), setFishingTarget: jest.fn(),
            showFishing: jest.fn(() => {barVisible = true;}), hideFishing: jest.fn(() => {barVisible = false;}),
            holdFishing: jest.fn(() => {barVisible = false;})},
        client: {sendFishingResult: jest.fn()}, showNotification: jest.fn(),
        audioManager: {playSound: jest.fn(), playFishingSound: jest.fn()}, renderStatistics: jest.fn(),
    });
    game.getEntityById = () => game.player;
    sandbox.self = game;
    return {game, axios, Float: modules.float};
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });
const settle = async () => { await Promise.resolve(); await Promise.resolve(); };
const catchResponse = {data: {allowed: true, fish: 'm88ndreamduckyy', difficulty: 5, speed: 20, bullseyeSize: 1}};

test('changing camera zoom during a bite keeps the fish and bullseye in the same meter coordinates', () => {
    jest.spyOn(Math, 'random').mockReturnValue(0.5);
    const {game} = setup();
    const elements = Object.fromEntries(['fish', 'fish-box', 'fishingtarget', 'fishingtargetbullseye']
        .map(id => [id, {style: {}}]));
    vm.runInNewContext(fs.readFileSync(require.resolve('./app'), 'utf8'), {
        Class: {extend: methods => methods},
        document: {getElementById: id => elements[id]},
        define: (_, factory) => { game.app = factory(() => ({addClass() {}, removeClass() {}})); }
    });
    game.app.game = game;
    game.renderer.scale = 2;
    game.fish.pennyfin = {getUrlByScale: scale => 'img/' + scale + '/pennyfin.png'};
    game.player.isFishing = true;
    game.playCatchFish('pennyfin', 20, 10, 2);
    game.renderer.scale = 3;
    const bullseye = parseInt(elements.fishingtarget.style.top) + parseInt(elements.fishingtargetbullseye.style.top);
    jest.advanceTimersByTime((bullseye - 12) * 10);
    expect(elements.fish.style.backgroundImage).toContain('img/1/pennyfin.png');
    expect(elements.fishingtarget.style.height).toBe('20px');
    expect(elements.fishingtargetbullseye.style.height).toBe('2px');
    expect(parseInt(elements['fish-box'].style.marginTop) + 12).toBe(bullseye);
    game.clickFishingBar();
    expect(game.client.sendFishingResult).toHaveBeenCalledWith(true, true);
});

test('a denied cast releases the fishing state so another pond can be tried', async () => {
    const {game, axios} = setup();
    axios.get.mockResolvedValueOnce({data: {allowed: false, reqLevel: 7}}).mockResolvedValue(catchResponse);
    game.startFishing(2, 3);
    await settle();
    expect(game.player.isFishing).toBe(false);
    game.startFishing(4, 5);
    await settle();
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(game.floats[1]).toBeDefined();
    expect(game.app.showFishing).not.toHaveBeenCalled();
    expect(game.client.sendFishingResult).not.toHaveBeenCalled();
});

test('a failed request explains why the cast stopped and allows retry', async () => {
    const {game, axios} = setup();
    axios.get.mockRejectedValueOnce(new Error('Could not get fish')).mockResolvedValue(catchResponse);
    game.startFishing(2, 3);
    await settle();
    expect(game.player.isFishing).toBe(false);
    expect(game.showNotification).toHaveBeenCalledWith('Could not cast. Please try again.');
    expect(jest.getTimerCount()).toBe(0);
    game.startFishing(2, 3);
    await settle();
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(game.player.isFishing).toBe(true);
    expect(game.floats[1]).toBeDefined();
});

test.each([[0, 6000], [0.5, 9000]])('a cast stays active until the bite (random=%s, wait=%s)', async (random, wait) => {
    jest.spyOn(Math, 'random').mockReturnValue(random);
    const {game, axios} = setup();
    axios.get.mockResolvedValue(catchResponse);
    game.startFishing(2, 3);
    await settle();
    jest.advanceTimersByTime(wait - 1);
    expect(game.player.isFishing).toBe(true);
    expect(game.floats[1]).toEqual(expect.objectContaining({gridX: 2, gridY: 3}));
    expect(game.audioManager.playFishingSound.mock.calls.map(([cue]) => cue)).toEqual(['cast', 'land']);
    expect(game.app.showFishing).not.toHaveBeenCalled();
    expect(game.client.sendFishingResult).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(game.floats[1].biteAt).toBe(Date.now());
    expect(game.audioManager.playFishingSound).toHaveBeenLastCalledWith('bite', game.floats[1]);
    expect(game.app.showFishing).toHaveBeenCalledTimes(1);
    expect(game.player.isFishing).toBe(true);
    expect(game.showNotification).not.toHaveBeenCalled();
});

test('a successful catch clears its escape timer and allows another cast immediately', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const {game, axios} = setup();
    axios.get.mockResolvedValue(catchResponse);
    game.startFishing(2, 3);
    await settle();
    jest.advanceTimersByTime(6000);
    game.fishingData.fishPos = game.fishingData.targetPos + game.fishingData.bullseyeRelPos - 12;
    game.clickFishingBar();
    expect(game.player.isFishing).toBe(false);
    expect(game.client.sendFishingResult).toHaveBeenCalledWith(true, true);
    expect(game.floats[1].reelAt).toBe(Date.now());

    // A confirmed card may still be flipping and waiting to play its sound.
    game.app.fishingCatch = {clear: jest.fn()};
    game.startFishing(2, 3);
    await settle();
    expect(game.app.fishingCatch.clear).not.toHaveBeenCalled();
    jest.advanceTimersByTime(7000); // Includes the first cast's former escape deadline.
    expect(game.player.isFishing).toBe(true);
    expect(game.floats[1]).toBeDefined();
    expect(game.app.showFishing).toHaveBeenCalledTimes(2);
    expect(game.client.sendFishingResult).toHaveBeenCalledTimes(1);
    expect(game.showNotification).not.toHaveBeenCalled();
    expect(game.audioManager.playSound).not.toHaveBeenCalledWith('fishingsuccess');
});

async function reelAtShore(offset = 0, response = catchResponse) {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const {game, axios} = shoreFixture();
    axios.get.mockResolvedValue(response);
    game.startFishing(2, 4);
    await settle();
    jest.advanceTimersByTime(6000);
    game.fishingData.fishPos = game.fishingData.targetPos - 12 + offset;
    game.clickFishingBar();
    return {game, axios};
}

test('reeling a catch recasts once at the original tile and leaves the next bite to the player', async () => {
    const {game, axios} = await reelAtShore();
    expect(game.client.sendFishingResult).toHaveBeenCalledWith(true, false);
    expect(axios.get).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(2000);
    await settle();
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(axios.get).toHaveBeenLastCalledWith('/session/session/requestFish/m88nDreamPond1/2/4');
    expect(game.floats[1]).toMatchObject({gridX: 2, gridY: 4});
    jest.advanceTimersByTime(6000);
    expect(game.app.showFishing).toHaveBeenCalledTimes(2);
    expect(game.client.sendFishingResult).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(30000);
    expect(game.client.sendFishingResult).toHaveBeenLastCalledWith(false, false);
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(game.player.isFishing).toBe(false);
});

test('a mistimed reel keeps the failure feedback visible before trying the same spot again', async () => {
    const {game, axios} = await reelAtShore(-1);
    expect(game.client.sendFishingResult).toHaveBeenCalledWith(false, false);
    expect(game.app.holdFishing).toHaveBeenCalledWith(false);
    jest.advanceTimersByTime(1999);
    expect(axios.get).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await settle();
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(game.floats[1]).toMatchObject({gridX: 2, gridY: 4});
});

test.each([
    ['stopping fishing', game => game.stopFishing()],
    ['walking away', game => { game.player.gridX++; }],
    ['starting to move', game => { game.player.path = [[2, 2], [3, 2]]; }],
    ['switching weapons', game => { game.player.getWeaponName = () => 'sword1'; }],
    ['entering combat', game => { game.player.hasTarget = () => true; }],
    ['starting a minigame', game => { game.arcadeSession = {}; }],
    ['dying', game => { game.player.isDead = true; }],
    ['disconnecting', game => { game.disconnected = true; }],
    ['changing maps', game => { game.mapTransition = {active: true}; }],
    ['changing sessions', game => { game.sessionId = 'new-session'; }],
])('%s after reeling prevents the automatic cast', async (_, interrupt) => {
    const {game, axios} = await reelAtShore();
    interrupt(game);
    jest.advanceTimersByTime(3000);
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(game.client.sendFishingResult).toHaveBeenCalledTimes(1);
    expect(game.player.isFishing).toBe(false);
});

test('a manual cast takes precedence even if the new spot rejects it', async () => {
    const {game, axios} = await reelAtShore();
    axios.get.mockResolvedValueOnce({data: {allowed: false, reqLevel: 7}});
    game.startFishing(3, 2);
    await settle();
    jest.advanceTimersByTime(3000);
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(game.player.isFishing).toBe(false);
});

test('a successful local result waits for the server award and cannot submit twice', async () => {
    const {game, axios} = setup();
    axios.get.mockResolvedValue(catchResponse);
    game.startFishing(2, 3); await settle();
    jest.advanceTimersByTime(12000);
    game.fishingData.fishPos = game.fishingData.targetPos + game.fishingData.bullseyeRelPos - 12;
    game.clickFishingBar(); game.clickFishingBar();
    expect(game.audioManager.playFishingSound).toHaveBeenLastCalledWith('reel', game.player);
    jest.advanceTimersByTime(game.floats[1].reelDuration);
    expect(game.floats[1]).toBeUndefined();
    expect(game.client.sendFishingResult).toHaveBeenCalledTimes(1);
    expect(game.showNotification).not.toHaveBeenCalled();
    expect(game.audioManager.playSound).not.toHaveBeenCalledWith('fishingsuccess');
});

test('an old held bar cannot hide a new cast', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const {game, axios} = setup();
    game.player.isFishing = true;
    game.finishFishing(false, 9000, false);
    axios.get.mockResolvedValue(catchResponse);
    game.startFishing(2, 3); await settle();
    jest.advanceTimersByTime(6000);
    game.app.hideFishing.mockClear();
    jest.advanceTimersByTime(3000);
    expect(game.app.hideFishing).not.toHaveBeenCalled();
    expect(game.player.isFishing).toBe(true);
});

test('the escape timer starts at the bite and reports the fish escaping after seven seconds', () => {
    const {game} = setup();
    game.player.isFishing = true;
    game.floats[1] = {};
    game.playCatchFish('m88ndreamduckyy', 5, 20, 1);
    expect(game.app.showFishing).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(6999);
    expect(game.player.isFishing).toBe(true);
    expect(game.client.sendFishingResult).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(game.player.isFishing).toBe(false);
    expect(game.showNotification).toHaveBeenCalledWith('m88ndreamduckyy escaped!');
    expect(game.client.sendFishingResult).toHaveBeenCalledWith(false, false);
    expect(game.floats[1]).toBeUndefined();
    expect(jest.getTimerCount()).toBe(0);
});

test('saved-water cast rejections show the server explanation',async()=>{
    const {game,axios}=setup();axios.get.mockResolvedValue({data:{allowed:false,error:'Equip a fishing rod before casting.'}});game.startFishing(2,3);await settle();expect(game.showNotification).toHaveBeenCalledWith('Equip a fishing rod before casting.');expect(game.player.isFishing).toBe(false);
});

function killNotification(name) {
    let handler;const source=fs.readFileSync(require.resolve('./game'),'utf8');const start=source.indexOf('                    self.client.onPlayerKillMob(function');const end=source.indexOf('                    self.client.onPlayerChangeHealth',start);
    const game={renderStatistics:jest.fn(),showNotification:jest.fn(),storage:{incrementTotalKills:jest.fn(),incrementRatCount:jest.fn(),incrementSkeletonCount:jest.fn()},client:{onPlayerKillMob(fn){handler=fn;}}};
    vm.runInNewContext(source.slice(start,end),{self:game,Types:{isMob:kind=>typeof kind==='number',getKindAsString:()=> name,Entities:{RAT:2}},AltNames:{getName:()=> name},_:{include:(items,value)=>items.includes(value)}});
    return {game, handler};
}

test('fishing XP refreshes stats without treating a fish as a mob kill',()=>{
    const {game, handler} = killNotification('rat');
    expect(()=>handler('cobguppy',13)).not.toThrow();expect(game.renderStatistics).toHaveBeenCalledTimes(1);expect(game.storage.incrementTotalKills).not.toHaveBeenCalled();handler(2,10);expect(game.storage.incrementTotalKills).toHaveBeenCalledTimes(1);
});

test('a boss title keeps its own article in the victory message', () => {
    const {game, handler} = killNotification('The Kiln King');
    handler(123, 10);
    expect(game.showNotification).toHaveBeenCalledWith('You defeated the Kiln King');
});

test('water can be selected while holding a weapon, with the same distance and axis rules', () => {
    const {game} = setup();
    game.player.weaponName = 'sword1';
    game.player.isOnSameAxis = (x, y) => x === 2 || y === 2;
    game.player.isNear = pos => Math.abs(pos.gridX - 2) + Math.abs(pos.gridY - 2) <= 2;
    game.map.getLakeName = (x, y) => y === 4 ? 'pond' : null;
    expect(game.canFish(2, 4, false)).toEqual({gridX: 2, gridY: 4});
    expect(game.canFish(3, 4, false)).toBe(false);
    expect(game.canFish(2, 5, false)).toBe(false);
    game.player.getOneStepFurther = () => ({gridX: 2, gridY: 4});
    expect(game.canFish(2, 3, true)).toEqual({gridX: 2, gridY: 4});
});
test('a cancelled pending request cannot cast a float or overlap a newer request', async () => {
    const {game, axios} = setup();
    let finish;
    axios.get.mockReturnValue(new Promise(resolve => {finish = resolve;}));
    game.startFishing(2, 3);
    game.stopFishing();
    game.startFishing(4, 5);
    expect(axios.get).toHaveBeenCalledTimes(1);
    finish(catchResponse); await settle();
    expect(game.floats[1]).toBeUndefined();
    expect(game.player.isFishing).toBe(false);
    expect(jest.getTimerCount()).toBe(0);
    expect(game.client.sendFishingResult).toHaveBeenLastCalledWith(false, false);
    game.startFishing(4, 5); expect(axios.get).toHaveBeenCalledTimes(2);
});
test('the accepted rod determines the float even before its equipment broadcast arrives', async () => {
    const {game, axios} = setup();
    axios.get.mockResolvedValue({data: {...catchResponse.data, rod: 'selected-rod'}});
    game.startFishing(2, 3); await settle();
    expect(game.floats[1].spriteName).toBe('item-selected-rod');
});

test('a cosmetic float preserves the equipped rod for the next automatic cast', async () => {
    const {game, axios} = await reelAtShore(0, {data: {...catchResponse.data, rod: 'rod', floatSprite: 'float-burrwood_sunrise'}});
    jest.advanceTimersByTime(2000);
    await settle();
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(game.floats[1]).toMatchObject({rodName: 'rod', floatSprite: 'float-burrwood_sunrise'});
});

test('walking away during the swing cancels the line, splash and bite', async () => {
    const {game, axios} = setup();
    axios.get.mockResolvedValue(catchResponse);
    game.startFishing(2, 3); await settle();
    expect(game.player.animate).toHaveBeenCalledWith('atk', 75, 1);
    expect(game.floats[1]).toBeDefined();
    game.clickFishingBar(); // Input before the bite cannot hook a fish.
    expect(game.client.sendFishingResult).not.toHaveBeenCalled();
    game.stopFishing();
    jest.advanceTimersByTime(30000);
    expect(game.floats[1]).toBeUndefined();
    expect(game.audioManager.playFishingSound.mock.calls.map(([cue]) => cue)).toEqual(['cast']);
    expect(game.app.showFishing).not.toHaveBeenCalled();
    expect(game.client.sendFishingResult).toHaveBeenCalledTimes(1);
});

test('observer casts survive an offscreen caster and a replacement owns its landing and lifetime', () => {
    const {game, Float} = setup();
    game.camera.isVisible = () => false;
    const first = new Float(2, 3, 7, 'old-rod');
    game.castFloat(first);
    expect(game.floats[7]).toBe(first);
    expect(game.player.animate).not.toHaveBeenCalled();
    jest.advanceTimersByTime(200);
    const next = new Float(3, 3, 7, 'new-rod');
    game.getEntityById = () => undefined;
    game.castFloat(next);
    jest.advanceTimersByTime(first.despawnDuration - 200);
    expect(game.floats[7]).toBe(next);
    expect(game.audioManager.playFishingSound.mock.calls.filter(([cue]) => cue === 'land')).toEqual([['land', next]]);
    game.removeFloat(7); game.removeFloat(7);
    expect(jest.getTimerCount()).toBe(0);
    expect(game.client.sendFishingResult).not.toHaveBeenCalled();
});

test('server equipment broadcasts update the local rod and restore the weapon and its metadata', () => {
    const {game} = setup();
    game.player.setWeaponName = name => {game.player.weaponName = name;};
    const source = fs.readFileSync(require.resolve('./game'), 'utf8');
    // This method uses global Types in the AMD runtime, just like normal gameplay.
    let methods;
    const rodKind = 10, swordKind = 11;
    vm.runInNewContext(source, {define: (_, factory) => factory(), Class: {extend: value => {methods = value;}},
        Types: {isArmor: () => false, isWeapon: kind => kind === swordKind, isFishingRod: kind => kind === rodKind}});
    const metadata = {assetType: 'weapon', tokenHash: 'sword'};
    methods.applyEquipmentAppearance.call(game, game.player, 'rod', rodKind);
    expect(game.player.weaponName).toBe('rod');
    methods.applyEquipmentAppearance.call(game, game.player, 'sword', swordKind, metadata);
    expect(game.player.weaponName).toBe('sword'); expect(game.player.dynamicWeaponNFTData).toBe(metadata);
});

function shoreFixture() {
    const {game, axios} = setup();
    Object.assign(game, {
        started: true, previousClickPosition: {}, pathingGrid: Array.from({length: 6}, () => Array(6).fill(0)),
        getEntityAt: () => null, isZoningTile: () => false, makePlayerGoTo: jest.fn(),
    });
    Object.assign(game.player, {
        gridX: 2, gridY: 2, weaponName: 'sword1', isOnSameAxis: () => true, isNear: () => true,
        getOneStepFurther: () => ({gridX: 2, gridY: 4}),
    });
    game.app.hideChat = jest.fn();
    return {game, axios};
}

test('clicking the same water tile casts, reels a bite once and allows a new cast there', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const {game, axios} = shoreFixture();
    game.map.getLakeName = () => 'burrwoodBrook';
    game.getMouseGridPosition = () => ({x: 2, y: 3});
    axios.get.mockResolvedValue({data: {...catchResponse.data, fish: 'alderdace'}});
    game.click();
    await settle();
    jest.advanceTimersByTime(6000);
    game.fishingData.fishPos = game.fishingData.targetPos + game.fishingData.bullseyeRelPos - 12;
    game.click();
    expect(game.client.sendFishingResult).toHaveBeenCalledWith(true, true);
    jest.advanceTimersByTime(200);
    game.click();
    await settle();
    expect(axios.get).toHaveBeenCalledTimes(2);
    expect(game.player.isFishing).toBe(true);
    expect(game.client.sendFishingResult).toHaveBeenCalledTimes(1);
});

function doorwayFixture() {
    const fixture = shoreFixture();
    jest.spyOn(fixture.game, 'startFishing').mockImplementation(() => {});
    return fixture;
}

test.each([false, true])('a door tagged as fishable still receives movement (keyboard=%s)', keyboard => {
    const {game} = doorwayFixture();
    game.map.isDoor = (x, y) => x === 2 && y === 3;
    game.click({x: 2, y: 3, keyboard});
    expect(game.makePlayerGoTo).toHaveBeenCalledWith(2, 3);
    expect(game.startFishing).not.toHaveBeenCalled();
});

test('keyboard movement through a dry door cannot cast into water beyond it', () => {
    const {game} = doorwayFixture();
    game.map.isDoor = (x, y) => x === 2 && y === 3;
    game.map.getLakeName = (x, y) => y === 4 ? 'pond' : null;
    game.click({x: 2, y: 3, keyboard: true});
    expect(game.makePlayerGoTo).toHaveBeenCalledWith(2, 3);
    expect(game.startFishing).not.toHaveBeenCalled();
});

test('the keyboard fishing probe excludes door tiles beyond the movement target', () => {
    const {game} = doorwayFixture();
    game.map.isDoor = (x, y) => x === 2 && y === 4;
    game.map.getLakeName = (x, y) => y === 4 ? 'pond' : null;
    expect(game.canFish(2, 3, true)).toBe(false);
});

test('leaving a door tile does not start fishing instead of walking', () => {
    const {game} = doorwayFixture();
    game.map.isDoor = (x, y) => x === 2 && y === 2;
    game.click({x: 2, y: 3, keyboard: true});
    expect(game.makePlayerGoTo).toHaveBeenCalledWith(2, 3);
    expect(game.startFishing).not.toHaveBeenCalled();
});

function mapFishingFixture(mapId, gridX = 155, gridY = 415) {
    const fixture = doorwayFixture();
    const {game} = fixture;
    const data = require(`../maps/world_client_${mapId}.json`);
    const blocked = new Set([...data.collisions, ...data.blocking]);
    game.map = {
        mapId,
        isOutOfBounds: (x, y) => x < 0 || y < 0 || x >= data.width || y >= data.height,
        isDoor: (x, y) => data.doors.some(door => door.x === x && door.y === y),
        isColliding: (x, y) => blocked.has(y * data.width + x),
        getLakeName: (x, y) => data.fishingTiles[y * data.width + x],
        getBaseLakeName: (x, y) => data.baseFishingTiles?.[y * data.width + x],
    };
    Object.assign(game.player, {gridX, gridY});
    game.player.isOnSameAxis = (x, y) => x === game.player.gridX || y === game.player.gridY;
    game.player.isNear = pos => Math.abs(pos.gridX - game.player.gridX) + Math.abs(pos.gridY - game.player.gridY) <= 2;
    game.player.getOneStepFurther = (x, y) => ({gridX: x + Math.sign(x - game.player.gridX), gridY: y + Math.sign(y - game.player.gridY)});
    game.pathingGrid = Array.from({length: data.height}, () => Array(data.width).fill(0));
    if (mapId === 'burrwood') {
        const {Field} = require('./watersurfaces');
        game.map.waterSurfaces = new Field(require('../../tools/worlds/burrwood.json').waterSurfaces, data);
        game.forEachEntityAround = jest.fn();
        game.map.findNearestActionTileAround = jest.fn();
    }
    return fixture;
}

test('Main fishing targets match the authoritative map and stay off doors and bridge decks', () => {
    const client = require('../maps/world_client_main.json');
    const server = require('../../server/maps/world_server_main.json');
    expect(client.fishingTiles).toEqual(server.fishingTiles);
    for (const {x, y} of server.doors) expect(server.fishingTiles[y * server.width + x]).toBeUndefined();
    for (const x of [5, 6, 42, 43, 44, 45, 46, 71, 72]) {
        const tile = 192 * server.width + x;
        expect(server.collisions).not.toContain(tile);
        expect(server.fishingTiles[tile]).toBeUndefined();
    }
});

test.each([
    ['potion shop pond', 23, 242, 23, 243, 'mainPonds'],
    ['windmill pond', 60, 243, 60, 244, 'mainPonds'],
    ['forest pond', 17, 150, 17, 149, 'mainPonds'],
    ['river bank', 33, 195, 33, 194, 'mainRiver'],
    ['west bridge', 6, 192, 8, 192, 'mainRiver'],
    ['middle bridge', 46, 192, 48, 192, 'mainRiver'],
    ['east bridge', 71, 192, 69, 192, 'mainRiver'],
    ['Beach', 46, 298, 46, 300, 'mainCoast'],
    ['Party Beach', 46, 466, 46, 468, 'mainCoast']
])('Main %s has a walkable casting position and a selectable catch table', (_, x, y, targetX, targetY, lake) => {
    const {game} = mapFishingFixture('main', x, y);
    const server = require('../../server/maps/world_server_main.json');
    expect(server.collisions).not.toContain(y * server.width + x);
    expect(game.map.isColliding(x, y)).toBe(false);
    expect(game.map.getLakeName(targetX, targetY)).toBe(lake);
    game.click({x: targetX, y: targetY, keyboard: false});
    expect(game.startFishing).toHaveBeenCalledWith(targetX, targetY);
});

test.each([[43, 54, 42, 54], [44, 54, 45, 54], [48, 47, 50, 47], [42, 40, 42, 39]])(
    'the lava prompt at %i,%i selects a nearby marked flow that can also be clicked',
    (x, y, targetX, targetY) => {
        const {game} = mapFishingFixture('main', x, y);
        game.forEachEntityAround = jest.fn();
        game.map.findNearestActionTileAround = jest.fn();
        game.interact();
        expect(game.startFishing).toHaveBeenCalledWith(targetX, targetY);
        game.click({x: targetX, y: targetY});
        expect(game.startFishing).toHaveBeenCalledTimes(2);
        expect(game.startFishing).toHaveBeenLastCalledWith(targetX, targetY);
        expect(game.makePlayerGoTo).not.toHaveBeenCalled();
    });

test('a lava cast can cross the blocked rim without interfering with walking along the bridge', () => {
    const {game} = mapFishingFixture('main', 48, 47);
    expect(game.canFish(49, 47, true)).toEqual({gridX: 50, gridY: 47});
    game.player.gridX = 43;
    game.player.gridY = 54;
    expect(game.canFish(44, 54, true)).toBe(false);
    expect(game.canFish(44, 54, false)).toBe(false);
});

test('a Lavaland bridge offers a lava cast and keeps its deck walkable', () => {
    const {game} = mapFishingFixture('burrwood', 44, 951);
    expect(game.canFish(45, 951, true)).toBe(false);
    expect(game.canFish(45, 951, false)).toBe(false);
    expect(game.fishingInteractionSpot()).toEqual({gridX: 46, gridY: 951, baseLake: 'burrwoodLava'});
    game.getInteractionPrompt = jest.fn(label => label);
    game.createBubble = jest.fn();
    game.assignBubbleTo = jest.fn();
    game.showFishingPrompt();
    expect(game.getInteractionPrompt).toHaveBeenCalledWith('Fish in lava');
    game.interact();
    game.click({x: 42, y: 951});
    expect(game.startFishing.mock.calls).toEqual([[46, 951], [42, 951]]);
    expect(game.makePlayerGoTo).not.toHaveBeenCalled();
});

test.each(['mainLava', 'burrwoodLava'])('%s effects follow the terrain for nearby players even with a custom catch table', lake => {
    const {game, Float} = setup();
    game.map.getLakeName = () => 'custom';
    game.map.getBaseLakeName = () => lake;
    game.getEntityById = () => undefined;
    const remote = new Float(42, 54, 7, 'rod');
    game.castFloat(remote);
    jest.advanceTimersByTime(remote.landAt - remote.castAt);
    expect(remote.isLava).toBe(true);
    expect(game.audioManager.playFishingSound).toHaveBeenCalledWith('sizzle', remote);
});

test.each([[60, 305], [52, 473]])('the end of the dock at %i,%i casts with a click, tap or forward key', (x, y) => {
    for (const keyboard of [true, false]) {
        const {game} = mapFishingFixture('main', x, y);
        game.click({x, y: y + 1, keyboard});
        expect(game.startFishing).toHaveBeenCalledWith(x, y + 1);
        expect(game.makePlayerGoTo).not.toHaveBeenCalled();
    }
    const {game} = mapFishingFixture('main', x, y - 1);
    game.click({x, y, keyboard: true});
    expect(game.makePlayerGoTo).toHaveBeenCalledWith(x, y);
    expect(game.startFishing).not.toHaveBeenCalled();
});

test.each([298, 466])('pointer casts at row %i aim straight ahead from sand or shallows', y => {
    const {game} = mapFishingFixture('main', 46, y);
    for (const x of [45, 46, 47]) {
        expect(game.canFish(x, y + 2, false)).toEqual({gridX: 46, gridY: y + 2});
    }
    expect(game.canFish(48, y + 2, false)).toBe(false);
    game.player.gridY++;
    expect(game.canFish(46, y + 3, false)).toEqual({gridX: 46, gridY: y + 2});
});

test('the casting prompt uses the current coast tile and expires when the player moves or fishes', () => {
    const {game} = mapFishingFixture('main', 46, 298);
    game.createBubble = jest.fn();
    game.assignBubbleTo = jest.fn();
    game.gamepadListener = {isActive: () => false};
    game.forEachEntityAround = jest.fn();
    game.map.findNearestActionTileAround = jest.fn();
    game.showFishingPrompt();
    const [id, label, visible] = game.createBubble.mock.calls[0];
    expect(id).not.toBe(game.player.id);
    expect(game.assignBubbleTo).toHaveBeenCalledWith(game.player, 0, id);
    expect(label).toContain('Fish [E]');
    expect(visible()).toBe(true);
    game.player.gridY++;
    expect(visible()).toBe(false);
    game.renderer.mobile = true;
    game.showFishingPrompt();
    const [nextId, tap, stillHere] = game.createBubble.mock.calls[1];
    expect(nextId).toBe(id);
    expect(stillHere()).toBe(true);
    expect(tap).toContain('Fish [Tap]');
    game.interact();
    expect(game.startFishing).toHaveBeenCalledWith(46, 300);
    game.player.isFishing = true;
    expect(stillHere()).toBe(false);
    game.interact();
    game.finishFishing(true, false, false);
    expect(game.createBubble).toHaveBeenCalledTimes(3);
    game.player.gridY++;
    game.interact();
    expect(game.startFishing).toHaveBeenCalledTimes(1);
});

test('scene redraws restore the fishing prompt on Main and leave it off during map travel', () => {
    const {game} = mapFishingFixture('main', 60, 305);
    game.playerPositionReady = true;
    game.gamepadListener = {isActive: () => false};
    game.createBubble = jest.fn();
    game.assignBubbleTo = jest.fn();
    game.bubbleManager = {clean: jest.fn()};
    game.initAnimatedTiles = jest.fn();
    game.renderer.renderStaticCanvases = jest.fn();
    game.resetZone();
    expect(game.createBubble).toHaveBeenCalledTimes(1);
    game.mapTransition = {active: true};
    game.resetZone();
    expect(game.createBubble).toHaveBeenCalledTimes(1);
});

test('a fresh cast can use the same water tile again after the input throttle', () => {
    const {game} = mapFishingFixture('main', 60, 305);
    game.click({x: 60, y: 306});
    jest.advanceTimersByTime(500);
    game.click({x: 60, y: 306});
    expect(game.startFishing).toHaveBeenCalledTimes(2);
});

test('changing the surf catch table keeps shore casts available until the water is closed', () => {
    const {game} = mapFishingFixture('main', 46, 298);
    game.map.getLakeName = () => 'toolbox-fishing-local';
    expect(game.canFish(46, 300, false)).toEqual({gridX: 46, gridY: 300});
    game.map.getLakeName = () => undefined;
    expect(game.canFish(46, 300, false)).toBe(false);
    expect(game.fishingInteractionSpot()).toBeUndefined();
});

test.each([[15, 119, 15, 120], [15, 119, 15, 121], [11, 115, 11, 113], [10, 117, 8, 117], [18, 118, 20, 118]])(
    'Pike’s dock at %i,%i can cast to %i,%i',
    (x, y, targetX, targetY) => {
        const {game} = mapFishingFixture('burrwood', x, y);
        expect(game.map.isColliding(x, y)).toBe(false);
        expect(game.map.getLakeName(targetX, targetY)).toBe('burrwoodMillpool');
        game.click({x: targetX, y: targetY, keyboard: false});
        expect(game.startFishing).toHaveBeenCalledWith(targetX, targetY);
    });

test.each([[49, 132], [122, 136], [124, 136], [100, 85], [29, 508]])('Burrwood bank %i,%i separates swimming and fishing', (x, y) => {
    const {game} = mapFishingFixture('burrwood', x, y);
    for (const keyboard of [false, true]) expect(game.canFish(x, y + 1, keyboard)).toBe(false);
    game.interact();
    expect(game.startFishing).toHaveBeenCalledWith(x, y + 1);
    game.player.weaponName = 'burrwood_willowrod';
    expect(game.canFish(x, y + 1, true)).toBe(false);
    game.click({x, y: y + 1});
    expect(game.startFishing).toHaveBeenCalledTimes(2);
    expect(game.makePlayerGoTo).not.toHaveBeenCalled();
    game.player.gridY++;
    expect(game.fishingInteractionSpot()).toBeUndefined();
    expect(game.canFish(x, y + 2, false)).toBe(false);
});

test.each([
    ['Kingfisher pond', 124, 136, 137, 'tap'],
    ['Kingfisher pond', 124, 136, 137, 'E'],
    ['Stump Square bank', 77, 121, 122, 'E'],
    ['Post bridge pier', 81, 121, 123, 'E'],
    ['Plum Forest pond', 132, 944, 943, 'E', 'petalfin']
])('%s at %i,%i casts with E and reels at row %i with %s without moving', async (_, x, y, targetY, input, fish = 'alderdace') => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    const {game, axios} = mapFishingFixture('burrwood', x, y);
    game.startFishing.mockRestore();
    game.showFishingPrompt = jest.fn();
    game.getMouseGridPosition = () => ({x, y: targetY});
    axios.get.mockResolvedValue({data: {...catchResponse.data, fish}});
    game.interact();
    expect(axios.get).toHaveBeenCalledWith('/session/session/requestFish/' + game.map.getLakeName(x, targetY) + '/' + x + '/' + targetY);
    const reel = () => input === 'tap' ? game.click() : game.interact();
    reel();
    await settle();
    expect(game.client.sendFishingResult).not.toHaveBeenCalled();
    jest.advanceTimersByTime(6000);
    game.fishingData.fishPos = game.fishingData.targetPos + game.fishingData.bullseyeRelPos - 12;
    reel();
    expect(game.client.sendFishingResult).toHaveBeenCalledTimes(1);
    expect(game.client.sendFishingResult).toHaveBeenCalledWith(true, true);
    expect(game.makePlayerGoTo).not.toHaveBeenCalled();
});

test.each([
    ['main', 46, 298, 'ArrowDown', 0, 1],
    ['main', 46, 467, 's', 0, 1],
    ['burrwood', 124, 136, 's', 0, 1],
    ['burrwood', 124, 136, 'ArrowRight', 1, 0]
])('%s at %i,%i reels with %s and swims only on a fresh press', (map, x, y, key, dx, dy) => {
    const {game} = mapFishingFixture(map, x, y);
    const source = fs.readFileSync(require.resolve('./keyboardhandler'), 'utf8');
    const Keyboard = vm.runInNewContext(`${source}\nKeyBoardHandler;`, {
        document: {addEventListener: jest.fn()}, window: {addEventListener: jest.fn()}, setInterval, clearInterval,
    });
    game.player.onPathContinuation = jest.fn();
    const handler = new Keyboard(game, {settings: {getRenderText: () => true}});
    handler.inputHasFocus = handler.movementIsBlocked = () => false;
    game.showFishingPrompt = jest.fn();
    game.player.isFishing = true;
    game.floats[1] = map === 'main' ? game.fishingInteractionSpot() : {gridX: x + dx, gridY: y + dy};
    handler.handleKeyDown({key});
    handler.handleKeyUp({key});
    expect(game.client.sendFishingResult).not.toHaveBeenCalled();
    Object.assign(game.fishingData, {fishName: 'fish', targetPos: 10, targetHeight: 5});
    handler.handleKeyDown({key});
    handler.handleKeyDown({key, repeat: true});
    jest.advanceTimersByTime(250);
    expect(game.client.sendFishingResult).toHaveBeenCalledWith(true, false);
    expect(game.makePlayerGoTo).not.toHaveBeenCalled();
    handler.handleKeyUp({key});
    handler.handleKeyDown({key});
    expect(game.makePlayerGoTo).toHaveBeenCalledWith(x + dx, y + dy);
});

test.each([298, 466])('the Main beach at row %i still allows swimming through the surf', y => {
    const {game} = mapFishingFixture('main', 46, y);
    for (const keyboard of [false, true]) {
        game.player.gridY = y;
        expect(game.canFish(46, y + 1, keyboard)).toBe(false);
        game.player.gridY = y + 1;
        expect(game.canFish(46, y + 2, keyboard)).toBe(false);
    }
    game.player.gridY = y + 12;
    expect(game.canFish(46, y + 13, true)).toEqual({gridX: 46, gridY: y + 13});
});

for (const mapId of ['m88n', 'm88n2']) {
    test.each([false, true])(`${mapId} dock movement does not fish past the next walkable tile (keyboard=%s)`, keyboard => {
        const {game} = mapFishingFixture(mapId);
        expect(game.map.isColliding(155, 416)).toBe(false);
        expect(game.map.getLakeName(155, 416)).toBeUndefined();
        expect(game.map.getLakeName(155, 417)).toBe('m88ndarkpool');
        game.click({x: 155, y: 416, keyboard});
        expect(game.makePlayerGoTo).toHaveBeenCalledWith(155, 416);
        expect(game.startFishing).not.toHaveBeenCalled();
    });

    test.each([false, true])(`${mapId} walkable tiles overlapping water still receive movement (keyboard=%s)`, keyboard => {
        const {game} = mapFishingFixture(mapId);
        game.player.gridX = 154; game.player.gridY = 417;
        expect(game.map.isColliding(155, 417)).toBe(false);
        expect(game.map.getLakeName(155, 417)).toBe('m88ndarkpool');
        game.click({x: 155, y: 417, keyboard});
        expect(game.makePlayerGoTo).toHaveBeenCalledWith(155, 417);
        expect(game.startFishing).not.toHaveBeenCalled();
    });

    test.each([false, true])(`${mapId} blocked water beside the dock remains fishable (keyboard=%s)`, keyboard => {
        const {game} = mapFishingFixture(mapId);
        game.player.gridX = 155; game.player.gridY = 417;
        expect(game.map.isColliding(156, 417)).toBe(true);
        expect(game.map.getLakeName(156, 417)).toBe('m88ndarkpool');
        game.click({x: 156, y: 417, keyboard});
        expect(game.startFishing).toHaveBeenCalledWith(156, 417);
        expect(game.makePlayerGoTo).not.toHaveBeenCalled();
    });
}

test.each([false, true])('water beyond a blocked bank remains selectable within the two-tile cast range (keyboard=%s)', keyboard => {
    const {game} = doorwayFixture();
    game.map.isColliding = (x, y) => y === 3;
    game.map.getLakeName = (x, y) => y === 4 ? 'pond' : null;
    expect(game.canFish(2, 4, keyboard)).toEqual({gridX: 2, gridY: 4});
});

const vendingMachines = [
    ['m88n', 158, 63, 64, 'm88nDreamPond3'],
    ['m88n', 158, 88, 89, 'm88nDreamPond3'],
    ['m88n', 158, 116, 117, 'm88nDreamPond3'],
    ['m88n', 154, 130, 131, 'm88nDreamPond3'],
    ['m88n2', 158, 63, 64, 'm88nDreamPond3'],
    ['m88n2', 158, 116, 117, 'm88nDreamPond3'],
    ['duckville', 10, 494, 493, 'm88nDreamPond3'],
    ['MRMlabs', 62, 488, 489, 'mrmchipmachine'],
    ['MRMlabs', 129, 488, 489, 'mrmsodamachine'],
];

for (const [mapId, x, machineY, playerY, lake] of vendingMachines) {
    test.each([false, true])(`${mapId} ${lake} at (${x}, ${machineY}) casts from an adjacent tile (keyboard=%s)`, keyboard => {
        const {game} = mapFishingFixture(mapId, x, playerY);
        expect(game.map.isColliding(x, playerY)).toBe(false);
        expect(game.map.isColliding(x, machineY)).toBe(false);
        expect(game.map.getLakeName(x, machineY)).toBe(lake);
        game.click({x, y: machineY, keyboard});
        expect(game.startFishing).toHaveBeenCalledWith(x, machineY);
        expect(game.makePlayerGoTo).not.toHaveBeenCalled();
    });
}

test('a mouse cast can reach a vending machine two tiles away while keyboard input walks up to it first', () => {
    const {game} = mapFishingFixture('MRMlabs', 62, 490);
    expect(game.canFish(62, 488, false)).toEqual({gridX: 62, gridY: 488});
    game.click({x: 62, y: 489, keyboard: true});
    expect(game.makePlayerGoTo).toHaveBeenCalledWith(62, 489);
    expect(game.startFishing).not.toHaveBeenCalled();
});

test('a vending machine cast still needs an aligned target one or two tiles away', () => {
    const {game} = mapFishingFixture('MRMlabs', 62, 488);
    expect(game.canFish(62, 488, false)).toBe(false);
    game.player.gridY = 489;
    expect(game.canFish(63, 488, false)).toBe(false);
    game.player.gridY = 491;
    expect(game.canFish(62, 488, false)).toBe(false);
});

test('Burrwood catches resolve to a sprite at every client scale', () => {
    const {game} = setup();
    const {baseFishingTiles, fishingAreas} = require('../maps/world_client_burrwood.json');
    const lakes = require('../../server/js/lakes');
    const regions = [...new Set(Object.values(baseFishingTiles))];
    const species = new Set(regions.flatMap(id => Object.keys(lakes[id].fish)));
    for (const area of fishingAreas) for (const {item} of area.fish) species.add(item);
    game.sprites = {};
    for (const id of species) game.sprites[id] = require('../sprites/' + id + '.json');
    game.initFish();
    for (const id of species) {
        expect(game.fish[id]).toMatchObject({id, width: 16, height: 16});
        for (const scale of [1, 2, 3]) {
            const png = fs.readFileSync(require.resolve('../img/' + scale + '/' + id + '.png'));
            expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([16 * scale, 16 * scale]);
        }
    }
});
