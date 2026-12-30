const fs=require('fs'),vm=require('vm'),Config=require('../../shared/js/placedfxconfig');
const ShowTime = require('./new-year-showtime-worker');
let PixelFx,localNow=1000;
beforeEach(()=>{localNow=1000;});
const placeTrout = vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-trout-sprites'), 'utf8'), {define: (_deps, factory) => factory()});
vm.runInNewContext(fs.readFileSync(require.resolve('./pixelfx'),'utf8'),{define:(_deps,factory)=>{PixelFx=factory(Config, ShowTime, placeTrout);},performance:{now:()=>localNow},Set,console});
const row={id:'camp',name:'Camp',effect:'fire/campfire',x:2,y:3,width:2,height:2,scale:.5,hazard:{warningMs:1500,activeMs:500,cooldownMs:2500,damage:10,tickMs:500,impactMs:0}};
const setup=reduced=>{const renderer={registerExtension:jest.fn(),setExtensionData:jest.fn()},game={mapId:'main',started:true,renderer,app:{settings:{getReducedMotion:()=>reduced}}};return{fx:new PixelFx(game),game,renderer};};
test('late packets from other maps are discarded, authoritative hit events deduplicate',()=>{const{fx}=setup(false);fx.receive({type:'hit',mapId:'world_oa',id:1,effect:'impacts/crit-hit'});expect(fx.hits).toHaveLength(0);for(let i=0;i<2;i++)fx.receive({type:'hit',mapId:'world_main',id:1,effect:'impacts/crit-hit',x:2,y:3});expect(fx.hits).toHaveLength(1);});
test('reduced motion keeps warnings and countdowns while suppressing cosmetic hit bursts',()=>{const{fx,renderer}=setup(true);fx.receive({type:'map',mapId:'world_main',rows:[row],epoch:0,now:500});fx.receive({type:'hit',mapId:'world_main',id:1,effect:'impacts/crit-hit',x:2,y:3});fx.render(renderer);expect(renderer.setExtensionData).toHaveBeenCalledWith('pixel-fx',[]);expect(renderer.setExtensionData.mock.calls.findLast(c=>c[0]==='pixel-fx-tiles')[1][0].phase).toMatchObject({kind:'warning',remaining:1000});});
test('map transitions clear placements, pause retains the synchronized cycle',()=>{const{fx,game,renderer}=setup(false);fx.receive({type:'map',mapId:'world_main',rows:[{...row,hazard:null}],epoch:0,now:500});fx.pause();fx.render(renderer);expect(fx.rows).toHaveLength(1);game.mapId='oa';fx.render(renderer);expect(fx.rows).toHaveLength(0);});
test('disabling combat effects suppresses cosmetic hits while preserving map warnings',()=>{const{fx,game,renderer}=setup(false);game.app.settings.getCombatEffectsEnabled=()=>false;fx.receive({type:'map',mapId:'world_main',rows:[row],epoch:0,now:500});fx.receive({type:'hit',mapId:'world_main',id:1,effect:'impacts/crit-hit',x:2,y:3});fx.render(renderer);expect(renderer.setExtensionData).toHaveBeenCalledWith('pixel-fx',[]);expect(renderer.setExtensionData.mock.calls.findLast(c=>c[0]==='pixel-fx-tiles')[1]).toHaveLength(1);});
test('saved palettes reach the game worker without changing hazard geometry or timing',()=>{const{fx,renderer}=setup(false);fx.receive({type:'map',mapId:'world_main',rows:[{...row,palette:'leaf'}],epoch:0,now:1600});fx.render(renderer);expect(renderer.setExtensionData.mock.calls.findLast(c=>c[0]==='pixel-fx')[1][0]).toMatchObject({palette:'leaf',time:100,x:48,y:64});expect(renderer.setExtensionData.mock.calls.findLast(c=>c[0]==='pixel-fx-tiles')[1][0]).toMatchObject({x:2,y:3,width:2,height:2,phase:{kind:'active'}});});

