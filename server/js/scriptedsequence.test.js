const {SequenceDirector}=require('./scriptedsequence'),S=require('../../shared/js/scriptedsequences');
const {validate}=require('./scriptedsequenceconfig');
const {questGateReveals} = require('./doorgates');
function setup(steps,extra={}) {
    let time=1000;const packets=[],listeners=new Map(),memory=new Set();
    const player={id:1,nftId:'avatar',sessionId:'one',hasEnteredGame:true,x:2,y:2,getLevel:()=>5,connection:{_connection:{emit:(event,p)=>packets.push(p),on:(event,fn)=>listeners.set(event,fn),off:(event,fn)=>{if(listeners.get(event)===fn)listeners.delete(event);}}}};
    const actor={npc:{id:9,x:2,y:2,behaviorState:{},getState(){return [this.id,40,this.x,this.y,false,this.behaviorState];}},definition:{route:[{x:2,y:2}],stepMs:200},waypoint:0,pauseUntil:0,listeners:new Map()};
    const world={id:'world_one',players:{1:player},entities:{9:actor.npc},doorTriggers:{},server:{cache:{get:()=>({gameData:{items:{},quests:{FINISHED:[]}}})},npcMemory:{has:(map,id,p,key)=>memory.has(id+key),remember:(map,id,p,key)=>memory.add(id+key)}},npcBehavior:{routines:new Map([['host',actor]]),walkable:()=>true,canReach:()=>true,face:jest.fn(),speak:jest.fn(()=>true)},activateTrigger:jest.fn(),deactivateTrigger:jest.fn()};
    const definition={...S.create('meeting'),steps, ...extra},director=new SequenceDirector(world,[definition],()=>time);
    return {director,world,actor,player,definition,packets,listeners,memory,tick(t){time=t;director.tick();}};
}
test('timeline runs in order, restores routines and records one completion per avatar',()=>{
    const s=setup([{type:'move',actor:'host',x:4,y:4,seconds:5},{type:'speech',actor:'host',text:'Welcome',seconds:1},{type:'camera',x:4,y:4,seconds:2},{type:'trigger_on',value:'gate',seconds:0}]);
    const original=s.actor.definition.route;s.tick(1000);expect(s.player.sequenceLock).toBeTruthy();expect(s.actor.definition.route[0]).toMatchObject({x:4,y:4});
    s.actor.npc.x=4;s.actor.npc.y=4;s.tick(1200);s.tick(1400);expect(s.world.npcBehavior.speak).toHaveBeenCalledWith(s.actor,'Welcome',s.player,true);
    s.tick(2400);expect(s.packets.some(p=>p.step?.type==='camera')).toBe(true);s.tick(4400);s.tick(4600);
    expect(s.world.activateTrigger).toHaveBeenCalledWith('gate');expect(s.actor.definition.route).toBe(original);expect(s.player.sequenceLock).toBeUndefined();expect(s.memory.has('meetingsequence-finished')).toBe(true);expect(s.listeners.size).toBe(0);
    s.director.event(s.player,'SPAWNED');s.tick(100000);expect(s.director.runs.size).toBe(0);
});
test.each([
    ['COMPLETED', 'questKey', ['burr:boat'], 'sail'],
    ['FINISHED', 'id', ['burr:trickle'], 'swim'],
    ['COMPLETED', 'questKey', ['burr:boat', 'burr:trickle'], 'sail']
])('returning to Burrwood plays one ending for %s saves with %s and %j', (status, field, choices, path) => {
    const {sequences} = require('../../tools/worlds/burrwood.json');
    const s = setup([]);
    const gameData = {choices, quests: {[status]: ['BURR_MAIL', 'BURR_RUN', 'BURR_STAMP'].map(id => ({[field]: id}))}};
    s.world.server.cache.get = () => ({gameData});
    s.director.definitions = validate(sequences);
    Object.assign(s.player, {x: 86, y: 116});
    for (let t = 1000; t < 100000; t += 500) s.tick(t);
    expect(s.packets.filter(p => p.type === 'start')).toHaveLength(1);
    expect(s.packets.find(p => p.step?.text?.includes('The End')).step.portraits).toHaveLength(8);
    expect(s.memory.has('homecoming_' + path + 'sequence-finished')).toBe(true);
    expect(s.player.sequenceLock).toBeUndefined();
    s.player.x = 65;
    s.tick(101000);
    s.player.x = 86;
    s.tick(102000);
    expect(s.director.runs.size).toBe(0);
});

