const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
global.Types = {};
const Content = require('./mapmakercontent');
let root;
const write = (file, value) => {const target = path.join(root, file); fs.mkdirSync(path.dirname(target), {recursive: true}); fs.writeFileSync(target, JSON.stringify(value));};
const rule = {id: 'arrival', name: 'Arrival', enabled: true, when: {type: 'player.spawned', options: {}}, conditions: [], actions: [{type: 'send_notification', options: {message: 'Welcome'}}]};
beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'production-content-'));
    write('server/config.json', {maps: ['one']});
    const map = {width: 10, height: 10, tilesize: 16, data: Array(100).fill(1), collisions: [], staticEntities: {}, scenes: [{id: 1, name: 'Old scene', x: 0, y: 0, w: 10, h: 10}]};
    write('client/maps/world_client_one.json', map); write('server/maps/world_server_one.json', map);
});
afterEach(() => fs.rmSync(root, {recursive: true, force: true}));

test('invalid temporary content fails the production build before writing map artifacts', () => {
    const file = path.join(root, 'client/maps/world_client_one.json');
    const before = fs.readFileSync(file);
    write('tools/seasons/one.json', {version: 1, events: [{id: 'unknown', enabled: true}]});
    expect(() => Content.build(root)).toThrow();
    expect(fs.readFileSync(file)).toEqual(before);
    expect(fs.existsSync(file.replace(/\.json$/, '.js'))).toBe(false);
});

test('production artifacts include the same scenes, atmosphere and action placements as local transport', () => {
    fs.mkdirSync(path.join(root,'client/img/parallax'),{recursive:true});
    fs.copyFileSync(path.join(__dirname,'../../client/img/parallax/clouds.png'),path.join(root,'client/img/parallax/clouds.png'));
    const doc = {version: 1, rules: [rule], dialogues: [], scenes: [{id: 'clearing', name: 'Clearing', x: 1, y: 1, w: 4, h: 4}], atmosphere: [{sceneId: 'clearing', cycle: true, dayDarkness: 0, nightDarkness: .8, color: '#123456', music: '', particles: []}]};
    doc.weather = require('../../client/js/sceneenvironment').defaults.weather;
    doc.scenes[0].weatherExposure='outdoor';
    doc.atmosphere[0].dayNight = require('../../client/js/sceneenvironment').defaults.dayNight;
    doc.atmosphere[0].parallax = {layers: [{image: '/img/parallax/clouds.png', plane: 'background', width: 384, height: 320, factorX: .6, factorY: .6}], cutoutColors: [[72, 196, 248]]};
    write('tools/worlds/one.json', doc);
    const stage = {id: 'work', name: 'Work', duration: 0, waitSeconds: 0, level: 1, costs: [], rewards: [], xp: 0, tile: 0, successChance: 1};
    write('tools/tiles/one.json', {version: 1, actions: {repair: {type: 'sequence', name: 'Repair', start: 'work', stages: [stage]}}, placements: [{action: 'repair', x: 2, y: 3, width: 1, height: 1}]});
    const local = Content.applyMap(root, 'one', JSON.parse(fs.readFileSync(path.join(root, 'client/maps/world_client_one.json'))));
    expect(Content.build(root)).toBe(3);
    const deployed = JSON.parse(fs.readFileSync(path.join(root, 'client/maps/world_client_one.json')));
    const server = JSON.parse(fs.readFileSync(path.join(root, 'server/maps/world_server_one.json')));
    const context = {}; vm.runInNewContext(fs.readFileSync(path.join(root, 'client/maps/world_client_one.js'), 'utf8'), context);
    expect(deployed.scenes[0].weather).toEqual(doc.weather);
    expect(deployed).toEqual(local); expect(JSON.parse(JSON.stringify(context.mapData))).toEqual(local);
    expect(server.scenes).toEqual(deployed.scenes); expect(deployed.authoringActions['2.3']).toEqual({action: 'repair'});
    expect(JSON.parse(fs.readFileSync(path.join(root, 'tools/worlds/one.json')))).toEqual(doc);
});

