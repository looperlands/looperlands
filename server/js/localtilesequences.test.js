process.env.GAMESERVER_NAME='test';
jest.mock('./message',()=>({TileStage:class{constructor(value){this.value=value;}}}));jest.mock('./dao',()=>({}));jest.mock('./formulas',()=>({level:()=>1}));jest.mock('./quests/quests',()=>({hasCompletedQuest:jest.fn(()=>false)}));
global.Types={};const fs=require('fs'),os=require('os'),path=require('path'),Types=require('../../shared/js/gametypes');
const Local=require('./localplatformclient').LocalPlatformClient,Controller=require('./tileactionscontroller');
let root,platform,cache,world,controller,player,now;
const stage=(id,next='')=>({id,name:id,duration:0,waitSeconds:0,level:1,tool:'',quest:'',costs:[],rewards:[],xp:0,tile:0,successChance:1,next,failureNext:'',message:'',failureMessage:'',trigger:''});
beforeEach(()=>{root=fs.mkdtempSync(path.join(os.tmpdir(),'tile-runtime-'));const write=(p,d)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),JSON.stringify(d));};write('server/config.json',{maps:['one']});const first={...stage('work','finish'),costs:[{item:String(Types.Entities.GOLD),amount:5}],rewards:[{item:String(Types.Entities.FLASK),amount:1}],xp:2,trigger:'gate',tile:1};write('tools/tiles/one.json',{version:1,actions:{repair:{type:'sequence',name:'Repair',start:'work',stages:[first,{...stage('finish'),waitSeconds:10}]}},placements:[{x:3,y:4,width:1,height:1,action:'repair'}]});platform=new Local({root,dataDir:path.join(root,'data')});platform.change(s=>{platform.asset(s,'avatar').items[String(Types.Entities.GOLD)]=10;});cache=new Map([['session',{nftId:'avatar',mapId:'one',xp:0,gameData:{items:{[Types.Entities.GOLD]:10}}}]]);now=1000;player={id:1,nftId:'avatar',sessionId:'session',hasEnteredGame:true,x:2,y:4,getLevel:()=>1,applyPersistedExperience:jest.fn(),playerEventBroker:{tileAction:jest.fn()}};world={players:{1:player},map:{tileStages:{}},sendNotifications:jest.fn(),checkTriggerActive:()=>false,activateTrigger:jest.fn(),placeStagedTile:(x,y,tile)=>{world.map.tileStages[x+'.'+y]={tile};},clearStagedTile:(x,y)=>{delete world.map.tileStages[x+'.'+y];},pushBroadcast:jest.fn()};controller=new Controller(cache,platform,{root,duckvilleController:{stageDefinitions:{}},dao:{commitTileSequence:t=>platform.commitTileSequence(t)},now:()=>now,random:()=>0});});
afterEach(()=>fs.rmSync(root,{recursive:true,force:true}));
const tile={name:'forged',gridX:3,gridY:4};
function useTemplate(name) {
    const action=require('../../shared/js/interactiontemplates').create(name);
    action.stages[0].duration=0;
    action.stages[0].rewards=[{item:String(Types.Entities.FLASK),amount:2}];
    const file=path.join(root,'tools/tiles/one.json');
    const doc=JSON.parse(fs.readFileSync(file));doc.actions.repair=action;fs.writeFileSync(file,JSON.stringify(doc));
    controller.localSequences.definitions.one.repair=action;
    return action;
}
test('placed definitions select authoritative action and persist stage, costs, rewards and XP atomically',async()=>{const current=await controller.findCurrentStage('avatar','one',tile,world);expect(current).toMatchObject({key:'work',revision:0});const result=await controller.executeStage('avatar','one',tile,null,world,'work',0);expect(result.success).toBe(true);expect(platform.readAsset('avatar').items).toMatchObject({[Types.Entities.GOLD]:5,[Types.Entities.FLASK]:1});expect(platform.readAsset('avatar').xp).toBe(2);expect(world.activateTrigger).toHaveBeenCalledWith('gate');expect(player.playerEventBroker.tileAction).toHaveBeenCalledTimes(1);expect(await controller.findCurrentStage('avatar','one',tile,world)).toMatchObject({waiting:true,revision:1});const restarted=new Local({root,dataDir:path.join(root,'data')});expect(Object.values(restarted.state.tileSequences)[0].stage).toBe('finish');now+=11000;expect(await controller.findCurrentStage('avatar','one',tile,world)).toMatchObject({key:'finish',revision:1});});
test('concurrent attempts commit once and do not duplicate quest progress or rewards',async()=>{const results=await Promise.all([controller.executeStage('avatar','one',tile,null,world,'work',0),controller.executeStage('avatar','one',tile,null,world,'work',0)]);expect(results.filter(r=>r.activity)).toHaveLength(1);expect(platform.readAsset('avatar').items[Types.Entities.FLASK]).toBe(1);expect(player.playerEventBroker.tileAction).toHaveBeenCalledTimes(1);});
test('stale, forged, distant, insufficient-item and quest-gated attempts fail without mutation',async()=>{const before=JSON.stringify(platform.state);expect((await controller.executeStage('avatar','one',{...tile,gridX:4},null,world,'work',0)).success).toBe(false);expect((await controller.executeStage('avatar','one',tile,null,world,'work',9)).success).toBe(false);player.x=8;expect((await controller.executeStage('avatar','one',tile,null,world,'work',0)).success).toBe(false);player.x=2;controller.localSequences.definitions.one.repair.stages[0].quest='missing';expect((await controller.executeStage('avatar','one',tile,null,world,'work',0)).success).toBe(false);expect(JSON.stringify(platform.state)).toBe(before);});
test('a failed stage consumes its costs but gives no rewards, XP, trigger or quest progress',async()=>{controller.localSequences.random=()=>1;const result=await controller.executeStage('avatar','one',tile,null,world,'work',0);expect(result.activity.failed).toBe(true);expect(platform.readAsset('avatar').items[Types.Entities.GOLD]).toBe(5);expect(platform.readAsset('avatar').items[Types.Entities.FLASK]).toBeUndefined();expect(world.activateTrigger).not.toHaveBeenCalled();expect(player.playerEventBroker.tileAction).not.toHaveBeenCalled();});