test('a geyser sounds once per active phase, including reduced motion and map resync', () => {
    const {fx, game, renderer} = setup(true);
    game.audioManager = {playGeyser: jest.fn()};
    const vent = {...row, effect: 'water/geyser'};
    const packet = {type: 'map', mapId: 'world_main', rows: [vent], epoch: 0, now: 1499};
    fx.receive(packet);
    fx.render(renderer);
    expect(game.audioManager.playGeyser).not.toHaveBeenCalled();
    localNow++;
    fx.render(renderer);
    fx.receive({...packet, now: 1500});
    fx.render(renderer);
    expect(game.audioManager.playGeyser).toHaveBeenCalledTimes(1);
    localNow += Config.cycleDuration(vent);
    fx.render(renderer);
    expect(game.audioManager.playGeyser).toHaveBeenCalledTimes(2);
});

const rendered=(observer,key)=>observer.renderer.setExtensionData.mock.calls.findLast(call=>call[0]===key)[1];

test('original Burrwood trout vary between jumps and keep both splashes on water for the entire animation', () => {
    const world = require('../../tools/worlds/burrwood.json');
    const {Field} = require('./watersurfaces');
    const water = new Field(world.waterSurfaces, require('../maps/world_client_burrwood.json'));
    const rows = world.placedFx.filter(row => row.id.startsWith('trout'));
    expect(rows).toHaveLength(6);
    const observer = setup(false);
    observer.game.mapId = 'burrwood';
    observer.game.map = {waterSurfaces: water};
    observer.fx.receive({type: 'map', mapId: 'world_burrwood', rows, epoch: 0, now: 0, seed: 123});
    const frame = elapsed => {
        localNow = 1000 + elapsed;
        observer.fx.render(observer.renderer);
        return rendered(observer, 'pixel-fx').map(({id, x, y}) => ({id, x, y}));
    };
    for (const row of rows) {
        const spots = new Set();
        for (let cycle = 0; cycle < 12; cycle++) {
            const start = cycle * Config.cycleDuration(row) + 50;
            const jump = frame(start).find(effect => effect.id === row.id);
            expect(frame(start + 1500)).toContainEqual(jump);
            spots.add([jump.x, jump.y].join(','));
            for (const dx of [-18, 0, 16]) {
                for (const dy of [-18, -14]) expect(water.sample(jump.x + dx, jump.y + dy)).toBeTruthy();
            }
        }
        expect(spots.size).toBeGreaterThan(5);
    }
    observer.game.app.settings.getReducedMotion = () => true;
    expect(frame(200)).toEqual(frame(12000));
});

test('a trout ID on a different map keeps its authored sprite position', () => {
    const observer = setup(false);
    const trout = require('../../tools/worlds/burrwood.json').placedFx.find(row => row.id === 'trout0');
    observer.fx.receive({type: 'map', mapId: 'world_main', rows: [trout], epoch: 0, now: 0, seed: 123});
    observer.fx.render(observer.renderer);
    expect(rendered(observer, 'pixel-fx')[0]).toMatchObject({id: 'trout0', x: 81.5 * 16, y: 126 * 16});
});

test('only swimming in reach disturbs a flock, walking disturbs land animals, reduced motion keeps both still', () => {
    const observer = setup(false);
    const {game, fx, renderer} = observer;
    const rows = ['swim','hop'].map((avoid, i) => ({...row, id: 'group' + i, effect: undefined, hazard: null,
        sprite: {image: '/img/map-fx/custom-' + 'b'.repeat(32) + '.png', frameWidth: 24, frameHeight: 24,
            columns: 12, frames: 12, fps: 6, avoid}}));
    game.player = {x: 40, y: 49};
    fx.receive({type:'map', mapId:'world_main', rows, epoch:0, now:500});
    const active = () => {
        fx.render(renderer);
        return rendered(observer, 'pixel-fx').filter(e => e.visitor).map(e => e.sprite.avoid);
    };
    expect(active()).toEqual(['hop']);
    const wet = {depth: .3, area: {id: 'pond', depth: 'swim'}};
    game.map = {waterSurfaces: {sample: () => wet}};
    expect(active()).toEqual([]);
    wet.depth = 1;
    expect(active()).toEqual(['swim']);
    game.app.settings.getReducedMotion = () => true;
    expect(active()).toEqual([]);
    expect(() => Config.validate([{...rows[0], hazard: row.hazard}])).toThrow(/decorative/);
});