test('rescuing the family without the postcard gives directions and keeps the celebration for later', () => {
    const s = setup([]);
    const quests = {COMPLETED: [{questKey: 'BURR_MAIL'}, {questKey: 'BURR_RUN'}]};
    s.world.server.cache.get = () => ({gameData: {quests}});
    s.director.definitions = require('../../tools/worlds/burrwood.json').sequences;
    Object.assign(s.player, {x: 86, y: 121});
    s.tick(1000);
    expect(s.director.runs.get(s.player.id).definition.id).toBe('lastpost');
    quests.IN_PROGRESS = [{questKey: 'BURR_STAMP'}];
    expect(s.director.definitions.filter(d => S.inside(s.player, d.when) && s.director.allowed(s.player, d))).toEqual([]);
});

test('portrait references are limited to registered NPCs on text steps', () => {
    const {definition} = setup([{type: 'caption', text: 'Hello', seconds: 1, portraits: [22]}]);
    expect(() => validate([definition], {npcs: [{id: 21}]})).toThrow('NPC portrait');
    definition.steps[0] = {type: 'wait', seconds: 1, portraits: [21]};
    expect(() => validate([definition])).toThrow('portraits');
});

test('finishing the Slime King quest shows one walkable village exit, then returns control', () => {
    const map = require('../maps/world_server_oa.json'), client = require('../../client/maps/world_client_oa.json');
    const gates = map.doors.filter(door => door.tquest === 'OA_QUEST_3' && door.tmap === 'oaoverworld');
    expect(gates.length).toBeGreaterThan(1);
    const reveals = questGateReveals(gates);
    expect(reveals).toHaveLength(1);
    expect(questGateReveals(client.doors)).toEqual(questGateReveals(map.doors));
    const [gate] = gates.filter(door => door.tquest_reveal);
    expect(map.collisions).not.toContain(gate.y * map.width + gate.x);
    expect(client.collisions).not.toContain(gate.y * client.width + gate.x);
    const s = setup([], reveals[0]);
    s.director.event(s.player, 'QUEST_COMPLETED', {quest: {id: 'unrelated'}});
    s.tick(1000);
    expect(s.packets).toHaveLength(0);
    s.director.event(s.player, 'QUEST_COMPLETED', {quest: {id: 'OA_QUEST_3'}});
    s.tick(2000);
    expect(s.packets[0]).toMatchObject({type: 'start', skippable: true});
    expect(s.packets.at(-1).step).toMatchObject({type: 'camera', x: gate.x, y: gate.y});
    s.tick(3000);
    expect(s.packets.at(-1).step).toMatchObject({type: 'caption', text: gate.tquest_reveal});
    s.tick(6000);
    expect(s.packets.at(-1).step.type).toBe('camera_reset');
    s.tick(6100);
    expect(s.player.sequenceLock).toBeUndefined();
    expect(s.world.activateTrigger).not.toHaveBeenCalled();
});
test('hidden routes and gates with outstanding requirements do not generate camera shots', () => {
    for (const [map, quest] of [['m88n', 'MAILMAN_QUEST_2'], ['m88n2', 'GAMER_QUEST_4']]) {
        const doors = require('../maps/world_server_' + map + '.json').doors.filter(door => door.tquest === quest);
        expect(doors.length).toBeGreaterThan(0);
        expect(questGateReveals(doors)).toEqual([]);
    }
    const door = {x: 4, y: 6, tquest: 'Q', tquest_reveal: 'Open.'};
    for (const extra of [{ttid: '!hidden'}, {ttime_range: '08:00-10:00'}, {tnft: 'key'}, {titem: 'key'}, {tquest_reveal: ' '}, {tquest: ''}]) {
        expect(questGateReveals([{...door, ...extra}])).toEqual([]);
    }
});
test('skip is tied to the active run and restores actors without executing later gameplay actions',()=>{
    const s=setup([{type:'speech',actor:'host',text:'Hello',seconds:10},{type:'trigger_on',value:'gate',seconds:0}]);s.tick(1000);
    const skip=s.listeners.get('sequence-skip');skip({runId:'forged'});expect(s.director.runs.size).toBe(1);
    skip({runId:s.player.sequenceLock});expect(s.director.runs.size).toBe(0);expect(s.world.activateTrigger).not.toHaveBeenCalled();expect(s.actor.sceneOwner).toBeUndefined();expect(s.player.sequenceLock).toBeUndefined();
});
test('Move NPC sends follow positions and waits for the final tile before the next step',()=>{
    const s=setup([{type:'move',actor:'host',x:4,y:4,seconds:5},{type:'caption',text:'Arrived',seconds:1}]);
    s.tick(1000);
    expect(s.packets.find(p=>p.type==='start').actors).toEqual([s.actor.npc.getState()]);
    expect(s.packets.find(p=>p.step?.type==='move')?.step).toMatchObject({actorId:9,actorX:2,actorY:2,x:4,y:4});
    s.actor.npc.x=3;s.actor.nextStep=1400;s.tick(1200);
    expect(s.packets.at(-1)).toMatchObject({type:'actor_move',actorId:9,x:3,y:2});
    expect(s.packets.at(-1).actor).toEqual(s.actor.npc.getState());
    s.tick(1300);expect(s.packets.filter(p=>p.type==='actor_move')).toHaveLength(1);
    s.actor.npc.x=4;s.actor.npc.y=4;s.actor.nextStep=1600;s.tick(1400);
    expect(s.packets.some(p=>p.type==='move_complete')).toBe(false);
    expect(s.packets.some(p=>p.step?.type==='caption')).toBe(false);
    s.tick(1600);expect(s.packets.at(-1)).toMatchObject({type:'move_complete',actorId:9,x:4,y:4});
    s.tick(1800);expect(s.packets.at(-1).step).toMatchObject({type:'caption',text:'Arrived'});
});
test('NPC doorway transitions send a teleport snapshot instead of a walk across the map',()=>{
    const s=setup([{type:'move',actor:'host',x:80,y:70,seconds:15}]);s.tick(1000);
    s.actor.npc.x=80;s.actor.npc.y=70;s.actor.nextStep=1400;s.tick(1200);
    expect(s.packets.at(-1)).toMatchObject({type:'actor_move',actorId:9,x:80,y:70,teleport:true,durationMs:0});
});
test.each(['death','disconnect','missing actor','unreachable'])('%s cancels without completion and always releases the input lock',cause=>{
    const s=setup([{type:'move',actor:'host',x:4,y:4,seconds:5}]);s.tick(1000);
    if(cause==='death')s.player.isDead=true;if(cause==='disconnect')s.director.forget(s.player);if(cause==='missing actor')delete s.world.entities[9];if(cause==='unreachable')s.tick(6001);s.tick(7000);
    expect(s.director.runs.size).toBe(0);expect(s.player.sequenceLock).toBeUndefined();expect(s.actor.sceneOwner).toBeUndefined();expect(s.memory.size).toBe(0);
});
test('rectangle triggers fire on entry, respect requirements and repeat cooldowns',()=>{
    const s=setup([{type:'caption',text:'Entered',seconds:0}],{repeat:'repeat',cooldownSeconds:2,when:{type:'area.entered',value:'',x:1,y:1,width:4,height:4},conditions:[{type:'has.level',options:{level:3}}]});
    s.tick(1000);s.tick(1200);expect(s.packets.filter(p=>p.type==='start')).toHaveLength(1);s.tick(4000);expect(s.director.runs.size).toBe(0);
    s.player.x=8;s.tick(4200);s.player.x=2;s.tick(4400);expect(s.packets.filter(p=>p.type==='start')).toHaveLength(2);
});
test('shared NPCs cannot be borrowed by two scenes and queued attempts expire',()=>{
    const s=setup([{type:'speech',actor:'host',text:'Hello',seconds:30}]);s.tick(1000);
    const other={...s.player,id:2,nftId:'two',sequenceLock:undefined};s.world.players[2]=other;s.director.event(other,'SPAWNED');s.tick(1200);expect(s.director.runs.size).toBe(1);
    s.tick(18000);s.director.forget(s.player);s.tick(20000);expect(s.director.runs.size).toBe(0);
});
const catalog={width:20,height:20,collisions:[63],routines:[{id:'host'}],quests:[{id:'quest'}],npcs:[{id:40}],mobs:[{id:2}],sounds:[{id:'hit1'}],music:[{id:'forest'}]};
test('configuration validates a data-only timeline and all registered references',()=>{
    const row={...S.create(),steps:[{type:'move',actor:'host',x:4,y:4,seconds:10},{type:'speech',actor:'host',text:'<span class="dialogue-item">Welcome</span>',seconds:4},{type:'music',value:'forest',seconds:0}]};expect(()=>validate([row],catalog)).not.toThrow();
    for(const change of [{actor:'missing'},{x:3,y:3},{x:20},{seconds:0}]){const bad=structuredClone(row);Object.assign(bad.steps[0],change);expect(()=>validate([bad],catalog)).toThrow();}
    expect(()=>validate([{...row,steps:[{type:'eval',text:'code',seconds:0}]}],catalog)).toThrow('supported');
    expect(()=>validate([{...row,steps:[{type:'caption',text:'<script>bad()</script>',seconds:0}]}],catalog)).toThrow();
    expect(()=>validate([{...row,steps:Array(6).fill({type:'wait',seconds:60})}],catalog)).toThrow('five minutes');
});
test('event matching uses the exact triggering quest, NPC, mob or gate',()=>{
    for(const [type,data,when] of [['QUEST_COMPLETED',{quest:{id:'quest'}},{type:'quest.completed',value:'quest'}],['NPC_TALKED',{npc:{kind:40}},{type:'npc.talked',value:'40'}],['KILL_MOB',{mob:{kind:2}},{type:'player.killed_mob',value:'2'}],['TRIGGER_ACTIVATED',{trigger:'gate'},{type:'trigger.activated',value:'gate'}]]){
        const s=setup([{type:'wait',seconds:1}],{when});s.director.event(s.player,type,data);s.tick(1000);expect(s.director.runs.size).toBe(1);
    }
});

