// Run in Node's normal CommonJS loader, as the server's legacy entities share globals.
process.env.GAMESERVER_NAME = 'beach-test';
process.env.NODE_ENV = 'test';
delete process.env.DISCORD_TOKEN;
const {test} = require('node:test');
const assert = require('node:assert/strict');
const WorldServer = require('../js/worldserver');
const PlayerModel = require('../js/player');
const MobModel = require('../js/mob');
const MapModel = require('../js/map');
const BeachWaves = require('../js/beachwaves');
const settingsFor = require('../world-definitions/beach-waves');
const Types = require('../../shared/js/gametypes');
const mapData = require('../maps/world_server_main.json');
const config=settingsFor(mapData.survivalArena);
const T = Types.Messages;

function fixture() {
    let now = 0;
    const server = {worldsMap:{}, cache:new Map()};
    const world = server.worldsMap.main = new WorldServer('world_main',20,server);
    world.map = Object.create(MapModel.prototype);
    world.map.initMap(mapData);
    world.map.generateCollisionGrid();
    world.initZoneGroups();
    const beach = world.beachWaves = new BeachWaves(world,config,()=>now);
    function player(id) {
        const packets=[];
        const socket = {id,send:packet=>packets.push(packet),sendUTF8(){},listen(){},onClose(){}};
        const p = new PlayerModel(socket,world);
        Object.assign(p,{name:'Crew '+id,nftId:'local-'+id,walletId:'wallet-'+id,hasEnteredGame:true,
            armor:Types.Entities.CLOTHARMOR,weapon:Types.Entities.SWORD1,level:1,playerClassModifiers:{moveSpeed:1,meleeDamageDealt:1,hate:1,attackRate:1,xp:1},hitPoints:50, packets});
        p.startFlowPolling=()=>{};
        p.resetTimeout=()=>{};
        p.setPosition(config.sign.x, config.sign.y+1);
        world.addPlayer(p);
        p.onBroadcast((msg,ignore)=>world.pushToAdjacentGroups(p.group,msg,ignore?p.id:null));
        return p;
    }
    function advance(ms) {now+=ms;}
    function tick(ms=600) {advance(ms);beach.tick();}
    return {world,beach,player,tick,advance,now:()=>now};
}

const cmd = (p,action,x=0,y=0) => p.handleMessage([T.BEACH_WAVES,action,x,y]);
const status = p => p.packets.filter(packet=>packet[0]===T.BEACH_WAVES).map(packet=>packet[1]);

test('every battle tile lies in the Graveyard scene, on walkable terrain clear of fishing, loot and ordinary encounters',()=>{
    const {world} = fixture();
    const client = require('../../client/maps/world_client_main.json');
    const scene=mapData.scenes.find(s=>s.name==='Graveyard'), a=config.area;
    assert.equal(world.beachWaves.sign.kind,Types.Entities.VILLAGESIGN1);
    assert.equal(world.beachWaves.sign.behaviorState.interactionLabel,'Read sign');
    assert(world.isValidPosition(config.sign.x,config.sign.y));assert.equal(a.width*a.height,80);
    for(let y=a.y;y<a.y+a.height;y++) for(let x=a.x;x<a.x+a.width;x++) {
        const i=y*client.width+x;
        assert(x>=scene.x && x<scene.x+scene.w && y>=scene.y && y<scene.y+scene.h);
        assert(world.isValidPosition(x,y));
        // spawnStaticEntities places each exported entity one tile east.
        assert.equal(mapData.staticEntities[i],undefined);
        assert.equal(client.fishingTiles[i],undefined);
        assert(!mapData.roamingAreas.some(r=>x>=r.x && x<r.x+r.width && y>=r.y && y<r.y+r.height));
    }
});

test('the graveyard offers a full thirty seconds after the approach',async()=>{
    const {player,tick,now}=fixture(), p=player(1);
    await cmd(p,'solo');
    assert.equal(p.beachRun.deadline,null);
    tick(config.pauseMs);
    assert.equal(p.beachRun.deadline-now(),30000);
    await cmd(p,'leave');
});