test('swimmers reach the ducks in all four Burrwood ponds without sending tile masks every frame', () => {
    const {Field} = require('./watersurfaces');
    const world = require('../../tools/worlds/burrwood.json');
    const map = require('../maps/world_client_burrwood.json');
    const observer = setup(false);
    const {game, fx, renderer} = observer;
    game.mapId = 'burrwood';
    game.map = {waterSurfaces: new Field(world.waterSurfaces, map)};
    const rows = world.placedFx.filter(r => r.sprite?.avoid === 'swim');
    fx.receive({type: 'map', mapId: 'world_burrwood', rows, epoch: 0, now: 0});
    for (const [id, x, y] of [['pondDucks0', 47, 144], ['pondDucks1', 134, 143],
        ['pondDucks2', 103, 89], ['pondDucks3', 17, 514]]) {
        expect(map.collisions).not.toContain(y * map.width + x);
        game.player = {x: x * 16, y: y * 16};
        fx.render(renderer);
        const disturbed = rendered(observer, 'pixel-fx').filter(e => e.visitor);
        expect(disturbed.map(e => e.id)).toEqual([id]);
        expect(disturbed[0].visitor).toEqual({x: x * 16 + 8, y: y * 16 + 15, waterArea: expect.any(String)});
    }
});
test.each([
    ['impacts/hit-spark', .4, 'electric', 240, 450],
    ['impacts/crit-hit', .3, undefined, 340, 600],
    ['ice/snowflake-burst', .35, undefined, 400, 1000],
    ['shadow/dark-explosion', .25, undefined, 450, 1300],
])('hit %s uses preview playback and expires on time', (effect,scale,palette,duration,end)=>{
    const observer=setup(false);
    observer.fx.receive({type:'hit',mapId:'world_main',id:1,effect,x:2,y:3});
    localNow+=duration/2;observer.fx.render(observer.renderer);
    expect(rendered(observer,'pixel-fx')[0]).toMatchObject({effect,scale,palette,time:end/2});
    localNow+=duration/2;observer.fx.render(observer.renderer);
    expect(rendered(observer,'pixel-fx')).toEqual([]);
});
test.each([false,true])('inactive boss effects hide artwork and warnings with reduced motion %s',reduced=>{
    const observer=setup(reduced),packet={type:'map',mapId:'world_main',rows:[{...row,attackingMob:13}],epoch:0,now:5000};
    for(const activations of [undefined,{camp:null}]){observer.fx.receive({...packet,activations});observer.fx.render(observer.renderer);expect(rendered(observer,'pixel-fx')).toEqual([]);expect(rendered(observer,'pixel-fx-tiles')).toEqual([]);}
    observer.fx.receive({...packet,activations:{camp:4500}});observer.fx.render(observer.renderer);
    expect(rendered(observer,'pixel-fx-tiles')[0].phase).toMatchObject({kind:'warning',remaining:1000});
    observer.fx.receive({...packet,now:7000,activations:{camp:null}});observer.fx.render(observer.renderer);
    expect(rendered(observer,'pixel-fx')).toEqual([]);expect(rendered(observer,'pixel-fx-tiles')).toEqual([]);
});
test('late observers share the active boss timeline and random footprint without restarting automatic effects',()=>{
    const first=setup(false),late=setup(false),boss={...row,id:'boss',attackingMob:13,width:8,height:8,hazard:{...row.hazard,placement:'random',areaWidth:2,areaHeight:1}};
    const packet={type:'map',mapId:'world_main',rows:[row,boss],epoch:0,seed:123,now:9000,activations:{boss:9000}};
    first.fx.receive(packet);localNow=2500;late.fx.receive({...packet,now:10500});
    first.fx.render(first.renderer);late.fx.render(late.renderer);
    expect(rendered(first,'pixel-fx')).toEqual(rendered(late,'pixel-fx'));
    expect(rendered(first,'pixel-fx-tiles')).toEqual(rendered(late,'pixel-fx-tiles'));
    expect(rendered(first,'pixel-fx-tiles').find(r=>r.id==='boss').phase).toMatchObject({kind:'active',effectMs:0});
    const automatic=rendered(first,'pixel-fx')[0];first.fx.receive({...packet,now:10500,activations:{boss:null}});first.fx.render(first.renderer);
    expect(rendered(first,'pixel-fx')[0]).toEqual(automatic);
    expect(rendered(first,'pixel-fx-tiles').some(r=>r.id==='boss')).toBe(false);
});