test('invalid saved content fails the production build before any map artifacts change', () => {
    const file = path.join(root, 'client/maps/world_client_one.json'), before = fs.readFileSync(file);
    write('tools/worlds/one.json', {version: 1, rules: [{...rule, actions: [{type: 'unsupported', options: {}}]}], dialogues: [], atmosphere: []});
    expect(() => Content.build(root)).toThrow('supported'); expect(fs.readFileSync(file)).toEqual(before);
    write('tools/worlds/one.json', {version: 1, rules: [], dialogues: [], atmosphere: []});
    write('tools/quests/one.json', {version: 1, quests: [{id: 'INVALID'}]});
    expect(() => Content.build(root)).toThrow('tools/quests/one.json'); expect(fs.readFileSync(file)).toEqual(before);
});

test('repository event rules extend Platform flows without sharing block IDs or mutating the remote definition', () => {
    write('tools/worlds/one.json', {version: 1, rules: [rule], dialogues: [], atmosphere: []});
    const remote = {handlers: [{idx: 1000005, type: 'player.spawned', then: [{idx: 1000008, type: 'has.level', true: [{idx: 1000010, type: 'send_notification'}]}]}]};
    const before = JSON.stringify(remote), combined = Content.mergeFlow('world_one', remote, root);
    expect(JSON.stringify(remote)).toBe(before); expect(combined.handlers).toHaveLength(2);
    expect(combined.handlers[1].idx).toBeGreaterThan(1000010);
    expect(Content.mergeFlow('one', undefined, root).handlers[0].type).toBe('player.spawned');
    write('tools/worlds/one.json', {version: 1, rules: [], dialogues: [], atmosphere: []});
    expect(Content.mergeFlow('one', remote, root)).toBe(remote);
});

test('invalid exported fishing tables fail production validation without world overlays',()=>{
    const file=path.join(root,'server/maps/world_server_one.json'),map=JSON.parse(fs.readFileSync(file));
    map.fishingAreas=[{id:'7',kind:'fishing',name:'Pond',x:2,y:2,width:2,height:2,scope:'area',sourceLake:'',level:2,fish:[{item:'cobguppy',rarity:'legendary'}]}];
    fs.writeFileSync(file,JSON.stringify(map));const before=fs.readFileSync(file);
    expect(()=>Content.build(root)).toThrow(/common catch/);expect(fs.readFileSync(file)).toEqual(before);
});

test('production validation rejects duplicate checkpoint IDs before writing exports',()=>{
    const file=path.join(root,'server/maps/world_server_one.json'),map=JSON.parse(fs.readFileSync(file));map.checkpoints=[{id:3},{id:3}];fs.writeFileSync(file,JSON.stringify(map));const before=fs.readFileSync(file);expect(()=>Content.build(root)).toThrow(/Checkpoint IDs/);expect(fs.readFileSync(file)).toEqual(before);
});

test('ambient-only maps are included in production artifacts and invalid placement fails before writing', () => {
    const entry = {id: 'camp', name: 'Camp', preset: 'campfire', x: 3, y: 4, radius: 9, volume: .55};
    const doc = {version: 1, ambientSounds: [entry]};
    write('tools/worlds/one.json', doc);
    expect(Content.build(root)).toBe(3);
    expect(JSON.parse(fs.readFileSync(path.join(root, 'client/maps/world_client_one.json'))).ambientSounds).toEqual([entry]);
    const context = {}; vm.runInNewContext(fs.readFileSync(path.join(root, 'client/maps/world_client_one.js'), 'utf8'), context);
    expect(JSON.parse(JSON.stringify(context.mapData.ambientSounds))).toEqual([entry]);
    const before = fs.readFileSync(path.join(root, 'client/maps/world_client_one.json'));
    write('tools/worlds/one.json', {...doc, ambientSounds: [{...entry, x: 99}]});
    expect(() => Content.build(root)).toThrow('inside the map');
    expect(fs.readFileSync(path.join(root, 'client/maps/world_client_one.json'))).toEqual(before);
});