function readingSession(steps, options) {
    const s = setup(steps, options);
    s.player.connection._connection.handshake = {query: {sequenceInput: '1'}};
    s.tick(1000);
    return s;
}

test('cinematic reading pauses only on lines and continues once per matching run and step', () => {
    const s = readingSession([
        {type: 'caption', text: 'Listen carefully.', seconds: 2},
        {type: 'wait', seconds: 3},
        {type: 'speech', actor: 'host', text: 'Walk in.', seconds: 2},
        {type: 'trigger_on', value: 'gate', seconds: 0}
    ]);
    const runId = s.player.sequenceLock, next = s.listeners.get('sequence-continue');
    expect(s.packets[0]).toMatchObject({interactive: true, lineCount: 2});
    next({runId: 'stale', index: 0});
    next({runId, index: 2});
    next({runId});
    s.tick(11000);
    expect(s.packets.at(-1).type).toBe('heartbeat');
    expect(s.player.sequenceLock).toBe(runId);
    expect(s.memory.size).toBe(0);
    next({runId, index: 0});
    s.tick(11100);
    expect(s.packets.at(-1).step.type).toBe('wait');
    next({runId, index: 1});
    s.tick(13000);
    expect(s.world.npcBehavior.speak).not.toHaveBeenCalled();
    s.tick(14200);
    next({runId, index: 0});
    s.tick(20000);
    expect(s.world.npcBehavior.speak).toHaveBeenCalledTimes(1);
    expect(s.world.activateTrigger).not.toHaveBeenCalled();
    next({runId, index: 2});
    next({runId, index: 2});
    s.tick(20100);
    s.tick(20200);
    expect(s.world.activateTrigger).toHaveBeenCalledTimes(1);
    expect(s.actor.sceneOwner).toBeUndefined();
    expect(s.player.sequenceLock).toBeUndefined();
    expect(s.listeners.size).toBe(0);
    expect(s.memory.size).toBe(1);
});