test('authoritative inventory rejects a cost even when the session cache still reports enough items',async()=>{
    platform.change(s=>{platform.asset(s,'avatar').items[String(Types.Entities.GOLD)]=0;});
    const before=JSON.stringify(platform.state);
    const result=await controller.executeStage('avatar','one',tile,null,world,'work',0);
    expect(result.success).toBe(false);expect(JSON.stringify(platform.state)).toBe(before);
    expect(player.playerEventBroker.tileAction).not.toHaveBeenCalled();
});

test('a replay after a lost reply publishes committed XP, tile and quest activity once', async () => {
    const commit = platform.commitTileSequence.bind(platform);
    controller.localSequences.dao.commitTileSequence = async transaction => {
        await commit(transaction);
        return commit(transaction);
    };
    const result = await controller.executeStage('avatar', 'one', tile, null, world, 'work', 0);
    expect(result.activity.failed).toBe(false);
    expect(player.applyPersistedExperience).toHaveBeenCalledWith(2);
    expect(world.map.tileStages['3.4']).toEqual({tile: 1});
    expect(player.playerEventBroker.tileAction).toHaveBeenCalledTimes(1);
});

test('personal deposits restore only depleted sites with one hosted read per signature, then check real revisions on use', async () => {
    const runtime = controller.localSequences;
    const action = useTemplate('resource');
    action.scope = 'player';
    runtime.definitions.one.flowers = {...action, cooldownSeconds: 240};
    const file = path.join(root, 'tools/tiles/one.json');
    const doc = JSON.parse(fs.readFileSync(file));
    doc.placements[0].width = 3;
    doc.placements.push({action: 'flowers', x: 8, y: 4, width: 1, height: 1});
    fs.writeFileSync(file, JSON.stringify(doc));
    const signature = runtime.resolve('one', tile, 'avatar').signature;
    world.scenes = {event: jest.fn()};
    platform.getTileSequenceCooldowns = jest.fn(async (_, id) => id === signature ? [
        {x: 3, y: 4, readyAt: 3000}, {x: 4, y: 4, readyAt: now - 1}, {x: 20, y: 4, readyAt: 7000}
    ] : [{x: 8, y: 4, readyAt: 4000}]);
    const read = jest.spyOn(platform, 'getTileSequenceState');
    await runtime.loadPlayerStates('one', world, 'avatar', player);
    expect(platform.getTileSequenceCooldowns).toHaveBeenCalledTimes(2);
    expect(platform.getTileSequenceCooldowns).toHaveBeenCalledWith('one', signature, 'avatar');
    expect(read).not.toHaveBeenCalled();
    expect(world.scenes.event).toHaveBeenCalledTimes(2);
    expect(world.scenes.event).toHaveBeenCalledWith(player, 'TILE_STATE', {action: 'repair', x: 3, y: 4, readyAt: 3000});
    expect(world.scenes.event).toHaveBeenCalledWith(player, 'TILE_STATE', {action: 'flowers', x: 8, y: 4, readyAt: 4000});

    read.mockResolvedValueOnce({stage: null, readyAt: 6000, revision: 3});
    now = 3100;
    expect(await runtime.executeStage('avatar', 'one', tile, null, world, 'use', 0)).toMatchObject({success: false});
    expect(read).toHaveBeenCalledWith('one', 3, 4, signature, 'avatar');
    expect(platform.state.tileSequences).toBeUndefined();
});

