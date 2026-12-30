global.Types = {};
global.quests = [];
jest.mock('../dao', () => ({registerChoice: jest.fn(async () => ({success:true})), setQuestStatus: jest.fn(), updateResourceBalance: jest.fn()}));
jest.mock('../worldclock', () => ({now: jest.fn()}));
jest.mock('../formulas', () => ({level: () => 1}));
jest.mock('../looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {}}));
jest.mock('../message', () => ({}));

const {scenes} = require('../../../client/js/burrwood-moments-worker');
const {duration} = require('../../../client/js/worldtime-worker');
const map = require('../../maps/world_server_burrwood.json');
const {quest, createScene} = require('./a-quiet-second');
const {definitions} = require('../worlddefinitions');
const registry = require('./quests');
const {PlayerEventBroker} = require('./playereventbroker');
const {record} = require('./photographs');
const {setBookPaused} = require('./burrwood-bestiary');
const clock = require('../worldclock');
const dao = require('../dao');

definitions.register('burrwood', {id: quest.photoScene, createScene, quests: [quest]});
const minute = duration/1440;
const watches = {stag:390, iris:510, doe:1050, koi:500, hollow:60};
function setup() {
    const sessionId = 'guest';
    const session = {nftId:'guest', mapId:'burrwood', gameData:{quests:{}, items:{}, choices:[]}};
    const cache = new Map([[sessionId,session]]);
    const world = {id:'world_burrwood', server:{cache}, npcs:{}, map:{
        getSceneAt: (x,y)=>map.scenes.find(s=>x>=s.x && y>=s.y && x<s.x+s.w && y<s.y+s.h)
    }};
    world.scenes = definitions.create(world);
    const player = {sessionId, id:19, server:world, send:jest.fn(), handleCompletedQuests:jest.fn()};
    player.playerEventBroker = new PlayerEventBroker(player);
    player.playerEventBroker.setPlayer(player);
    expect(registry.newQuest(cache,sessionId,quest.id)).toBe(quest.startText);
    async function shoot(ids,shot=1) {
        player.send.mockClear();
        await record(player,shot,ids);
        return player.send.mock.calls.at(-1)?.[0][2];
    }
    const move = ({id,x,y})=>{
        clock.now.mockReturnValue((watches[id] ?? 720)*minute);
        Object.assign(player,{x,y});
    };
    return {player,world,cache,move,shoot,packet:()=>world.scenes.packet(player)};
}

beforeEach(()=>jest.clearAllMocks());

test('nine photographs in reverse order survive reloading and pay once on return to Iris', async ()=>{
    const {world,move,shoot,cache,packet} = setup();
    expect(scenes).toHaveLength(9);
    expect(packet()).toMatchObject({moments:{active:true,done:[]},rendererExtensions:[
        {id:'burrwood-moments',script:'burrwood-moments-renderer-worker.js',data:{done:[]}}
    ]});
    expect(registry.completeQuest(cache,'guest',quest.id)).toBe(false);
    for (const [i,site] of [...scenes].reverse().entries()) {
        expect(world.map.getSceneAt(site.x,site.y).id).toBe(site.scene);
        move(site);
        const result = await shoot(['moment:'+site.id,'19']);
        expect(result).toMatchObject({scene:true,added:[site.photoName],done:i+1,total:9});
        expect(result.returnHint).toBe(i===8 ? quest.returnHint : undefined);
        cache.set('guest',structuredClone(cache.get('guest')));
        expect(packet().moments.done).toContain(site.id);
        expect(packet().rendererExtensions[0].data.done).toEqual(packet().moments.done);
    }
    expect(await shoot(['moment:stag'])).toMatchObject({duplicate:true,added:[]});
    expect(dao.registerChoice).toHaveBeenCalledTimes(9);
    expect(registry.readyToReport(quest.id,cache.get('guest'))).toBe(true);
    expect(dao.updateResourceBalance).not.toHaveBeenCalled();
    expect(registry.completeQuest(cache,'guest',quest.id)).toBe(quest.endText);
    expect(registry.completeQuest(cache,'guest',quest.id)).toBe(false);
    expect(dao.updateResourceBalance).toHaveBeenCalledTimes(1);
    expect(dao.updateResourceBalance).toHaveBeenCalledWith('guest',1800000037,2);
    expect(packet().moments).toBeUndefined();
});

test('one known token per shot, on the right map and within the watch area, using server shutter time', async ()=>{
    const {move,shoot,player,cache} = setup();
    const stag = scenes.find(s=>s.id==='stag');
    move(stag);
    const snap = ()=>shoot(['moment:stag']);
    expect(await shoot(['prepare:stag:1'],0)).toBeUndefined();
    expect(await shoot(['moment:stag'],0)).toBeUndefined();
    expect(await shoot(['moment:'+'x'.repeat(25)])).toBeUndefined();
    expect(await shoot(Array(65).fill('moment:stag'))).toBeUndefined();
    expect((await shoot(['moment:stag','moment:bogus'])).added).toEqual([]);
    expect((await shoot(['moment:stag','moment:dive'])).added).toEqual([]);
    cache.get('guest').mapId = 'main';
    expect(await snap()).toBeUndefined();
    cache.get('guest').mapId = 'burrwood';
    player.x = stag.x+11;
    expect((await snap()).added).toEqual([]);
    player.x = stag.x;
    player.y = stag.y+9;
    expect((await snap()).added).toEqual([]);
    move(scenes.find(s=>s.id==='ducks'));
    player.x = 110; // Across the boundary with Sundew Mere, still within ten tiles.
    expect((await shoot(['moment:ducks'])).added).toEqual([]);
    move(scenes.find(s=>s.id==='hollow'));
    clock.now.mockReturnValue(1200*minute); // Night, but the fireflies are sheltering from snow.
    expect((await shoot(['moment:hollow'])).added).toEqual([]);
    move(stag);
    clock.now.mockReturnValue(400*minute+351);
    expect(await snap()).toMatchObject({message:stag.label,added:[]});
    expect(dao.registerChoice).not.toHaveBeenCalled();
    clock.now.mockReturnValue(400*minute+260);
    expect((await snap()).added).toEqual([stag.photoName]);
});

test('pausing removes the camera scene and keeps earlier credits on resume', async ()=>{
    const {move,shoot,packet,cache} = setup();
    move(scenes[0]);
    await shoot(['moment:'+scenes[0].id]);
    const pause = state=>setBookPaused(cache,'guest',quest.id,state,dao.registerChoice);
    expect(await pause(true)).toBe(true);
    expect(packet().moments).toBeUndefined();
    expect(packet().rendererExtensions).toEqual([]);
    move(scenes[1]);
    expect(await shoot(['moment:'+scenes[1].id])).toBeUndefined();
    expect(await pause(false)).toBe(true);
    expect(packet().moments.done).toEqual([scenes[0].id]);
});

test.each([[41,387],[47,394],[55,389]])('all three Siphon pools count for the same page from %i,%i', async (x,y)=>{
    const {move,shoot} = setup();
    move({id:'deep',x,y});
    expect((await shoot(['moment:deep'])).added).toEqual(['Under the mountain']);
});
