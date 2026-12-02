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
const config = require('../world-definitions/beach-waves');
const Types = require('../../shared/js/gametypes');
const mapData = require('../maps/world_server_main.json');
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
            armor:Types.Entities.CLOTHARMOR,weapon:Types.Entities.SWORD1,level:1,hitPoints:50, packets});
        p.startFlowPolling=()=>{};
        p.resetTimeout=()=>{};
        p.setPosition(config.marshal.x, config.marshal.y+1);
        world.addPlayer(p);
        p.onBroadcast((msg,ignore)=>world.pushToAdjacentGroups(p.group,msg,ignore?p.id:null));
        return p;
    }
    function tick(ms=600) {now+=ms;beach.tick();}
    return {world,beach,player,tick};
}

const cmd = (p,action,x=0,y=0) => p.handleMessage([T.BEACH_WAVES,action,x,y]);
const status = p => p.packets.filter(packet=>packet[0]===T.BEACH_WAVES).map(packet=>packet[1]);

test('every battle tile lies in the Beach scene, on dry walkable terrain clear of fishing, loot and ordinary encounters',()=>{
    const {world} = fixture();
    const client = require('../../client/maps/world_client_main.json');
    const scene=mapData.scenes.find(s=>s.name==='Beach'), a=config.area;
    for(let y=a.y;y<a.y+a.height;y++) for(let x=a.x;x<a.x+a.width;x++) {
        const i=y*client.width+x;
        assert(x>=scene.x && x<scene.x+scene.w && y>=scene.y && y<scene.y+scene.h);
        assert(world.isValidPosition(x,y));
        // spawnStaticEntities places each exported entity one tile east.
        assert.equal(mapData.staticEntities[i],undefined);
        assert.equal(client.fishingTiles[i],undefined);
        assert(![client.data[i]].flat().some(tile=>[1781,1801,1800,1820].includes(tile)));
        assert(!mapData.roamingAreas.some(r=>x>=r.x && x<r.x+r.width && y>=r.y && y<r.y+r.height));
    }
});

test('solo clears ten configured waves, including elites and finale, then restores the public player without loot or XP',async()=>{
    const {world,beach,player,tick}=fixture(), p=player(1), bystander=player(2);
    const regular = new MobModel(world.nextMobId(),Types.Entities.CRAB,p.x+1,p.y);
    world.addMob(regular);
    const oldHP=regular.hitPoints;
    await cmd(p,'solo');
    assert(p.beachRun);
    const run=p.beachRun;
    const counts=[], lanes=[], elites=[];
    for(let i=0;i<1000 && p.beachRun;i++) {
        tick();
        if(run.phase==='wave' && counts.length<run.wave) {
            counts.push(run.count); lanes.push(run.spec.lanes.length); elites.push(run.spec.elites||0);
        }
        await cmd(p,'strike');
    }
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
    for(let i=0;i<250 && a.beachRun;i++) tick();
    assert.equal(status(a).at(-1).phase,'lost'); assert.equal(a.hitPoints,50); assert.equal(world.players[a.id],a);
    await cmd(d,'leave'); assert.equal(beach.queue.length,0);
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
    for(let i=0;i<300 && [...run.members.values()].every(m=>m.hp);i++) tick();
    const fallen=[...run.members.entries()].find(([,m])=>!m.hp);
    assert(fallen && run.members.size===4);
    const [p,m]=fallen, pos={...m};
    await cmd(p,'step',m.x+1,m.y); await cmd(p,'strike'); assert.deepEqual(m,pos);
    for(const member of [...run.members.keys()]) await cmd(member,'leave');
    assert.equal(beach.runs.size,0);assert.equal(run.mobs.size,0);
});