test('a personal harvest updates the bag and restores the cooldown locally without replaying rewards', async () => {
    const runtime = controller.localSequences;
    const action = useTemplate('resource');
    action.scope = 'player';
    world.scenes = {event: jest.fn()};
    world.pushToPlayer = jest.fn();
    const gather = revision => controller.executeStage('avatar', 'one', tile, null, world, 'use', revision);
    expect((await gather(0)).activity.quantity).toBe(2);
    const readyAt = now + action.cooldownSeconds * 1000;
    expect(world.scenes.event).toHaveBeenCalledWith(player, 'TILE_STATE', {action: 'repair', x: 3, y: 4, readyAt});
    world.scenes.event.mockClear();
    await runtime.loadPlayerStates('one', world, 'avatar', player);
    expect(world.scenes.event).toHaveBeenCalledWith(player, 'TILE_STATE', expect.objectContaining({readyAt}));
    const {signature} = runtime.resolve('one', tile, 'avatar');
    expect(await platform.getTileSequenceCooldowns('one', signature, 'someone-else')).toEqual([]);
    expect((await gather(0)).success).toBe(false);
    expect(cache.get('session').gameData.items[Types.Entities.FLASK]).toBe(2);
    now = readyAt;
    const current = await runtime.findCurrentStage('avatar', 'one', tile, world);
    expect(current).toMatchObject({key: 'use', revision: 2});
    expect((await gather(current.revision)).success).toBe(true);
    expect(platform.readAsset('avatar').items[Types.Entities.FLASK]).toBe(4);
});