test('decorative and hazard placements survive matching client/server export and invalid geometry aborts before writes',()=>{
    const effect={id:'camp',name:'Campfire',effect:'fire/campfire',x:2,y:2,width:2,height:2,scale:.5,hue:120,palette:'leaf',options:{height:28},hazard:null};
    const hazard={...effect,id:'trap',effect:'fire/meteor',options:{stone:'#227744'},attackingMob:13,hazard:{warningMs:1500,activeMs:500,cooldownMs:2500,damage:10,tickMs:500,impactMs:620}};
    write('tools/worlds/one.json',{version:1,placedFx:[effect,hazard]});expect(Content.build(root)).toBe(3);
    for(const file of ['client/maps/world_client_one.json','server/maps/world_server_one.json'])expect(JSON.parse(fs.readFileSync(path.join(root,file))).placedFx).toEqual([effect,hazard]);
    const context={};vm.runInNewContext(fs.readFileSync(path.join(root,'client/maps/world_client_one.js'),'utf8'),context);expect(JSON.parse(JSON.stringify(context.mapData.placedFx))).toEqual([effect,hazard]);
    const before=fs.readFileSync(path.join(root,'client/maps/world_client_one.json'));write('tools/worlds/one.json',{version:1,placedFx:[{...hazard,width:20}]});
    expect(()=>Content.build(root)).toThrow('inside');expect(fs.readFileSync(path.join(root,'client/maps/world_client_one.json'))).toEqual(before);
});


test('removing all placements clears already-built client and server effects',()=>{
    const effect={id:'camp',name:'Campfire',effect:'fire/campfire',x:2,y:2,width:1,height:1,scale:.5,hazard:null};
    write('tools/worlds/one.json',{version:1,placedFx:[effect]});Content.build(root);
    write('tools/worlds/one.json',{version:1,placedFx:[]});expect(Content.build(root)).toBe(3);
    for(const file of ['client/maps/world_client_one.json','server/maps/world_server_one.json'])expect(JSON.parse(fs.readFileSync(path.join(root,file))).placedFx).toEqual([]);
});

test('custom sheets persist in identical client and server exports and missing artwork blocks a build',()=>{
    const png=fs.readFileSync(path.join(__dirname,'../../client/img/1/item-wood.png'));
    const saved=require('./localfxassets').save(root,{image:'data:image/png;base64,'+png.toString('base64')});
    const placedFx=[{id:'custom',name:'Custom trap',sprite:{image:saved.image,frameWidth:saved.width,frameHeight:saved.height,columns:1,frames:1,fps:10},x:2,y:2,width:2,height:2,scale:1,hazard:{warningMs:1000,activeMs:500,cooldownMs:2000,damage:1,tickMs:500,impactMs:0}}];
    write('tools/worlds/one.json',{version:1,rules:[],dialogues:[],atmosphere:[],placedFx});Content.build(root);
    const client=JSON.parse(fs.readFileSync(path.join(root,'client/maps/world_client_one.json'))),server=JSON.parse(fs.readFileSync(path.join(root,'server/maps/world_server_one.json')));
    const script={};vm.runInNewContext(fs.readFileSync(path.join(root,'client/maps/world_client_one.js'),'utf8'),script);
    expect(client.placedFx).toEqual(placedFx);expect(server.placedFx).toEqual(placedFx);expect(JSON.parse(JSON.stringify(script.mapData.placedFx))).toEqual(placedFx);
    fs.unlinkSync(path.join(root,'client'+saved.image));expect(()=>Content.build(root)).toThrow('Missing effect sprite');
});

test('water opt-in reaches both client transports and the server; removal clears them', () => {
    const entry = {id:'flow',name:'Ford',kind:'stream',x:2,y:3,width:4,height:2,depth:'wade',flow:'west',paint:false};
    const file = path.join(root, 'client/maps/world_client_one.json');
    const read = () => JSON.parse(fs.readFileSync(file));
    const readServer = () => JSON.parse(fs.readFileSync(path.join(root, 'server/maps/world_server_one.json')));
    const baseline = read();
    expect(Content.applyMap(root, 'one', baseline).waterSurfaces).toBeUndefined();
    expect(Content.build(root)).toBe(0);
    write('tools/worlds/one.json', {version:1,waterSurfaces:[entry]});
    expect(Content.applyMap(root, 'one', baseline).waterSurfaces).toEqual([entry]);
    Content.build(root);
    const script = {}; vm.runInNewContext(fs.readFileSync(file.replace(/\.json$/,'.js'),'utf8'),script);
    expect(script.mapData.waterSurfaces).toEqual([entry]);
    expect(read().waterSurfaces).toEqual([entry]);
    expect(readServer().waterSurfaces).toEqual([entry]);
    expect(read().collisions).toEqual(baseline.collisions);
    write('tools/worlds/one.json', {version:1,waterSurfaces:[]}); Content.build(root);
    expect(read().waterSurfaces).toBeUndefined();
    expect(readServer().waterSurfaces).toBeUndefined();
    expect(Content.build(root)).toBe(0);
});