test.each(['skip', 'death', 'disconnect', 'timeout'])('reading releases the scene on %s without running later actions', reason => {
    const s = readingSession([{type: 'speech', actor: 'host', text: 'Hello', seconds: 1},
        {type: 'trigger_on', value: 'gate', seconds: 0}]);
    if (reason === 'skip') s.listeners.get('sequence-skip')({runId: s.player.sequenceLock});
    if (reason === 'death') s.player.isDead = true;
    if (reason === 'disconnect') {
        s.director.forget(s.player);
        delete s.world.players[s.player.id];
    }
    s.tick(332000);
    expect(s.listeners.size).toBe(0);
    expect(s.actor.sceneOwner).toBeUndefined();
    expect(s.player.sequenceLock).toBeUndefined();
    expect(s.memory.size).toBe(reason === 'skip' ? 1 : 0);
    expect(s.world.activateTrigger).not.toHaveBeenCalled();
});

test('non-cinematic playback remains timed, even with a client that supports reading', () => {
    const s = readingSession([{type: 'caption', text: 'Hello', seconds: 1}], {cinematic: false});
    expect(s.listeners.has('sequence-continue')).toBe(false);
    expect(s.player.sequenceLock).toBeUndefined();
    s.tick(2100);
    expect(s.packets.at(-1)).toMatchObject({type: 'end', reason: 'completed'});
});