test('free characters sharing an avatar have independent harvests, retries and cooldowns without platform reads or writes', async () => {
    const runtime = controller.localSequences;
    const action = useTemplate('resource');
    action.scope = 'player';
    world.scenes = {event: jest.fn()};
    world.pushToPlayer = jest.fn();
    const other = world.players[2] = {...player, id: 2, sessionId: 'other'};
    cache.get('session').f2p = true;
    cache.set('other', {nftId: 'avatar', mapId: 'one', f2p: true, gameData: {items: {}}});
    const read = jest.spyOn(platform, 'getTileSequenceState');
    platform.getTileSequenceCooldowns = jest.fn();
    const gather = (actor, revision = 0) => controller.executeStage('avatar', 'one', tile, null, world, 'use', revision, actor);
    const first = await Promise.all([gather(other), gather(other)]);
    expect(first.filter(result => result.success)).toHaveLength(1);
    expect(cache.get('other').gameData.items[Types.Entities.FLASK]).toBe(2);
    expect(cache.get('session').gameData.items[Types.Entities.FLASK]).toBeUndefined();
    world.scenes.event.mockClear();
    for (const actor of [other, player]) await runtime.loadPlayerStates('one', world, 'avatar', actor);
    expect(world.scenes.event).toHaveBeenCalledTimes(1);
    expect(world.scenes.event).toHaveBeenCalledWith(other, 'TILE_STATE', {action: 'repair', x: 3, y: 4, readyAt: 61000});
    expect((await gather(player)).success).toBe(true);
    now += action.cooldownSeconds * 1000;
    expect((await gather(other, 0)).success).toBe(false);
    expect((await gather(other, 1)).success).toBe(true);
    expect(cache.get('other').gameData.items[Types.Entities.FLASK]).toBe(4);
    expect(cache.get('session').gameData.items[Types.Entities.FLASK]).toBe(2);
    expect(read).not.toHaveBeenCalled();
    expect(platform.getTileSequenceCooldowns).not.toHaveBeenCalled();
    expect(platform.readAsset('avatar').items[Types.Entities.FLASK]).toBeUndefined();
    expect(platform.state.tileSequences).toBeUndefined();
});

test('a resource restores automatically without a player action, advances its revision and cannot replay old rewards',async()=>{
    const action=useTemplate('resource');action.cooldownSeconds=5;
    action.appearances={one:{initialTile:2,stages:{use:3}}};
    expect(await controller.findCurrentStage('avatar','one',tile,world)).toMatchObject({key:'use',revision:0});
    const result=await controller.executeStage('avatar','one',tile,null,world,'use',0);
    expect(result.activity.quantity).toBe(2);
    expect(world.map.tileStages['3.4'].tile).toBe(2);
    expect(await controller.findCurrentStage('avatar','one',tile,world)).toMatchObject({waiting:true,revision:1});
    now+=5001;await controller.localSequences.tick(world);
    expect(world.map.tileStages['3.4'].tile).toBe(1);
    expect(await controller.findCurrentStage('avatar','one',tile,world)).toMatchObject({key:'use',revision:2});
    expect((await controller.executeStage('avatar','one',tile,null,world,'use',0)).success).toBe(false);
    expect(platform.readAsset('avatar').items[Types.Entities.FLASK]).toBe(2);
    await controller.executeStage('avatar','one',tile,null,world,'use',2);
    expect(platform.readAsset('avatar').items[Types.Entities.FLASK]).toBe(4);
});

test('expired cooldowns recover after restarting the provider and runtime',async()=>{
    const action=useTemplate('resource');action.cooldownSeconds=5;
    await controller.executeStage('avatar','one',tile,null,world,'use',0);
    now+=6000;
    const restarted=new Local({root,dataDir:path.join(root,'data')});
    const Runtime=require('./localtilesequences');
    const runtime=new Runtime(cache,restarted,{root,now:()=>now,dao:{commitTileSequence:t=>restarted.commitTileSequence(t)}});
    // The same definition is restored from disk; no receipt or reward is generated by hydration.
    runtime.definitions.one.repair=action;
    await runtime.loadPersistedPlots('one',world);
    expect(await runtime.findCurrentStage('avatar','one',tile,world)).toMatchObject({key:'use',revision:2});
    expect(restarted.readAsset('avatar').items[Types.Entities.FLASK]).toBe(2);
});