async function playSolo(p,tick,limit) {
    const run=p.beachRun;
    const counts=[], lanes=[], elites=[];
    const packs=Array.from({length:limit},()=>new Map());
    let nextStep=0;
    for(let time=0;time<500000 && p.beachRun && run.wave<=limit;time+=100) {
        tick(100);
        if (!p.beachRun || run.wave>limit) break;
        if(run.phase==='wave' && counts.length<run.wave) {
            counts.push(run.count); lanes.push(run.spec.lanes.length); elites.push(run.eliteCount);
        }
        const member=run.members.get(p), mobs=[...run.mobs.values()];
        for(const mob of mobs) packs[run.wave-1].set(mob.id,mob);
        assert.equal(new Set(mobs.map(m=>m.x+','+m.y)).size,mobs.length);
        const distance=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
        const pressure=tile=>mobs.reduce((sum,mob)=>sum+mob.attackDamage/(1+distance(tile,mob))**2,0);
        const adjacent=mobs.filter(mob=>distance(member,mob)<=1)
            .sort((a,b)=>a.hitPoints-b.hitPoints || b.attackDamage-a.attackDamage);
        if(adjacent.length) await p.handleMessage([T.HIT,adjacent[0].id]);
        if(adjacent.length>=2 && time>=nextStep && p.beachRun) {
            const escape=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]].map(([dx,dy])=>({x:member.x+dx,y:member.y+dy}))
                .filter(tile=>run.inside(tile.x,tile.y) && mobs.every(mob=>distance(tile,mob)>0))
                .sort((a,b)=>pressure(a)-pressure(b))[0];
            if(escape) {await cmd(p,'step',escape.x,escape.y);nextStep=time+220;}
        }
    }
    return {counts,lanes,elites,packs};
}

test('solo clears ten configured waves, including elites and finale, then restores the public player without loot or XP',async()=>{
    const {world,beach,player,tick}=fixture(), p=player(1), bystander=player(2);
    const regular = new MobModel(world.nextMobId(),Types.Entities.CRAB,p.x+1,p.y);
    world.addMob(regular);
    const oldHP=regular.hitPoints;
    await cmd(p,'solo');
    assert(p.beachRun);
    const run=p.beachRun;
    const {counts,lanes,elites,packs}=await playSolo(p,tick,10);
    assert.deepEqual(packs.map(pack=>pack.size),[5,7,8,9,10,12,13,14,16,18]);
    assert.deepEqual(new Set([...packs.at(-1).values()].map(mob=>mob.kind)),
        new Set(['GOBLIN','RAT','SNAKE','SKELETON','OGRE'].map(type=>Types.Entities[type])));
    assert.equal(status(p).at(-1).phase,'won',JSON.stringify(status(p).slice(-4)));
    assert.equal(status(p).at(-1).best,10);
    assert.equal(counts.length,10);
    assert(counts.at(-1)>counts[0] && lanes.at(-1)>lanes[0] && elites.at(-1)>elites[0]);
    assert.equal(world.getEntityById(p.id),p);
    assert.equal(regular.hitPoints,oldHP);
    assert.equal(p.hitPoints,50);
    assert.equal(p.accumulatedExperience,0);
    assert.deepEqual(world.items,{});
    assert.equal(beach.runs.size,0); assert.equal(beach.detached.size,0); assert.equal(run.mobs.size,0);
    assert.equal(status(bystander).length,0);
});

