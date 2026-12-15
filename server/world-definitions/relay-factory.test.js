const {createScene} = require('./relay-factory');

function factory() {
    const a = {id: 1, x: 52, y: 83, hasEnteredGame: true, isBot: () => false};
    const b = {...a, id: 2, x: 36, y: 29};
    const world = {players: {a, b}, sendNotifications: jest.fn(), showLayer: jest.fn(), hideLayer: jest.fn()};
    const scene = createScene(world);
    const data = player => scene.packet(player).rendererExtensions.map(extension => extension.data);
    scene.tick();
    return {scene, world, data, a, b};
}

test('the bridge opens once for the map, while each player discovers their own tapes', () => {
    const {world, a, b} = factory();
    const {WorldDefinitions} = require('../js/worlddefinitions');
    const registry = new WorldDefinitions();
    require('./relay-factory').register(registry);
    require('../js/mechanisms').register(require('path').resolve(__dirname, '../..'), registry);
    world.id = 'world_relayfactory';
    world.map = require('../maps/world_server_relayfactory.json');
    world.checkTriggerActive = () => false;
    const scene = world.scenes = registry.create(world);
    const data = player => scene.packet(player).rendererExtensions.map(extension => extension.data);
    scene.tick();
    for (a.x = 53; a.x <= 59; a.x++) scene.tick();
    scene.tick();
    expect(world.showLayer).toHaveBeenCalledTimes(1);
    expect(world.showLayer).toHaveBeenCalledWith(null, 'Transfer span');
    expect(scene.packet(a).reportTileSteps).toBe(true);
    expect(data(b)[0].bridge).toBe(true);
    expect(data(a)[1].found).toEqual([]);
    expect(data(b)[1].found).toEqual([0]);
    scene.forget(b);
    expect(data({id: b.id})[1].found).toEqual([]);
});

test('the factory reads the returning player’s tapes and keeps each discovery once', () => {
    const {scene, data, b} = factory();
    const first = data(b)[1];
    for (const [x, y] of first.archives) {
        Object.assign(b, {x, y});
        scene.tick();
    }
    const returning = {id: 3, sceneProgress: structuredClone(b.sceneProgress)};
    scene.forget(b);
    expect(data(returning)[1].found).toEqual([0, 1, 2, 3, 4]);
    expect(first.found).toEqual([0]);
});

test('spawn, standing still and respawning on a control do not repeatedly fire it', () => {
    const {scene, world, a} = factory();
    Object.assign(a, {x: 48, y: 86});
    scene.tick();
    scene.tick();
    a.isDead = true;
    scene.tick();
    a.isDead = false;
    scene.tick();
    expect(world.sendNotifications).toHaveBeenCalledTimes(1);
});

test('Echo contacts include live players even while offline, and release with the last player', () => {
    const {scene, data, a, b} = factory();
    Object.assign(a,{x:20,y:82});
    Object.assign(b,{x:20,y:82});
    scene.tick();
    expect(data(a)[0]).toMatchObject({contacts:[[20,82]], awake:false});
    a.x++;
    scene.tick();
    expect(data(a)[0].contacts).toEqual([[20,82]]);
    b.isDead = true;
    scene.tick();
    expect(data(a)[0].contacts).toEqual([]);
});

test('the freight light follows the trigger independently of a foot leaving its plate', () => {
    const p = {id:1,x:98,y:32,hasEnteredGame:true,isBot:()=>false};
    const world = {players:[p], map:{triggers:{31:{x:98,y:32,trigger:'freightDown'}}},checkTriggerActive:jest.fn(()=>true)};
    const scene = createScene(world);
    const data = () => scene.packet(p).rendererExtensions[0].data;
    scene.tick();
    expect(data()).toMatchObject({contacts:[[98,32]],lifts:[[98,32,true]]});
    p.x--;
    scene.tick();
    expect(data()).toMatchObject({contacts:[],lifts:[[98,32,true]]});
    world.checkTriggerActive.mockReturnValue(false);
    expect(data().lifts).toEqual([[98,32,false]]);
});

test('the Works guide reflects the shared archive when the team returns or reopens the lab cycle', () => {
    const {WorldScenes}=require('../js/worlddefinitions');
    const {world,data,a,b}=factory();
    const labs={archiveRead:false};
    world.server={worldsMap:{relaylabs:{scenes:new WorldScenes([{id:'relay-labs',scene:labs}])}}};
    expect(data(a)[0].archiveRead).toBe(false);
    labs.archiveRead=true;
    expect(data(a)[0].archiveRead).toBe(true);
    expect(data(b)[0].archiveRead).toBe(true);
    labs.archiveRead=false;
    expect(data(b)[0].archiveRead).toBe(false);
});