test('each player can open a chest once and receives only their own artwork',async()=>{
    const action=useTemplate('chest');action.appearances={one:{initialTile:1,stages:{use:2}}};
    const other={...player,id:2,nftId:'other',sessionId:'other-session'};
    world.players[2]=other;world.pushToPlayer=jest.fn();world.placeStagedTile=jest.fn();world.clearStagedTile=jest.fn();
    cache.set('other-session',{nftId:'other',mapId:'one',gameData:{items:{}}});
    await controller.executeStage('avatar','one',tile,null,world,'use',0);
    expect(await controller.findCurrentStage('avatar','one',tile,world)).toMatchObject({key:'done',waiting:true});
    expect(await controller.findCurrentStage('other','one',tile,world)).toMatchObject({key:'use',revision:0});
    expect(world.placeStagedTile).not.toHaveBeenCalled();expect(world.clearStagedTile).not.toHaveBeenCalled();
    expect(world.pushToPlayer.mock.calls.filter(([p,message])=>p.nftId==='avatar'&&!message.value.particlesOnly).every(([,message])=>message.value.tile===1)).toBe(true);
    expect(world.pushToPlayer.mock.calls.filter(([p,message])=>p.nftId==='other'&&!message.value.particlesOnly).every(([,message])=>message.value.tile===0)).toBe(true);
    await controller.executeStage('other','one',tile,null,world,'use',0);
    expect(platform.readAsset('avatar').items[Types.Entities.FLASK]).toBe(2);
    expect(platform.readAsset('other').items[Types.Entities.FLASK]).toBe(2);
    expect((await controller.executeStage('avatar','one',tile,null,world,'use',0)).success).toBe(false);
});

test.each(['shared', 'player'])('chosen artwork reaches the renderer without a tile shift for %s progress', async scope => {
    const action = useTemplate(scope === 'player' ? 'chest' : 'repair');
    action.appearances = {one: {initialTile: 1, stages: {use: 17}}};
    world.pushToPlayer = jest.fn();
    const published = () => scope === 'player' ? world.pushToPlayer.mock.calls.filter(([,message])=>!message.value.particlesOnly).at(-1)[1].value : world.map.tileStages['3.4'];
    const runtime = controller.localSequences;
    await runtime[scope === 'player' ? 'loadPlayerStates' : 'loadPersistedPlots']('one', world, 'avatar');
    expect(published().tile).toBe(0); // The first tile is artwork, not the clear-overlay sentinel.
    await controller.executeStage('avatar', 'one', tile, null, world, 'use', 0);
    expect(published().tile).toBe(16);
    expect(Object.values(platform.state.tileSequences)[0].tile).toBe(17);

    // Exercise the real client renderer's source coordinates, rather than only the server's message shape.
    let renderer;
    require('vm').runInNewContext(fs.readFileSync(require.resolve('../../client/js/renderer'), 'utf8'), {
        Class: {extend: methods => methods}, _: {forEach: (values, run) => values.forEach(run)},
        define: (dependencies, factory) => {renderer = factory();}
    });
    const game = {tileStages: {sample: {...published(), x: 3, y: 4, stage: 0}},
        map: {width: 10, GridPositionToTileIndex: (x, y) => y * 10 + x + 1, isHighTile: () => false, isAnimatedTile: () => false}};
    const view = {game, tileset: {width: 256, height: 32}, tilesize: 16, drawScaledImage: jest.fn()};
    const rendered = renderer.drawTileStages.call(view, [], false, false)[0];
    renderer.drawTile.call(view, {}, rendered.tileid, view.tileset, 16, 2, 10, rendered.cellid, 1, 0, 0);
    expect(view.drawScaledImage.mock.calls[0].slice(2, 6)).toEqual([0, 16, 16, 16]);

    // Rejoining must not subtract again from persisted Tiled IDs.
    await runtime[scope === 'player' ? 'loadPlayerStates' : 'loadPersistedPlots']('one', world, 'avatar');
    expect(published().tile).toBe(16);
    runtime.publish(world, runtime.resolve('one', tile, 'avatar'), {tile: 0});
    if (scope === 'player') expect(published()).toMatchObject({clear: true});
    else expect(published()).toBeUndefined();
});