test('two concurrent runs isolate targets and messages; a disconnect fixes the roster and a wipe restores public state',async()=>{
    const {world,beach,player,tick}=fixture(), [a,b,c,d]=[1,2,3,4].map(player);
    await cmd(a,'join'); await cmd(b,'join'); await cmd(b,'start');
    assert.equal(beach.runs.size,0);
    await cmd(a,'start'); await cmd(c,'solo');
    const run=a.beachRun;
    assert.equal(b.beachRun,run);
    assert.notEqual(c.beachRun,run);
    await cmd(d,'join'); await cmd(d,'start');
    assert.equal(run.size,2); assert(!run.members.has(d));
    tick(5000);
    const crab=[...run.mobs.values()][0], other=[...c.beachRun.mobs.values()][0];
    assert.equal(world.getEntityById(a.id),undefined);
    assert.equal(world.getEntityById(crab.id),undefined);
    assert.equal(world.groups[d.group].entities[a.id],undefined);
    assert(!d.packets.some(packet=>packet[0]===T.SPAWN && packet[1]===crab.id));
    assert(!c.packets.some(packet=>packet[0]===T.SPAWN && packet[1]===crab.id));
    await a.handleMessage([T.HIT,other.id]); await d.handleMessage([T.HIT,crab.id]);
    assert.equal(crab.hitPoints,crab.maxHitPoints); assert.equal(other.hitPoints,other.maxHitPoints);
    const before={...run.members.get(a)};
    await cmd(a,'step',0,0); assert.deepEqual(run.members.get(a),before);
    b.handleDisconnect();
    assert.equal(run.members.size,1); assert.equal(run.size,2);
    assert.equal(beach.detached.has(b.id),false);
    await cmd(d,'join'); assert(!run.members.has(d));
    run.members.get(a).hp=2; // The remaining crew member can fall before the wave expires.
    for(let i=0;i<250 && a.beachRun;i++) tick();
    assert.equal(status(a).at(-1).phase,'lost'); assert.equal(status(a).at(-1).reason,'defeated');
    assert.equal(a.hitPoints,50); assert.equal(world.players[a.id],a);
    await cmd(d,'leave'); assert.equal(status(d).at(-1).phase,'closed');
    if(c.beachRun) await cmd(c,'leave');
    assert.equal(beach.runs.size,0); assert.equal(beach.detached.size,0);
});

test('four slots, host promotion, downed input and abandonment',async()=>{
    const {beach,player,tick}=fixture(), [a,b,c,d,e]=[1,2,3,4,5].map(player);
    for(const p of [a,b,c,d,e]) await cmd(p,'join');
    assert.equal(status(e).at(-1).phase,'full');
    await cmd(a,'leave'); await cmd(e,'join');
    await cmd(b,'start'); const run=b.beachRun;
    assert.equal(run.size,4);
    for (const member of run.members.values()) member.hp=4;
    for(let i=0;i<300 && [...run.members.values()].every(m=>m.hp);i++) tick();
    const fallen=[...run.members.entries()].find(([,m])=>!m.hp);
    assert(fallen && run.members.size===4);
    const [p,m]=fallen, pos={...m};
    await cmd(p,'step',m.x+1,m.y); await cmd(p,'strike'); assert.deepEqual(m,pos);
    for(const member of [...run.members.keys()]) await cmd(member,'leave');
    assert.equal(beach.runs.size,0);assert.equal(run.mobs.size,0);
});

test('the enemy species deliver their nameplate level, HP and melee damage to a private crew',async()=>{
    const ranks=[[1,'GOBLIN',2,4,2],[2,'RAT',3,4,1],[3,'SNAKE',5,4,3],[5,'SKELETON',8,8,3],[10,'OGRE',12,12,4]];
    for (const [wave,type,level,hp,damage] of ranks) {
        const {world,player,tick}=fixture(), [a,b,watch]=[1,2,3].map(player);
        await cmd(a,'join'); await cmd(b,'join'); await cmd(a,'start');
        const run=a.beachRun;
        if (wave>1) {run.wave=wave-1;run.pause();}
        tick(config.pauseMs);
        const crab=[...run.mobs.values()][0], member=run.members.get(a);
        const spawn=b.packets.find(packet=>packet[0]===T.SPAWN && packet[1]===crab.id);
        assert.equal(spawn[6],level);
        const base=config.waves[wave-1].pack.length;
        assert.equal(run.count,base+Math.ceil(base*.75));
        assert.equal(crab.kind,Types.Entities[type]);
        assert.equal(run.pollingInfo().characterInfo[crab.id].maxHitPoints,hp);
        // Observe a single crab's normal pinch and the regular four-damage player strikes.
        run.pending=0;
        for(const id of run.mobs.keys()) if(id!==crab.id) run.mobs.delete(id);
        crab.setPosition(member.x-1,member.y);
        tick(config.swingMs);
        assert.equal(member.hp,config.playerHp-damage);
        assert.equal(status(a).find(s=>s.phase==='hurt').damage,damage);
        assert(!status(b).some(s=>s.phase==='hurt'));
        assert.equal(run.members.get(b).hp,config.playerHp);
        assert.equal(world.getEntityById(crab.id),undefined);
        assert(!watch.packets.some(packet=>packet[0]===T.SPAWN && packet[1]===crab.id));
        for(let hits=1;hits<=hp/4;hits++) {
            await a.handleMessage([T.HIT,crab.id]);
            assert.equal(crab.hitPoints,hp-4*hits);
            const cue=status(a).filter(s=>s.phase==='hit').at(-1);
            assert.deepEqual([cue.kind,cue.hp,cue.damage],[crab.kind,crab.hitPoints,4]);
            assert(!status(b).some(s=>s.phase==='hit'));
            if(crab.hitPoints) tick(config.moveMs);
        }
        assert(!run.mobs.has(crab.id));
        if(a.beachRun) await cmd(a,'leave');
        if(b.beachRun) await cmd(b,'leave');
    }
});

