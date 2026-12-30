global.Types = {};

const {id, publicSubjects, questFor, villagePortraits, irisDialogue, activeBook} = require('./burrwood-bestiary');
const {nearby} = require('./photographs');
const {consume, progress} = require('./objectives');
const Types = require('../../../shared/js/gametypes');
const map = require('../../maps/world_server_burrwood.json');
const wildlife = require('../../../tools/quests/burrwood.json').quests.find(q => q.id === 'BURR_PHOTOS');
const spawn = (type, x, y) => ({type, x, y, width: 1, height: 1, nb: 1});

test('the field guide covers all public species and excludes the two Woodland Folk bosses', () => {
    const targets = publicSubjects(map).map(step => step.target);
    const species = new Set(map.roamingAreas.map(row => 'mob:' + row.type));
    for (const boss of ['mob:burrwood_velvetmatriarch', 'mob:burrwood_unsent']) {
        expect(species.delete(boss)).toBe(true);
    }
    expect(targets.sort()).toEqual([...species].sort());
    expect(targets).toContain('mob:burrwood_kilnking');
});

test('wallet gates exclude unique private enemies; public quest doors and replacements count', () => {
    const fixture = {width: 5, height: 3, collisions: [2, 7, 12], doors: [
        {x: 1, y: 1, tx: 3, ty: 1, tcollection: 'holders'}
    ], scenes: [{x: 0, y: 0, w: 5, h: 3, name: 'Caves'}], roamingAreas: [
        spawn('burrwood_fiddlefrond',0,1), spawn('burrwood_quartzback',3,1), spawn('burrwood_petal',0,0)
    ]};
    expect(publicSubjects(fixture,[0,1]).map(o=>o.id)).toEqual(['burrwood_fiddlefrond']);
    fixture.doors[0] = {x: 1, y: 1, tx: 3, ty: 1, tquest: 'BURR_STAMP'};
    fixture.roamingAreas[0].type = 'burrwood_rustmite';
    expect(publicSubjects(fixture,[0,1]).map(o=>o.id)).toEqual(['burrwood_quartzback','burrwood_rustmite']);
});

test('all books are offered initially; an existing wildlife book occupies the only active slot', () => {
    const {quest: sky} = require('./sky-in-pieces');
    const {quest: moments} = require('./a-quiet-second');
    const guide = questFor(map), residents = villagePortraits(map,wildlife), tree = irisDialogue([wildlife,guide,residents,sky,moments]);
    expect(tree.nodes.hello.options.map(o=>o.goto)).toEqual(['BURR_PHOTOS',id,'BURR_PORTRAITS',sky.id,moments.id]);
    expect(activeBook({quests: {IN_PROGRESS: [{questKey: moments.id}]}})).toBe(true);
    expect(tree.nodes[moments.id + '_return'].text).toBe(moments.endText);
    expect(activeBook({quests: {IN_PROGRESS: [{questKey: sky.id}]}})).toBe(true);
    expect(tree.nodes[sky.id + '_return'].text).toBe(sky.endText);
    expect(tree.nodes[id + '_return'].text).toContain('empty frame');
    expect(tree.nodes[id].options[0].conditions).toContainEqual({if_not:'iris_book_active'});
    expect(wildlife.objectives).toHaveLength(16);
    expect(residents.objectives).toHaveLength(44);
    expect(residents.objectives.map(o => o.photoName)).toEqual(expect.arrayContaining(['Fernwick', 'Peat', 'Clove']));
    expect(residents.objectives.some(o => o.photoName === 'Petal')).toBe(false);
    expect(activeBook({quests:{IN_PROGRESS:[{questKey:'BURR_PHOTOS'}]}})).toBe(true);
    expect(activeBook({quests:{FINISHED:[{questKey:'BURR_PHOTOS'}]}})).toBe(false);
});

test('camera credits living nearby mobs and only couples a resident with the current avatar', () => {
    const resident = Types.getKindFromString('burrwood_iris');
    const rust = Types.getKindFromString('burrwood_rustmite');
    const player = {id: 42, x: 9, y: 9, server: {id:'world_burrwood',npcs:{11:{kind:resident,x:10,y:10}},mobs:{
        8:{kind:rust,x:10,y:10,hitPoints:1},9:{kind:rust,x:41,y:40,hitPoints:1},10:{kind:rust,x:10,y:10,hitPoints:0}
    }}};
    expect([...nearby(player,new Set(['11','8','99'])).keys()]).toEqual(['npc:'+resident,'mob:burrwood_rustmite']);
    expect([...nearby(player,new Set(['11','42','9','10'])).keys()]).toEqual(['npc:'+resident,'portrait:'+resident]);
});

test('photo progress round-trips independently through the same saved choices store', async () => {
    const guide = questFor(map), saved = [];
    const target = guide.objectives[0].target;
    const playerCache = {nftId:'local-test',gameData:{choices:[]}};
    const event = {eventType:'PHOTO_TAKEN',playerCache,data:{photoTargets:new Set([target])}};
    const registerChoice = async (id, flag) => { saved.push(flag); return true; };
    await consume(guide,event,{registerChoice});
    await consume(guide,event,{registerChoice});
    const reload = JSON.parse(JSON.stringify({choices:saved}));
    expect(saved).toHaveLength(1);
    expect(progress(reload,guide).filter(o=>o.done)).toHaveLength(1);
    expect(progress(reload,wildlife).filter(o=>o.done)).toHaveLength(0);
});

test('pause and resume survive reloading authoritative rows and leave credited photos alone', async () => {
    const b = require('./burrwood-bestiary'), key = 'quest-progress:BURR_PHOTOS:petal:1';
    const cache = new Map([['s',{nftId:'avatar',mapId:'burrwood',gameData:{choices:[key],quests:{IN_PROGRESS:[{questKey:'BURR_PHOTOS'}]}}}]]);
    const persist = async () => ({success:true});
    expect(await b.setBookPaused(cache,'s','BURR_PHOTOS',true,persist)).toBe(true);
    const readFresh = () => ({choices:[...cache.get('s').gameData.choices],quests:{IN_PROGRESS:[{questKey:'BURR_PHOTOS'}]}});
    let fresh = readFresh(); b.applyBookChoices(fresh);
    expect(b.paused(fresh,'BURR_PHOTOS')).toBe(true);
    expect(activeBook(fresh)).toBe(false);
    expect(progress(fresh,wildlife).find(o=>o.id==='petal').done).toBe(true);
    expect(await b.setBookPaused(cache,'s','BURR_PHOTOS',false,persist)).toBe(true);
    fresh = readFresh(); b.applyBookChoices(fresh);
    expect(activeBook(fresh)).toBe(true);
    expect(progress(fresh,wildlife).find(o=>o.id==='petal').done).toBe(true);
    expect(await b.setBookPaused(cache,'s','BURR_PHOTOS',true,async()=>false)).toBe(false);
    expect(activeBook(cache.get('s').gameData)).toBe(true);
});