test('a switch can turn a trigger on and off repeatedly and restores its last effect after hydration',async()=>{
    const action=useTemplate('switch'),triggers={};
    world.checkTriggerActive=id=>!!triggers[id];
    world.activateTrigger=id=>{triggers[id]=true;};world.deactivateTrigger=id=>{triggers[id]=false;};
    for(const s of action.stages)s.trigger='gate';
    await controller.executeStage('avatar','one',tile,null,world,'use',0);expect(triggers.gate).toBe(true);
    await controller.executeStage('avatar','one',tile,null,world,'turn_off',1);expect(triggers.gate).toBe(false);
    await controller.executeStage('avatar','one',tile,null,world,'use',2);expect(triggers.gate).toBe(true);
    triggers.gate=false;await controller.localSequences.loadPersistedPlots('one',world);expect(triggers.gate).toBe(true);
});

test('editing names or messages preserves completed progress and costs are checked together with the required item',async()=>{
    const action=useTemplate('repair');
    const s=action.stages[0];s.tool=String(Types.Entities.GOLD);s.costs=[{item:s.tool,amount:10}];
    await controller.executeStage('avatar','one',tile,null,world,'use',0);
    expect(platform.readAsset('avatar').items[Types.Entities.GOLD]).toBe(0);
    action.name='Renamed repair';s.name='Fix';s.message='Well done';
    expect(await controller.findCurrentStage('avatar','one',tile,world)).toMatchObject({key:'done',revision:1});
});

test('world startup restores shared interaction artwork without fetching farm plots on a sequence-only map', async () => {
    const action = require('../../shared/js/interactiontemplates').create('repair');
    action.initialTile = 8;
    const source = path.join(root, 'tools/tiles/one.json');
    const doc = JSON.parse(fs.readFileSync(source));
    doc.actions.repair = action;
    fs.writeFileSync(source, JSON.stringify(doc));
    const dao = {loadFarmPlots: jest.fn(async () => [])};
    const runtime = new Controller(cache, platform, {root, dao});
    await runtime.loadPersistedPlots('one', world);
    expect(world.map.tileStages['3.4']).toEqual({tile: 7});
    expect(dao.loadFarmPlots).not.toHaveBeenCalled();
});

test('Burrwood letters stay readable per player without repeating the initial interaction', async () => {
    const letter = require('../../tools/tiles/burrwood.json').actions.burrComplaint;
    controller.localSequences.definitions.one.repair = letter;
    const other = {...player, id: 2, nftId: 'other', sessionId: 'other-session', playerEventBroker: {tileAction: jest.fn()}};
    world.players[2] = other;
    world.pushToPlayer = jest.fn();
    cache.set(other.sessionId, {nftId: other.nftId, mapId: 'one', gameData: {items: {}}});

    const reading = {readingTitle: letter.name, message: letter.stages[0].message};
    for (const reader of [player, other]) {
        const inspect = () => controller.findCurrentStage(reader.nftId, 'one', tile, world);
        expect(await inspect()).toMatchObject({key: 'use', revision: 0});
        const result = await controller.executeStage(reader.nftId, 'one', tile, null, world, 'use', 0);
        expect(result).toMatchObject({success: true, ...reading});
        expect(await inspect()).toMatchObject({key: 'done', waiting: true, revision: 1, ...reading});
        expect(reader.playerEventBroker.tileAction).toHaveBeenCalledTimes(1);
    }
    expect(world.sendNotifications).not.toHaveBeenCalled();

    // Existing avatars retain their opened envelopes when the presentation changes.
    controller.localSequences.definitions.one.repair = {...letter, interaction: {template: 'blank'}};
    expect(await controller.findCurrentStage('avatar', 'one', tile, world)).toMatchObject({
        key: 'done', revision: 1, message: 'This interaction is complete.'
    });
});

test('the repeatable Burrwood postcard still records each stamp for its quest', async () => {
    const postcard = require('../../tools/tiles/burrwood.json').actions.burrStamp;
    controller.localSequences.definitions.one.repair = postcard;
    world.pushToPlayer = jest.fn();
    for (const revision of [0, 1]) {
        const result = await controller.executeStage('avatar', 'one', tile, null, world, 'use', revision);
        expect(result).toMatchObject({readingTitle: postcard.name, message: postcard.stages[0].message});
    }
    expect(player.playerEventBroker.tileAction).toHaveBeenCalledTimes(2);
});