async function lastCrab() {
    const state=fixture(), a=state.player(1), watch=state.player(2);
    await cmd(a,'solo');
    const run=a.beachRun;
    assert.equal(status(a).at(-1).timeLeftMs,null);
    assert.equal(status(a).at(-1).startsInMs,config.pauseMs);
    state.tick(config.pauseMs);
    assert.equal(status(a).at(-1).timeLeftMs,config.waveTimeMs);
    for(let i=0;i<40 && (run.pending || run.mobs.size!==1);i++) {
        await cmd(a,'strike');
        state.tick(config.moveMs);
    }
    assert.equal(run.pending,0);
    assert.equal(run.mobs.size,1);
    const crab=[...run.mobs.values()][0],member=run.members.get(a);
    crab.setPosition(member.x-1,member.y);
    return {...state,a,watch,run,crab,left:run.deadline-state.now()};
}

test('the last wave mob can fall one millisecond before expiry; the next warning has no timer and the next wave gets its full time',async()=>{
    const {a,run,crab,advance,tick,left}=await lastCrab();
    advance(left-1);
    await a.handleMessage([T.HIT,crab.id]);
    assert.equal(run.wave,2); assert.equal(run.phase,'warning');
    assert.equal(status(a).at(-1).timeLeftMs,null);
    assert.equal(status(a).at(-1).startsInMs,config.pauseMs);
    tick(1);
    assert.equal(a.beachRun,run); assert.equal(run.phase,'warning');
    tick(config.pauseMs-1);
    assert.equal(run.phase,'wave'); assert.equal(status(a).at(-1).timeLeftMs,config.waveTimeMs);
    await cmd(a,'leave');
});

test('expiry wins over a last hit at or after the deadline even between ticks; an idle wave ends the same way',async()=>{
    for(const delay of [0,1,null]) {
        const {beach,world,a,watch,crab,run,advance,tick,left}=await lastCrab();
        advance(left);
        if(delay===null) tick(0);
        else {advance(delay);await a.handleMessage([T.HIT,crab.id]);}
        const result=status(a).at(-1);
        assert.deepEqual([result.phase,result.reason,result.cleared],['lost','timeout',0]);
        assert.equal(crab.hitPoints,4);
        assert.equal(run.deadline,null); assert.equal(run.mobs.size,0); assert.equal(run.members.size,0);
        assert.equal(beach.runs.size,0); assert.equal(beach.detached.size,0);
        assert.equal(world.players[a.id],a); assert.equal(a.hitPoints,50);
        tick(config.waveTimeMs); assert.equal(status(a).filter(s=>s.phase==='lost').length,1);
        assert.equal(status(watch).length,0);
    }
});