test('options and changing seeds reach the worker, remain stable within playback, and agree for late joins',()=>{
    const first=setup(false),late=setup(false),placed={...row,hazard:null,options:{height:30}},packet={type:'map',mapId:'world_main',rows:[placed,{...placed,id:'other'}],epoch:100,seed:374,now:200};
    first.fx.receive(packet);first.fx.render(first.renderer);
    const initial=rendered(first,'pixel-fx');expect(initial[0].options).toEqual({height:30});expect(initial[0].seed).not.toBe(initial[1].seed);
    localNow+=100;first.fx.render(first.renderer);expect(rendered(first,'pixel-fx')[0].seed).toBe(initial[0].seed);
    localNow+=Config.catalog[row.effect].duration;first.fx.render(first.renderer);
    const next=rendered(first,'pixel-fx');expect(next[0].seed).not.toBe(initial[0].seed);
    late.fx.receive({...packet,now:packet.now+localNow-1000});late.fx.render(late.renderer);expect(rendered(late,'pixel-fx')).toEqual(next);
    first.fx.receive({type:'hit',mapId:'world_main',id:1,effect:'impacts/crit-hit',seed:198,x:2,y:3});first.fx.render(first.renderer);
    expect(rendered(first,'pixel-fx').at(-1).seed).toBe(198);
});

test('late clients retain custom sheet frames, warning timing and random footprints across cycles',()=>{
    const first=setup(false),late=setup(false),sprite={image:'/img/map-fx/custom-'+ 'a'.repeat(32)+'.png',frameWidth:32,frameHeight:32,columns:4,frames:8,fps:8};
    const custom={...row,effect:undefined,sprite,width:8,height:8,hazard:{...row.hazard,placement:'random',areaWidth:2,areaHeight:1}};
    first.fx.receive({type:'map',mapId:'world_main',rows:[custom],epoch:100,seed:123,now:1600});
    for(const elapsed of [0,300,5000,10000]) {
        localNow=1000+elapsed;late.fx.receive({type:'map',mapId:'world_main',rows:[custom],epoch:100,seed:123,now:1600+elapsed});
        first.fx.render(first.renderer);late.fx.render(late.renderer);expect(rendered(first,'pixel-fx')).toEqual(rendered(late,'pixel-fx'));expect(rendered(first,'pixel-fx-tiles')).toEqual(rendered(late,'pixel-fx-tiles'));
    }
});

test.each([false,true])('invincibility follows active players and freezes with reduced motion %s',reduced=>{
    const observer=setup(reduced),player={x:32,y:48,invincible:true};
    observer.game.player=player;observer.game.entities={self:player,dead:{...player,isDead:true}};
    observer.fx.render(observer.renderer);
    expect(rendered(observer,'invincibility-aura')).toEqual([{x:40,y:64,time:reduced?600:1000}]);
    player.invincible=false;observer.fx.render(observer.renderer);
    expect(rendered(observer,'invincibility-aura')).toEqual([]);
    observer.fx.pause();
    expect(rendered(observer,'invincibility-aura')).toBeNull();
});