test.each(['burrOrder', 'burrStamp'])('only the avatar that opened %s receives its text on rejoin', async action => {
    const letter = require('../../tools/tiles/burrwood.json').actions[action];
    const sequences = controller.localSequences;
    sequences.definitions.one.repair = letter;
    const other = {...player, id: 2, nftId: 'other'};
    world.players[2] = other;
    world.pushToPlayer = jest.fn();
    const hydrate = async reader => {
        await sequences.loadPlayerStates('one', world, reader.nftId);
        const [recipient, message] = world.pushToPlayer.mock.calls.at(-1);
        expect(recipient).toBe(reader);
        return message.value;
    };
    expect(await hydrate(player)).not.toHaveProperty('reading');
    await controller.executeStage('avatar', 'one', tile, null, world, 'use', 0);
    const reading = {title: letter.name, text: letter.stages[0].message};
    expect(world.pushToPlayer.mock.calls.some(([, message]) => message.value.reading?.title === letter.name)).toBe(true);
    expect((await hydrate(player)).reading).toEqual(reading);
    expect(await hydrate(other)).not.toHaveProperty('reading');
    expect(player.playerEventBroker.tileAction).toHaveBeenCalledTimes(1);
});

test('only repaired mills award the third barrel’s gin, once even after a retry and rejoin', async () => {
    const barrel = require('../../tools/tiles/burrwood.json').actions.millGinBarrel;
    const gin = Types.getKindFromString('burrwood_gin');
    const quest = require('./quests/quests').hasCompletedQuest;
    world.pushToPlayer = jest.fn();
    controller.localSequences.definitions.one.repair = barrel;
    const open = () => controller.executeStage('avatar', 'one', tile, null, world, 'use', 0);
    expect((await open()).success).toBe(false);
    expect(quest).toHaveBeenCalledWith('BURR_MILL', cache.get('session'));
    expect(platform.readAsset('avatar').items[gin]).toBeUndefined();
    quest.mockReturnValueOnce(true).mockReturnValueOnce(true);
    const results = await Promise.all([open(), open()]);
    expect(results.filter(result => result.activity)).toHaveLength(1);
    expect(platform.readAsset('avatar').items[gin]).toBe(1);
    const saved = new Local({root, dataDir: path.join(root, 'data')});
    const runtime = new (require('./localtilesequences'))(cache, saved, {root, dao: {commitTileSequence: t => saved.commitTileSequence(t)}});
    runtime.definitions.one.repair = barrel;
    expect(await runtime.findCurrentStage('avatar', 'one', tile, world)).toMatchObject({
        key: 'done', waiting: true, readingTitle: barrel.name, message: barrel.stages[0].message
    });
    expect((await runtime.executeStage('avatar', 'one', tile, null, world, 'use', 0)).success).toBe(false);
    expect(saved.readAsset('avatar').items[gin]).toBe(1);
    expect(await runtime.findCurrentStage('other', 'one', tile, world)).toMatchObject({key: 'use', revision: 0});
});