test('walking diagonally off the fight keeps the player on their tile through timeout and the public handoff',async()=>{
    const {world,player,tick}=fixture(), p=player(1), watcher=player(2);
    await cmd(p,'solo');
    const run=p.beachRun, member=run.members.get(p);
    // Opening another local client refreshes scene definitions with new objects.
    world.map.scenes=world.map.scenes.map(scene=>({...scene}));
    for(const [x,y] of [[60,134],[61,133],[62,133],[63,133],[64,133],[65,133]]) {
        tick(180);
        await cmd(p,'step',x,y);
        assert.deepEqual([member.x,member.y],[x,y]);
    }
    const teleports=p.packets.filter(msg=>msg[0]===T.TELEPORT);
    assert.equal(teleports.length,1); // The only teleport is the initial placement.
    assert.equal(status(p).at(-1).away,true);
    tick(config.pauseMs);
    const mob=[...run.mobs.values()][0];
    mob.setPosition(64,133);
    await p.handleMessage([T.HIT,mob.id]);
    assert.equal(mob.hitPoints,mob.maxHitPoints);
    tick(config.swingMs);
    assert.equal(member.hp,config.playerHp);
    assert.equal(world.players[p.id],p);
    assert.equal(p.returnToWaves,run);
    tick(config.waveTimeMs);
    assert.equal(status(p).at(-1).reason,'timeout');
    assert.equal(status(p).at(-1).away,true);
    assert.equal(world.players[p.id],p);
    assert.deepEqual([p.x,p.y],[65,133]);
    assert.equal(p.packets.filter(msg=>msg[0]===T.TELEPORT).length,1);
    assert.equal(status(watcher).length,0);
});

test('a fast avatar can sustain its ordinary walk speed without position corrections',async()=>{
    const {player,advance}=fixture(), p=player(1);
    p.level=300;
    const tileDuration = p.getMoveSpeed();
    await cmd(p,'solo');
    for(let i=0;i<24;i++) {
        advance(tileDuration);
        await cmd(p,'step',i%2?59:60,135);
    }
    assert.equal(p.packets.filter(msg=>msg[0]===T.TELEPORT).length,1);
    await cmd(p,'leave');
});

test('returning to the fight restores eligibility and a crew member away at victory gets no win',async()=>{
    const {player,tick}=fixture(), a=player(1), b=player(2);
    await cmd(a,'join');await cmd(b,'join');await cmd(a,'start');
    const run=a.beachRun;
    for(const x of [61,62,63,64,65,64,65]) {
        tick(180);await cmd(b,'step',x,135);
        if(x>=64) {
            assert.equal(status(b).at(-1).away,x===65);
            assert.equal(status(a).at(-1).standing,x===65?1:2);
        }
    }
    run.wave=10;run.finish(true);
    assert.equal(status(a).at(-1).phase,'won');
    assert.equal(status(b).at(-1).phase,'left');
    assert.equal(status(b).at(-1).best,9);
});

test('public mobs outside the corners stay visible as they move and never count towards a clear',async()=>{
    const {world,player,tick}=fixture(), p=player(1), bystander=player(2);
    const mob=new MobModel(world.nextMobId(),Types.Entities.CRAB,65,135);
    world.addMob(mob);
    await cmd(p,'solo');
    const run=p.beachRun;
    assert(p.packets.find(msg=>msg[0]===T.LIST).includes(mob.id));
    assert.deepEqual(status(p).find(s=>s.phase==='scenery').ids,[mob.id]);
    mob.setPosition(66,135);tick(600);
    assert(p.packets.some(msg=>msg[0]===T.MOVE && msg[1]===mob.id && msg[2]===66));
    mob.setPosition(64,135);tick(600);
    assert(p.packets.some(msg=>msg[0]===T.DESTROY && msg[1]===mob.id));
    assert.equal(world.getEntityById(mob.id),mob);
    mob.setPosition(65,135);tick(600);
    assert(p.packets.filter(msg=>msg[0]===T.SPAWN && msg[1]===mob.id).length===2);
    tick(config.pauseMs);
    await p.handleMessage([T.HIT,mob.id]);
    assert.equal(mob.hitPoints,mob.maxHitPoints);
    assert.equal(run.wave,1);
    for(let i=0;i<50 && run.wave===1;i++){await cmd(p,'strike');tick(config.moveMs);}
    assert.equal(run.wave,2);
    assert.equal(world.getEntityById(mob.id),mob);
    assert.equal(status(bystander).length,0);
    await cmd(p,'leave');
});

