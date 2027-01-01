const vm = require('node:vm');
const fs = require('node:fs');

function setup() {
    const effect = function () {this.destroy=jest.fn(); this.draw=jest.fn(()=>true); this.update=jest.fn(()=>'field');};
    const self = {BurrwoodWindowLight:effect, BurrwoodFlock:effect, BurrwoodWaves:effect, BurrwoodWeather:effect,
        BurrwoodShrubs:class {update(view,tiles) {return tiles;}},
        BurrwoodWoodland:effect, BurrwoodEncounters:effect, BurrwoodWaterside:effect, BurrwoodFlight:effect,
        BurrwoodWind:class {}, BurrwoodFauna:effect, BurrwoodCanopy:effect};
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-wildlife-worker'),'utf8'),{self});
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-simulation-worker'),'utf8'),{self,importScripts(){}});
    const gpu = {texture:name=>name,swapTargets:jest.fn(),releaseLayer:jest.fn()};
    const simulation = new self.BurrwoodSimulation(gpu);
    function draw(focus,id=4) {
        const frame = {scene:{id,weatherExposure:id===4?'outdoor':'indoor'}};
        const packet = {simulation:{focus}};
        simulation.prepare(frame,packet);
        simulation.composite(frame,packet,{});
        return frame;
    }
    return {gpu,simulation,draw};
}

test('only the outdoor foliage and combined comparisons replace the original shrub stamps', () => {
    const {simulation} = setup();
    const tiles = [{cellid:11,tileid:1490}];
    const terrain = (focus,weatherExposure='outdoor') => simulation.terrain(
        {view:{parallaxTime:0},scene:{weatherExposure}},{simulation:{focus}},new Map([['background',{tiles}]]));
    expect(terrain('all','indoor')).toBeUndefined();
    expect(terrain('birds')).toBeUndefined();
    expect(terrain('foliage').stamps).toBe(tiles);
    const all = terrain('all');
    expect(all.stamps).toBe(tiles);
    expect(all.profiles.get(9343)).toEqual({thin:true}); // lamp shaft
    expect(all.profiles.get(9344)).toEqual({thin:true}); // hanging glass
    expect(all.profiles.get(1985)).toEqual({width:64,offset:0});
    expect(all.profiles.get(1988)).toEqual({width:64,offset:48});
    expect(all.profiles.get(121)).toEqual({crown:true});
    expect(terrain('light').profiles.get(449)).toEqual({crown:true});
    expect(terrain('light').stamps).toBeUndefined();
    expect(terrain('weather')).toBeUndefined();
});

test('only Stump Square with waterside effects projects trees before the terrain pass', () => {
    const {simulation} = setup();
    const landscape = {};
    function mirror(focus, id=4, ambience=true) {
        const frame = {view:{parallaxTime:0},scene:{id,weatherExposure:'outdoor'},lightOptions:{ambience}};
        simulation.terrain(frame,{simulation:{focus}},new Map(),{landscape});
        return frame.surfaceMirror;
    }
    expect(mirror('all')).toBe('surfaceMirror');
    expect(mirror('waves')).toBe('surfaceMirror');
    expect(mirror('waves',4,false)).toBeUndefined();
    expect(mirror('weather')).toBeUndefined();
    expect(mirror('all',3)).toBeUndefined();
});

test('only active outdoor walks simulate wildlife and a map change releases the shared instance', () => {
    const {simulation,draw} = setup();
    draw('fauna');
    const fauna = simulation.fauna;
    expect(fauna).toBeDefined();
    draw('birds');
    expect(simulation.fauna).toBeUndefined();
    draw('all');
    expect(simulation.fauna).toBe(fauna);
    draw('all',599);
    expect(simulation.fauna).toBeUndefined();
    simulation.destroy();
    expect(fauna.destroy).toHaveBeenCalledTimes(1);
});

test('isolation keeps the wetness field and birds independent of the full-screen effects', () => {
    const {gpu,simulation,draw} = setup();
    expect(draw('weather').localWeather).toBe('field');
    expect(simulation.flocking).toBe(false);
    expect(draw('birds').localWeather).toBeUndefined();
    expect(simulation.flocking).toBe(true);
    draw('light');
    expect(gpu.swapTargets).not.toHaveBeenCalled();
    draw('waves');
    expect(gpu.swapTargets).toHaveBeenLastCalledWith('lit','simulation');
    simulation.waves.draw.mockReturnValue(false);
    draw('all');
    expect(gpu.swapTargets).toHaveBeenCalledTimes(1);
});

test('the Long Table gets the window projection, never outdoor simulations, and map changes free all targets', () => {
    const {gpu,simulation,draw} = setup();
    expect(draw('all').localWeather).toBe('field');
    expect(simulation.flocking).toBe(true);
    expect(draw('all',599).localWeather).toBeUndefined();
    expect(simulation.flocking).toBe(false);
    expect(simulation.windows.draw).toHaveBeenCalledTimes(1);
    expect(simulation.waves.draw).toHaveBeenCalledTimes(1);
    draw('all',16);
    expect(gpu.swapTargets).toHaveBeenCalledTimes(2);
    simulation.destroy();
    for (const effect of [simulation.weather,simulation.flock,simulation.windows,simulation.waves]) {
        expect(effect.destroy).toHaveBeenCalledTimes(1);
    }
    expect(gpu.releaseLayer).toHaveBeenCalledWith('simulation');
});

test('wildlife takes shelter in a storm and returns gradually when the rain clears', () => {
    const {simulation} = setup();
    const activity = (parallaxTime, storm=0) => simulation.activity({view:{parallaxTime,storm}});
    expect(activity(0)).toBe(1);
    expect(activity(1000,1)).toBeLessThan(.5);
    expect(activity(2000,1)).toBe(0);
    for (let i=3;i<=7;i++) activity(i*1000);
    expect(activity(7500)).toBeCloseTo(.55);
    expect(activity(60000)).toBe(1);
    expect(simulation.activity({view:{parallaxTime:60100,reducedMotion:true,snowfall:.6}})).toBe(0);
});

test('a scene change frees the outdoor wildlife, riverside and woodland sheets', () => {
    const {simulation,draw} = setup();
    simulation.terrain({view:{parallaxTime:0},scene:{id:4,weatherExposure:'outdoor'}}, {simulation:{focus:'birds'}});
    draw('all');
    simulation.destroy();
    for (const effect of [simulation.flight,simulation.encounters,simulation.woodland,simulation.waterside]) {
        expect(effect.destroy).toHaveBeenCalledTimes(1);
    }
});

test('Burrwood applies per-effect opt-outs while retaining scenery and unrelated simulations', () => {
    const {simulation} = setup();
    const effects = {waves:false, light:false, weather:false, leaves:false, flock:false, wind:false};
    const packet = {simulation:{focus:'all', effects}};
    const frame = {view:{parallaxTime:0},scene:{id:4, weatherExposure:'outdoor'}};
    const inputs = {landscape:{}};
    expect(simulation.terrain(frame, packet, new Map(), inputs).profiles).toBeDefined();
    simulation.prepare(frame, packet, inputs);
    expect(frame.surfaceMirror).toBeUndefined();
    expect(frame.sunlit).toBe(false);
    expect(frame.wind).toBeUndefined();
    expect(simulation.flocking).toBe(false);
    expect(simulation.flight).toBeUndefined();
    expect(simulation.leaves).toBeUndefined();
    expect(simulation.waves).toBeUndefined();
    expect(simulation.weather).toBeUndefined();
    expect(simulation.woodland.draw).toHaveBeenCalled();
    expect(simulation.fauna.draw).toHaveBeenCalled();
});
