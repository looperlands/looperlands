const fs = require('fs'), vm = require('vm'), _ = require('underscore');
global.Types = {};
jest.mock('node-cron', () => ({schedule: jest.fn()}));
jest.mock('./discord', () => ({}));
jest.mock('./lib/class', () => {
    const exports = {};
    require('vm').runInNewContext(require('fs').readFileSync(require.resolve('./lib/class'), 'utf8'), {exports});
    return exports;
});
const GameTypes = require('../../shared/js/gametypes');
require('./entity');require('./character');require('./item');
const ChestEntity = require('./chest'), RewardArea = require('./chestarea'), RoamingArea = require('./mobarea'), MobEntity = require('./mob');
const Utils = require('./utils');
const moduleStub = {exports:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('./worldserver'),'utf8'),{module:moduleStub,require:name=>name==='./lib/class'?{Class:{extend:methods=>methods}}:name==='underscore'?_: {}});
beforeEach(()=>jest.useFakeTimers());
afterEach(()=>{jest.restoreAllMocks();jest.clearAllTimers();jest.useRealTimers();});
test('weighted chest draws support fractional weights and exact range boundaries',()=>{
    const chest=new ChestEntity(1,2,3), gold=GameTypes.Entities.GOLD, flask=GameTypes.Entities.FLASK;
    chest.setChances({[gold]:.25,[flask]:.75});
    const random=jest.spyOn(Math,'random');random.mockReturnValue(0);expect(chest.getRandomItem()).toBe(flask);
    random.mockReturnValue(.74999);expect(chest.getRandomItem()).toBe(flask);
    random.mockReturnValue(.75);expect(chest.getRandomItem()).toBe(gold);
    random.mockReturnValue(.9999);expect(chest.getRandomItem()).toBe(gold);
});
test('configured placed-chest respawn delay is respected',()=>{
    const chest=new ChestEntity(1,2,3), respawn=jest.fn();chest.isStatic=true;chest.setDelay(75000);chest.onRespawn(respawn);chest.destroy();
    jest.advanceTimersByTime(74999);expect(respawn).not.toHaveBeenCalled();jest.advanceTimersByTime(1);expect(respawn).toHaveBeenCalledTimes(1);
});
test('roaming mobs keep their owner and reward membership across consecutive clear cycles',()=>{
    const world={isValidPosition:()=>true,onMobMoveCallback(){},onMobExitCombatCallback(){},getPlayerCount:()=>0,addMob(mob){moduleStub.exports.tryAddingMobToChestArea.call(this,mob);}};
    const area=new RewardArea(1,2,2,4,3,8,8,[GameTypes.Entities.GOLD],world), reward=jest.fn();area.onEmpty(reward);world.chestAreas=[area];
    const roaming=new RoamingArea(1,2,'rat',2,2,4,3,world);roaming.spawnMobs();area.setNumberOfEntities(2);
    const [one,two]=roaming.entities.slice();expect(one.area).toBe(roaming);expect(area.entities).toHaveLength(2);
    for(let cycle=1;cycle<=2;cycle++) {
        one.x=20;one.y=20;one.isDead=true;one.handleRespawn();expect(reward).toHaveBeenCalledTimes(cycle-1);
        two.isDead=true;two.handleRespawn();expect(reward).toHaveBeenCalledTimes(cycle);
        expect(area.entities).toHaveLength(0);expect(roaming.entities).toHaveLength(0);
        jest.advanceTimersByTime(40001);expect(area.entities).toHaveLength(2);expect(new Set(area.entities).size).toBe(2);
        expect(one.area).toBe(roaming);expect(one.chestAreas.has(area)).toBe(true);
    }
});
test('fixed levels scale the same species per area, including after respawn', () => {
    const world = {isValidPosition: () => true, onMobMoveCallback() {}, onMobExitCombatCallback() {},
        getPlayerCount: () => 0, addMob() {}};
    const spawn = level => {
        const area = new RoamingArea(1, 1, 'burrwood_fiddlefrond', 3, 5, 6, 6, world, level);
        area.spawnMobs();
        return area.entities[0];
    };
    const properties = require('./properties');
    const weak = spawn(5);
    const strong = spawn(46);
    expect(weak.level).toBe(5);
    expect(strong.maxHitPoints).toBeGreaterThan(weak.maxHitPoints);
    expect(strong.weaponLevel).toBeGreaterThan(weak.weaponLevel);
    expect(strong.armorLevel).toBeGreaterThan(weak.armorLevel);
    strong.destroy();
    jest.advanceTimersByTime(60000);
    expect(strong.isDead).toBe(false);
    expect(strong.level).toBe(46);
    expect(strong.hitPoints).toBe(properties.getHitPoints(strong.kind, 46 - properties.getLevel(strong.kind)));
    const roll = jest.spyOn(require('./formulas'), 'gaussianRangeRandom').mockReturnValue(1);
    expect(spawn().level).toBe(properties.getLevel(strong.kind) + 1);
    expect(roll).toHaveBeenCalledTimes(1);
});