test('a participant can kill a regular mob outside, return to their private wave and keep the original deadline',async()=>{
    const {world,player,tick}=fixture(), p=player(1), other=player(2);
    await cmd(p,'solo');tick(config.pauseMs);
    const run=p.beachRun, deadline=run.deadline;
    for(let x=60;x<=65;x++){tick(150);await cmd(p,'step',x,135);}
    assert.equal(p.beachRun,null);assert.equal(p.returnToWaves,run);
    tick(150);await cmd(p,'step',66,135);assert.deepEqual([p.x,p.y],[66,135]);
    const ordinary=new MobModel(world.nextMobId(),Types.Entities.GOBLIN,67,135);
    ordinary.resetHitPoints(1);world.addMob(ordinary);
    p.level=50;
    // Keep platform services out of the fixture. The real HIT, damage, death and drop handlers run.
    p.playerEventBroker.killMobEvent=async()=>{};
    const count=run.pending+run.mobs.size;
    await p.handleMessage([T.ATTACK,ordinary.id]);
    await p.handleMessage([T.HIT,ordinary.id]);
    assert.equal(world.getEntityById(ordinary.id),undefined);
    assert.equal(run.pending+run.mobs.size,count);assert.equal(run.deadline,deadline);
    const privateMob=[...run.mobs.values()][0];
    await p.handleMessage([T.HIT,privateMob.id]);assert.equal(privateMob.hitPoints,privateMob.maxHitPoints);
    tick(150);await cmd(p,'step',65,135);
    p.pendingMessages=2;
    tick(150);await cmd(p,'step',64,135);
    assert.equal(p.beachRun,null);
    tick(600);assert.equal(p.beachRun,null);
    p.pendingMessages=0;
    tick(600);
    assert.equal(p.beachRun,run);assert.equal(p.returnToWaves,null);
    assert.equal(world.players[p.id],undefined);assert.equal(world.players[other.id],other);
    assert.equal(run.deadline,deadline);
    await cmd(p,'leave');
});

test('Endless cycles beyond ten with new approaches, larger packs and a separate record',async()=>{
    const {beach,player,tick,world}=fixture(), p=player(1);
    beach.introduce(p);
    const beacon=status(p).at(-1);
    assert.deepEqual(beacon.area.laneTiles,config.lanes);
    assert.equal(beacon.waveSeconds,30);
    await cmd(p,'soloEndless');
    const run=p.beachRun;
    const {counts,packs}=await playSolo(p,tick,11);
    assert.equal(run.wave,12);
    const warnings=status(p).filter(s=>s.phase==='warning');
    assert(warnings.every(s=>s.total===null && s.mode==='endless'));
    assert.equal(warnings[0].title,warnings[5].title);
    assert.notDeepEqual(warnings[0].lanes,warnings[5].lanes);
    assert(counts[10]>counts[5] && counts[5]>counts[0]);
    assert([...packs[4].values()].some(m=>m.kind===Types.Entities.OGRE));
    assert(status(p).some(s=>s.wave===5 && s.elites<warnings[4].elites && s.remaining>0));
    await cmd(p,'leave');
    const score=status(p).at(-1);
    assert.equal(score.best,11);
    assert.equal(score.defeated,counts.reduce((sum,n)=>sum+n,0));
    assert.equal(world.players[p.id],p);
    assert.equal(beach.detached.size,0);

    p.setPosition(config.sign.x,config.sign.y+1);
    await cmd(p,'solo');
    await cmd(p,'leave');
    assert.equal(status(p).at(-1).best,0);
    p.setPosition(config.sign.x,config.sign.y+1);
    await cmd(p,'soloEndless');
    tick(config.pauseMs);
    tick(config.waveTimeMs);
    assert.equal(status(p).at(-1).reason,'timeout');
    assert.equal(status(p).at(-1).best,11);
});

test('each mode has its own crew, host and start authority, with no double registration',async()=>{
    const {player,beach}=fixture(), [a,b,c,d]=[1,2,3,4].map(player);
    await cmd(a,'joinEndless');await cmd(b,'join');
    await cmd(a,'join');await cmd(a,'solo');
    await cmd(b,'start');
    assert.equal(beach.runs.size,0);
    await cmd(c,'joinEndless');await cmd(d,'join');
    await cmd(c,'start');
    assert.equal(beach.runs.size,0);
    await cmd(a,'start');await cmd(b,'start');
    assert.equal(a.beachRun,c.beachRun);
    assert.equal(status(c).at(-1).mode,'endless');
    assert.equal(b.beachRun,d.beachRun);
    assert.equal(status(d).at(-1).mode,'classic');
    assert.notEqual(a.beachRun,b.beachRun);
    for(const p of [a,b,c,d]) await cmd(p,'leave');
    assert.equal(beach.runs.size,0);
});

