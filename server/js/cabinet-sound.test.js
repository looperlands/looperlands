global.Types = {};
const relay = require('./cabinet-sound');
const {Messages} = require('../../shared/js/gametypes');
const map = require('../maps/world_server_duckville.json');

function fixture() {
    const world = {id:'world_duckville',players:{},map:{triggers:Object.fromEntries(map.triggers.map(t=>[t.id,{...t}])),
        getSceneAt:(x,y)=>map.scenes.find(r=>x>=r.x && x<r.x+r.w && y>=r.y && y<r.y+r.h)}};
    function add(id,x,y,extra={}) {
        return world.players[id] = {x,y,server:world,hasEnteredGame:true,isBot:()=>false,send:jest.fn(),...extra};
    }
    const trigger = key => Object.values(map.triggers).find(t=>t.minigame===key);
    const near=add('near',101,138), far=add('far',123,145), other=add('east',138,138), dead=add('dead',100,138,{isDead:true});
    return {add,trigger,near,far,other,dead,world};
}

test.each([['pocketpool','cue'],['spaceowls','flyby'],['ufochase','capture'],['penguinglide','solve']])(
    '%s accepts only its own cue from the real cabinet tile and sends it across the exact scene', (game,type) => {
        const {add,trigger,near,far,other,dead,world}=fixture();
        const cabinet=trigger(game);
        const actor=add('actor',cabinet.x,cabinet.y);
        expect(world.map.getSceneAt(actor.x,actor.y).id).toBe(1184);
        relay(actor,cabinet.id,type,2,1000);
        const packet=[Messages.CABINET_CUE,cabinet.id,type,2];
        expect(near.send).toHaveBeenCalledWith(packet);
        expect(far.send).toHaveBeenCalledWith(packet);
        for (const listener of [actor,other,dead]) expect(listener.send).not.toHaveBeenCalled();
        relay(actor,cabinet.id,'__proto__',2,5000);
        relay(actor,cabinet.id,type,5,5000);
        actor.x=131;
        relay(actor,cabinet.id,type,2,5000);
        expect(near.send).toHaveBeenCalledTimes(1);
    }
);

test('pool requires a recent shot from the same Looper and limits repeated and excessive collision cues', () => {
    const {add,trigger,near}=fixture(), cabinet=trigger('pocketpool');
    const actor=add('actor',cabinet.x,cabinet.y), second=add('second',cabinet.x,cabinet.y);
    relay(actor,cabinet.id,'rail',1,1000);
    expect(near.send).not.toHaveBeenCalled();
    relay(actor,cabinet.id,'cue',3,1100);
    relay(second,cabinet.id,'rail',1,1200);
    relay(actor,cabinet.id,'ball',2,1210);
    relay(actor,cabinet.id,'ball',2,1230);
    relay(actor,cabinet.id,'pocket',2,1250);
    for(let i=0;i<20;i++) relay(actor,cabinet.id,'rail',2,1500+i*200);
    expect(near.send).toHaveBeenCalledTimes(17);
    relay(actor,cabinet.id,'ball',2,9500);
    expect(near.send).toHaveBeenCalledTimes(17);
    expect(near.send.mock.calls.slice(0,3).map(([packet])=>packet[2])).toEqual(['cue','ball','pocket']);
});

test('Pocket Pool relays one sanitized replay to its room without changing the existing sound cadence', () => {
    const {add,trigger,near,far,other,dead}=fixture();
    const cabinet=trigger('pocketpool'), actor=add('actor',cabinet.x,cabinet.y);
    const pool=require('../../client/apps/pocketpool/pool');
    const spectator=require('../../client/apps/pocketpool/spectator');
    const replay=spectator.encode(pool.create(),0,.82);
    relay(actor,cabinet.id,spectator.prefix + '{}',0,1000);
    relay(actor,cabinet.id,replay,1,1000);
    expect(near.send).not.toHaveBeenCalled();
    relay(actor,cabinet.id,replay,0,1000);
    relay(actor,cabinet.id,spectator.encode(pool.create(),.8,.82),0,1001);
    relay(actor,cabinet.id,'cue',3,1002);
    expect(near.send.mock.calls.map(([packet])=>packet[2])).toEqual([replay,'cue']);
    expect(far.send).toHaveBeenCalledTimes(2);
    for(const listener of [other,dead,actor]) expect(listener.send).not.toHaveBeenCalled();
});