test('Lavaland patrols scale with level, keep distinct combat roles and drop usable loot', () => {
    const {xp} = require('./formulas');
    const properties = require('./properties');
    const spawn = (species, level) => new MobEntity(1, GameTypes.getKindFromString(species), 3, 5, level);
    const digger = spawn('burrwood_amberburrow', 46);
    const cat = spawn('burrwood_flarecoat', 46);
    const rhino = spawn('burrwood_rifthorn', 46);
    const king = spawn('burrwood_kilnking', 50);
    expect(cat.weaponLevel).toBeGreaterThan(digger.weaponLevel);
    expect(cat.armorLevel).toBeLessThan(digger.armorLevel);
    expect(rhino.maxHitPoints).toBeGreaterThan(digger.maxHitPoints);
    for (const mob of [digger, cat, rhino]) {
        const species = GameTypes.getKindAsString(mob.kind);
        const stronger = spawn(species, 50);
        expect(xp(mob)).toBeGreaterThan(0);
        expect(xp(stronger)).toBeGreaterThan(xp(mob));
        expect(xp(stronger)).toBeLessThan(xp(king));
        const drops = Object.entries(properties[species].drops);
        expect(drops.length).toBeGreaterThan(0);
        for (const [item, chance] of drops) {
            expect(GameTypes.isItem(GameTypes.getKindFromString(item))).toBe(true);
            expect(chance).toBeGreaterThan(0);
        }
        expect(drops.reduce((sum, [, chance]) => sum + chance, 0)).toBeLessThan(100);
    }
});

test('Burrwood rewards require every pack and rearm after a full respawn', () => {
    const map = require('../maps/world_server_burrwood.json');
    const world = {
        isValidPosition: () => true, onMobMoveCallback() {}, onMobExitCombatCallback() {}, getPlayerCount: () => 0,
        addMob(mob) {moduleStub.exports.tryAddingMobToChestArea.call(this, mob);}
    };
    const draws = [];
    const honey = GameTypes.getKindFromString('burrwood_honey');
    const fern = GameTypes.getKindFromString('burrwood_fiddlefrond');
    const clearings = [];
    world.chestAreas = map.chestAreas.map(({id, x, y, w, h, tx, ty, i}) => {
        const area = new RewardArea(id, x, y, w, h, tx, ty, i, world);
        area.onEmpty(() => {
            const chest = new ChestEntity(area.id, area.chestX, area.chestY);
            chest.setItems(area.items);
            draws.push([area.id, chest.getRandomItem()]);
        });
        return area;
    });
    for (const {id, nb, type, x, y, width, height, fixedLevel} of map.roamingAreas) {
        new RoamingArea(id, nb, type, x, y, width, height, world, fixedLevel).spawnMobs();
    }
    for (const area of world.chestAreas) {
        const size = area.entities.length;
        expect(size).toBeGreaterThanOrEqual(4);
        const fronds = area.entities.filter(mob => mob.kind === fern);
        if (fronds.length) {
            expect(area.items).toEqual([honey]);
            clearings.push([area.chestX, area.chestY, size, fronds.length]);
        }
        area.setNumberOfEntities(size);
        for (let cycle = 0; cycle < 2; cycle++) {
            // Save the new species for last to catch early chest unlocks.
            const mobs = [...area.entities.filter(mob => mob.kind !== fern), ...fronds];
            for (const mob of mobs) {
                expect(draws).toEqual([]);
                mob.isDead = true;
                mob.handleRespawn();
            }
            expect(draws.splice(0)).toEqual([[area.id, fronds.length ? honey : expect.any(Number)]]);
            jest.advanceTimersByTime(60000);
            expect(new Set(area.entities)).toEqual(new Set(mobs));
        }
    }
    expect(clearings).toEqual(expect.arrayContaining([[156, 107, 6, 2], [163, 295, 6, 2], [61, 664, 5, 2]]));
    expect(clearings).toHaveLength(3);
});

test('static mobs can belong to overlapping rewards without stealing respawn ownership',()=>{
    const world={chestAreas:[]}, a=new RewardArea(1,1,1,5,5,8,8,[],world), b=new RewardArea(2,1,1,5,5,9,9,[],world), mob=new MobEntity(1,GameTypes.Entities.RAT,3,3);
    world.chestAreas=[a,b];const callbacks=[jest.fn(),jest.fn()];a.onEmpty(callbacks[0]);b.onEmpty(callbacks[1]);
    moduleStub.exports.tryAddingMobToChestArea.call(world,mob);a.setNumberOfEntities(1);b.setNumberOfEntities(1);
    expect(mob.area).toBeUndefined();mob.isDead=true;mob.handleRespawn();callbacks.forEach(callback=>expect(callback).toHaveBeenCalledTimes(1));
    mob.isDead=false;moduleStub.exports.tryAddingMobToChestArea.call(world,mob);expect(a.entities).toHaveLength(1);expect(b.entities).toHaveLength(1);
});
test('roaming positions never extend beyond the Tiled rectangle',()=>{
    jest.spyOn(Utils,'random').mockImplementation(max=>max-1);
    const area=new RoamingArea(1,1,'rat',2,3,1,1,{isValidPosition:(x,y)=>x===2&&y===3,getPlayerCount:()=>0});
    expect(area._getRandomPositionInsideArea()).toEqual({x:2,y:3});
});
test('a cleared area creates a temporary chest at the configured destination with its loot weights',()=>{
    const chest={}, world={createChest:jest.fn(()=>chest),addItem:jest.fn(value=>value),handleItemDespawn:jest.fn()}, area={chestX:9,chestY:10,items:[1],chances:{1:.5}};
    moduleStub.exports.handleEmptyChestArea.call(world,area);
    expect(world.createChest).toHaveBeenCalledWith(9,10,[1],{1:.5});expect(world.handleItemDespawn).toHaveBeenCalledWith(chest);
});