test('a survivor clearing a wave revives a fallen teammate on their private tile',async()=>{
    const {player,tick,world}=fixture(), [a,b,watch]=[1,2,3].map(player);
    await cmd(a,'join');await cmd(b,'join');await cmd(a,'start');
    const run=a.beachRun, down=run.members.get(a), survivor=run.members.get(b);
    down.hp=1;
    tick(config.pauseMs);
    const [attacker]=run.mobs.values();
    run.pending=0;
    for(const id of run.mobs.keys()) if(id!==attacker.id) run.mobs.delete(id);
    attacker.setPosition(down.x-1,down.y);
    tick(config.swingMs);
    assert.equal(down.hp,0);
    assert.equal(status(b).at(-1).standing,1);
    const before=b.packets.length;
    attacker.setPosition(survivor.x+1,survivor.y);
    await cmd(b,'strike');
    for (const player of [a,b]) {
        const swings=status(player).filter(s=>s.phase==='swing').map(s=>[s.attacker,s.target]);
        assert.deepEqual(swings,[[attacker.id,a.id],[b.id,attacker.id]]);
        assert(!player.packets.some(packet=>packet[0]===T.ATTACK));
    }
    assert.equal(status(a).at(-1).wave,2);
    assert.equal(down.hp,config.recovery);
    assert.equal(status(a).at(-1).standing,2);
    const spawn=b.packets.slice(before).find(packet=>packet[0]===T.SPAWN && packet[1]===a.id);
    assert.deepEqual(spawn.slice(3,5),[down.x,down.y]);
    assert.equal(world.players[a.id],undefined);
    assert.equal(status(watch).length,0);
    tick(config.pauseMs);
    const mob=[...run.mobs.values()][0];
    mob.setPosition(down.x-1,down.y);
    await cmd(a,'strike');
    assert(!run.mobs.has(mob.id));
    await cmd(a,'leave');await cmd(b,'leave');
});

test('a crowded finale holds reinforcements until an entry tile opens',async()=>{
    const {beach,player,tick}=fixture(), crew=[1,2,3,4].map(player);
    beach.config=settingsFor({...mapData.survivalArena,x:57,y:133,width:5,height:5});
    for(const p of crew) {
        p.setPosition(beach.sign.x,beach.sign.y+1);
        await cmd(p,'join');
    }
    await cmd(crew[0],'start');
    const run=crew[0].beachRun;
    run.wave=9; run.pause();
    for(const m of run.members.values()) m.hp=500;
    tick(config.pauseMs);
    for(let i=0;i<20;i++) {
        tick(config.moveMs);
        const tiles=[...run.members.values(),...run.mobs.values()].map(m=>m.x+','+m.y);
        assert.equal(new Set(tiles).size,tiles.length);
        assert.equal(run.mobs.size+run.pending,run.count);
    }
    assert(run.pending>0 && run.mobs.size>0);
    const waiting=run.pending;
    for(let i=0;i<10 && run.pending===waiting;i++) {
        for(const p of crew) await cmd(p,'strike');
        tick(config.moveMs);
    }
    assert(run.pending<waiting);
    for(const p of crew) await cmd(p,'leave');
});

test('waves cleared while outside do not count toward the returning player’s personal best',async()=>{
    const {player,tick}=fixture(), a=player(1), b=player(2);
    await cmd(a,'joinEndless');await cmd(b,'joinEndless');await cmd(a,'start');
    const run=a.beachRun;
    for(let x=61;x<=65;x++) {tick(180);await cmd(b,'step',x,135);}
    for(let i=0;i<50 && run.wave===1;i++) {tick(600);await cmd(a,'strike');}
    assert.equal(run.wave,2);
    await cmd(b,'step',64,135);
    assert.equal(b.beachRun,run);
    await cmd(b,'leave');
    await cmd(a,'leave');
    assert.equal(status(a).at(-1).best,1);
    assert.equal(status(b).at(-1).best,0);
});