test('nearby observers render First Snow at the impact and expire it after the gold sparks', () => {
    const observer = setup(false);
    const packet = {type:'hit', mapId:'world_main', id:1, effect:'seasonal/first-snow', seed:777, x:3, y:5};
    observer.fx.receive(packet);
    localNow += 550;
    observer.fx.render(observer.renderer);
    expect(rendered(observer,'pixel-fx')).toEqual([expect.objectContaining({effect:packet.effect,x:56,y:88,seed:777,time:550})]);
    localNow += 200;
    observer.fx.render(observer.renderer);
    expect(rendered(observer,'pixel-fx')).toEqual([]);
});

test('Midnight Firework replays the complete Party Beach opening palm from the sender’s launch point', () => {
    const observer = setup(false);
    const sender = {x: 32, y: 48, sprite: {groundOffsetY: -2}};
    observer.game.app.settings.getCombatEffectsEnabled = () => false;
    observer.fx.launchMidnightFirework(sender);
    sender.x += 16;
    localNow += 3799;
    observer.fx.render(observer.renderer);
    expect(rendered(observer,'pixel-fx')).toEqual([expect.objectContaining({
        effect:'explosions/firework-rocket', x:40, y:50, palette:'gold', scale:.34, seed:27, time:3799,
    })]);
    localNow++;
    observer.fx.render(observer.renderer);
    expect(rendered(observer,'pixel-fx')).toEqual([]);
});

test.each(['map', 'pause', 'reduced motion'])('a firework clears on %s', reason => {
    const observer = setup(false);
    observer.fx.launchMidnightFirework({x:32, y:48});
    if (reason === 'map') observer.game.mapId = 'oa';
    if (reason === 'pause') observer.fx.pause();
    if (reason === 'reduced motion') observer.game.app.settings.getReducedMotion = () => true;
    observer.fx.render(observer.renderer);
    expect(rendered(observer,'pixel-fx')).toEqual([]);
});

test('local pickup bursts follow map coordinates and respect reduced motion and combat effect settings', () => {
    const normal = setup(false), reduced = setup(true), muted = setup(false);
    muted.game.app.settings.getCombatEffectsEnabled = () => false;
    for (const observer of [normal,reduced,muted]) {
        observer.fx.playHit('pickups/collect-burst',4,7,3);
        observer.fx.render(observer.renderer);
    }
    expect(rendered(normal,'pixel-fx')).toEqual([expect.objectContaining({effect:'pickups/collect-burst',x:72,y:120,seed:3})]);
    expect(rendered(reduced,'pixel-fx')).toEqual([]);
    expect(rendered(muted,'pixel-fx')).toEqual([]);
    localNow += 500;
    normal.fx.render(normal.renderer);
    expect(rendered(normal,'pixel-fx')).toEqual([]);
});

test('the Toothmark wheel catches until Pike releases it, respecting reduced motion', () => {
    const observer = setup(false);
    const {game, fx, renderer} = observer;
    game.mapId = 'burrwood';
    game.map = {mill: {jammed: true}};
    const wheel = require('../../tools/worlds/burrwood.json').placedFx.find(r => r.id === 'wheel0');
    fx.receive({type: 'map', mapId: 'world_burrwood', rows: [wheel], epoch: 0, now: 0});
    function frame(time) {
        localNow = time;
        fx.render(renderer);
        return Math.floor(rendered(observer, 'pixel-fx')[0].time * wheel.sprite.fps / 1000);
    }
    expect([2400, 2500, 2600, 2700, 2800, 2900, 3000, 4500].map(frame)).toEqual([0, 1, 2, 3, 2, 1, 0, 0]);
    game.map.mill.jammed = false;
    expect([5000, 5500, 6000, 6500].map(frame)).toEqual([0, 6, 12, 18]);
    game.app.settings.getReducedMotion = () => true;
    expect(frame(6700)).toBe(frame(7310));
});