test('unskippable lines cannot shorten the delay before an action', () => {
    const s = readingSession([{type: 'caption', text: 'Ready?', seconds: 5},
        {type: 'trigger_on', value: 'race', seconds: 0}], {skippable: false});
    const runId = s.player.sequenceLock;
    s.listeners.get('sequence-skip')({runId});
    s.listeners.get('sequence-continue')({runId, index: 0});
    s.tick(5999);
    expect(s.world.activateTrigger).not.toHaveBeenCalled();
    s.tick(6000);
    expect(s.world.activateTrigger).toHaveBeenCalledWith('race');
});

test('a Burrwood gate stays in view while reading and returns control after one acknowledgement', () => {
    const {doors} = require('../maps/world_server_burrwood.json');
    const reveal = questGateReveals(doors).find(row => row.when.value === 'BURR_MAIL');
    const s = setup([], reveal);
    s.player.connection._connection.handshake = {query: {sequenceInput: '1'}};
    s.director.event(s.player, 'QUEST_COMPLETED', {quest: {id: 'BURR_MAIL'}});
    s.tick(1000);
    s.tick(1700);
    expect(s.packets[0]).toMatchObject({interactive: true, lineCount: 1});
    expect(s.packets.at(-1).step.text).toContain('Oak Hall');
    s.tick(12000);
    expect(s.player.sequenceLock).toBeTruthy();
    s.listeners.get('sequence-continue')({runId: s.player.sequenceLock, index: 1});
    s.tick(12100);
    expect(s.packets.at(-1).step.type).toBe('camera_reset');
    s.tick(12200);
    expect(s.player.sequenceLock).toBeUndefined();
    expect(s.world.activateTrigger).not.toHaveBeenCalled();
});