test('server ocean spans reproduce the client shoreline without loading client tile stacks', () => {
    const {Field} = require('../../client/js/watersurfaces');
    const map = {width: 4, data: [1, 2, 2, 1, 1, 2, 2, 2],
        waterSurfaces: [{kind: 'ocean', tiles: [2], x: 0, y: 0, width: 4, height: 2}]};
    const client = new Field(map.waterSurfaces, map);
    const server = new Field(Content.serverWaterSurfaces(map), {width: 4});
    for (let x = 0; x < 64; x += 2) {
        expect(server.sample(x, 15)?.depth).toEqual(client.sample(x, 15)?.depth);
    }
    expect(server.sample(30, 15)).not.toBeNull();
    expect(server.sample(3, 15)).toBeNull();
});

test('GPU effects reach both deployed client formats and invalid overrides block writes', () => {
    const defaults = {sceneId: '*', cycle: true, dayDarkness: 0, nightDarkness: .8,
        color: '#123456', music: null, particles: [], gpuEffects: {weather: true, wind: true}};
    const scene = {...defaults, sceneId: '1', gpuEffects: {wind: false, fireflies: true, light: true}};
    const doc = {version: 1, atmosphere: [defaults, scene]};
    const file = path.join(root, 'client/maps/world_client_one.json');
    const before = fs.readFileSync(file, 'utf8');
    write('tools/worlds/one.json', {...doc, atmosphere: [{...scene, gpuEffects: {script: true}}]});
    expect(() => Content.build(root)).toThrow('GPU effects');
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
    write('tools/worlds/one.json', doc);
    expect(Content.build(root)).toBe(3);
    const map = JSON.parse(fs.readFileSync(file, 'utf8'));
    const script = {};
    vm.runInNewContext(fs.readFileSync(file.replace(/\.json$/, '.js'), 'utf8'), script);
    expect(script.mapData.scenes).toEqual(map.scenes);
    expect(map.scenes[0].gpuEffects).toEqual({weather: true, wind: false, fireflies: true, light: true});
    expect(map.scenes[1].gpuEffects).toEqual(defaults.gpuEffects);
    expect(map.scenes[0].authoringAtmosphere.color).toBe(scene.color);

    const runtime = vm.createContext({_: require('underscore')});
    const load = name => vm.runInContext(fs.readFileSync(require.resolve('../../client/js/' + name), 'utf8'), runtime);
    load('lib/class');
    runtime.define = factory => {runtime.Area = factory();};
    load('area');
    runtime.define = (names, factory) => {runtime.Client = factory(...names.map(name => name === 'area' ? runtime.Area : {}));};
    load('map');
    const areas = runtime.Client.prototype._getScenes(map);
    expect(areas['1'].gpuEffects).toEqual(map.scenes[0].gpuEffects);
    expect(areas['mapmaker-default'].gpuEffects).toEqual(defaults.gpuEffects);

    // Check what the renderer actually receives after a scene transition.
    const active = new Map(), renderer = {
        game: {map: {mapId:'one'}}, registerExtension: jest.fn(),
        setExtensionData(id, data) {if (data) active.set(id, data); else active.delete(id);}
    };
    const effects = require('../../client/js/gpueffects');
    effects.sync(renderer, areas['mapmaker-default'], {ambienceEnabled:true});
    expect([...active.keys()]).toEqual(['world-weather','world-wind']);
    effects.sync(renderer, areas['1'], {ambienceEnabled:true});
    expect([...active.keys()].sort()).toEqual(['world-fireflies','world-light','world-weather']);
    expect(active.get('world-weather').regions[0]).toMatchObject({width:160,height:160});
    expect(renderer.registerExtension).toHaveBeenCalledTimes(2);
});