test.each([
    ['starParcels', 'burrwood_starletter'],
    ['foldedTowels', 'burrwood_sockpin']
])('%s gives exactly one keepsake per character at its real location, including after a restart', async (action, name) => {
    const source = require('../../tools/tiles/burrwood.json');
    const {x, y} = source.placements.find(p => p.action === action);
    const spot = {gridX: x, gridY: y, action: 'forged'};
    const item = Types.getKindFromString(name);
    const collectables = require('./collectables');
    expect(collectables.isTransferable(item)).toBe(false);
    expect(collectables.isConsumable(item)).toBe(false);
    const runtime = store => new (require('./localtilesequences'))(cache, store, {
        dao: {commitTileSequence: transaction => store.commitTileSequence(transaction)}
    });
    let game = runtime(platform);
    world.pushToPlayer = jest.fn();
    const claim = () => game.executeStage(player.nftId, 'burrwood', spot, 'forged', world, 'use', 0);
    const read = () => game.findCurrentStage(player.nftId, 'burrwood', spot, world);
    cache.get('session').mapId = 'burrwood';
    expect((await claim()).success).toBe(false);
    Object.assign(player, {x, y});
    expect(await read()).toMatchObject({key: 'use', revision: 0});
    expect(platform.readAsset('avatar').items[item]).toBeUndefined();
    const claims = await Promise.all([claim(), claim()]);
    expect(claims.filter(result => result.reward).map(result => result.reward)).toEqual([{item: String(item), amount: 1}]);
    expect(cache.get('session').gameData.items[item]).toBe(1);
    const saved = new Local({root, dataDir: path.join(root, 'data')});
    game = runtime(saved);
    expect(await read()).toMatchObject({key: 'done', readingTitle: source.actions[action].name});
    expect((await claim()).success).toBe(false);
    expect(saved.readAsset('avatar').items[item]).toBe(1);

    player.nftId = 'second';
    cache.set('session', {nftId: 'second', mapId: 'burrwood', gameData: {items: {}}});
    saved.change(state => {saved.asset(state, 'second');});
    expect((await claim()).reward.item).toBe(String(item));
    expect(saved.readAsset('second').items[item]).toBe(1);
    expect(saved.readAsset('avatar').items[item]).toBe(1);
});

test('temporary characters with the same avatar keep separate one-time chest claims', async () => {
    const action = require('../../tools/tiles/burrwood.json').actions.foldedTowels;
    const item = Types.getKindFromString('burrwood_sockpin');
    controller.localSequences.definitions.one.repair = action;
    world.pushToPlayer = jest.fn();
    cache.get('session').f2p = true;
    const other = world.players[2] = {...player, id: 2, sessionId: 'other'};
    cache.set('other', {nftId: 'avatar', f2p: true, mapId: 'one', gameData: {items: {}}});
    const claim = actor => controller.executeStage('avatar', 'one', tile, null, world, 'use', 0, actor);
    const otherClaims = await Promise.all([claim(other), claim(other)]);
    expect(otherClaims.filter(result => result.reward)).toHaveLength(1);
    expect(cache.get('other').gameData.items[item]).toBe(1);
    expect(cache.get('session').gameData.items[item]).toBeUndefined();
    expect((await controller.findCurrentStage('avatar', 'one', tile, world, other)).key).toBe('done');
    expect((await claim(player)).reward.item).toBe(String(item));
    expect(cache.get('session').gameData.items[item]).toBe(1);
    expect(platform.readAsset('avatar').items[item]).toBeUndefined();
    expect(platform.state.tileSequences).toBeUndefined();
});

test('a saved playtester who took the gin before the barrels moved can still read the note', async () => {
    const barrel = require('../../tools/tiles/burrwood.json').actions.millGinBarrel;
    const {x, y, signature} = barrel.interaction.previousPlacement;
    const prior = {...barrel, initialTile: 2551};
    expect(require('./localtilebuilder').hash(require('../../shared/js/interactiontemplates').runtimeDefinition(prior))).toBe(signature);
    const key = platform.tileSequenceKey('one', x, y, signature, 'avatar');
    platform.change(state => {state.tileSequences = {[key]: {stage: null, revision: 1, tile: 0}};});
    controller.localSequences.definitions.one.repair = barrel;
    world.pushToPlayer = jest.fn();
    const read = nftId => controller.findCurrentStage(nftId, 'one', tile, world);
    expect(await read('avatar')).toMatchObject({key: 'done', readingTitle: barrel.name, message: barrel.stages[0].message});
    expect(await read('other')).toMatchObject({key: 'use', revision: 0});
    expect((await controller.executeStage('avatar', 'one', tile, null, world, 'use', 0)).success).toBe(false);
    expect(platform.readAsset('avatar').items[Types.getKindFromString('burrwood_gin')]).toBeUndefined();
});
