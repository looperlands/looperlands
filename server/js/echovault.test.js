global.Types = {};

jest.mock('./message', () => ({Move:class {},Teleport:class {}}));
const EchoVault = require('./echovault');
const Layout = require('../../shared/js/echovaultlayout');
const terrain = require('../maps/world_server_echovaults.json');

function setup() {
    let now=0;
    const actors={};
    const messages=[];
    const world={players:actors,pushToPlayer:(p,m)=>messages.push([p.id,m.serialize()[1]]),
        isValidPosition:(x,y)=>x>=0&&y>=0&&x<terrain.width&&y<terrain.height&&!terrain.collisions.includes(y*terrain.width+x),
        handlePlayerVanish:jest.fn(),pushRelevantEntityListTo:jest.fn()};
    const game = new EchoVault(world,()=>now);
    function player(id,x=4,y=12){
        const p={id,x,y,hasEnteredGame:true,clearTarget(){},broadcast(){},getMoveSpeed:()=>120,
            setPosition(x,y){this.x=x;this.y=y;}};
        actors[id]=p;return p;
    }
    function tick(ms=0){now+=ms;game.tick();}
    function packet(p){return messages.findLast(([id])=>id===p.id)?.[1];}
    function command(p,type,x=0,y=0,epoch=packet(p).epoch){game.command(p,type,x,y,epoch);}
    function route(p,steps){for(const [x,y] of steps){tick(125);command(p,'step',x,y);}}
    return {tick,player,packet,command,route,game,world,messages};
}

test('replays accepted movement, unlocks only the actor’s gate, and expires', () => {
    const {tick,player,packet,command,route,game}=setup();
    const a=player(1), b=player(2,16,12);
    tick();
    command(a,'cast');expect(packet(a).issue).toMatch(/fill/);
    route(a,[[5,12],[5,11],[5,10],[5,9],[5,8]]);
    tick(6100);command(a,'cast');tick(250);command(a,'cast');
    expect(packet(a).issue).toMatch(/already/);
    route(a, Array.from({length:8},(_,i)=>[i+6,8]));
    tick(350);tick(350);
    expect(packet(a)).toMatchObject({mask:1, player:[13,8]});
    expect(packet(b)).toMatchObject({mask:0,ghost:null});
    expect(game.attempts.get(a).echo.point).toMatchObject({x:5,y:8});
    command(b,'step',17,12);
    expect(packet(b)).toMatchObject({mask:0,correction:true,player:[16,12]});
    tick(6100);expect(packet(a).ghost).toBeNull();
});

test('rejects jumps, unauthorized positions and stale in-flight commands; reset discards the attempt', () => {
    const {tick,player,command,packet,game,world} = setup();
    const a=player(5);
    tick();const old=packet(a).epoch;
    command(a,'step',13,8);expect(packet(a)).toMatchObject({correction:true,player:[4,12]});
    command(a,'step',5,12,old);expect(a.x).toBe(4);
    command(a,'step',5,12);expect(a.x).toBe(5);
    command(a,'step',6.5,12);expect(a.x).toBe(5);
    command(a,'reset');expect(packet(a)).toMatchObject({correction:true,mask:0,ready:false,player:[4,12]});
    command({...a},'step',5,12,packet(a).epoch);expect(a.x).toBe(4);
    game.forget(a);delete world.players[a.id];
    const reconnect=player(5);tick();
    expect(packet(reconnect)).toMatchObject({mask:0,ready:false,ghost:null,player:[4,12]});
});

test('the clock chamber requires replaying the clock before the violet seal', () => {
    const {tick,player,packet,command,route,game}=setup();
    const a=player(8,34,12);
    tick();
    // Enter at the stage boundary in this focused fixture, with the first two gates passed.
    const s=game.attempts.get(a);s.stage=2;s.mask=3;
    route(a, [[34,11],[35,11],[36,11],[37,11],[37,10],[37,9],[37,8]]);
    tick(6100);command(a,'cast');
    a.setPosition(46,8);
    tick(700);tick(700);expect(packet(a).mask).toBe(3);
    tick(6100);
    // Seed a recorded route to isolate the third chamber’s replay and clock contract.
    const now=game.now();
    s.track=[{at:now-5900,x:40,y:12},{at:now-5000,x:37,y:8}];
    command(a,'cast');tick(1500);tick(350);
    expect(packet(a)).toMatchObject({mask:7, rune:true, stage:2});
    expect(Layout.chambers[2].gate).toEqual([50,12]);
});

test('accepts a diagonal pathfinder step across open floor and records it for the echo', () => {
    const {tick,player,packet,command,game} = setup();
    const a=player(10);
    tick();
    tick(170);
    command(a,'step',5,11);
    expect([a.x,a.y]).toEqual([5,11]);
    expect(game.attempts.get(a).track.at(-1)).toMatchObject({x:5,y:11});
    tick(6100);
    command(a,'cast');
    expect(packet(a)).toMatchObject({ghost:{x:5,y:11},player:[5,11]});
});

test('rejects a diagonal if either neighboring tile clips a wall or a private gate', () => {
    const {tick,player,packet,command} = setup();
    const againstWall=player(11,23,9);
    const aroundGate=player(12,16,11);
    tick(170);
    command(againstWall,'step',24,10);
    expect(packet(againstWall)).toMatchObject({correction:true,player:[23,9]});
    command(aroundGate,'step',17,12);
    expect(packet(aroundGate)).toMatchObject({correction:true,player:[16,11],mask:0});
});

test('charges diagonal movement for the distance traveled', () => {
    const {tick,player,packet,command} = setup();
    const a=player(13,5,12);
    tick();
    command(a,'step',6,11);
    tick(125); // Enough for the 102 ms cardinal allowance, not a 144 ms diagonal.
    command(a,'step',7,11);
    expect(packet(a)).toMatchObject({correction:true,player:[6,11]});
    tick(45);
    command(a,'step',7,11);
    expect([a.x,a.y]).toEqual([7,11]);
});

test('retreating from the optional cistern drops aggro at the combat boundary', () => {
    const {player,game,world}=setup();
    world.releasePlayerAggro=jest.fn();
    const a=player(14,56,40), mob={x:56,y:43};
    expect(game.permitsCombat(mob,a)).toBe(true);
    game.move(a,56,39);
    expect(world.releasePlayerAggro).toHaveBeenCalledWith(a);
    expect(game.permitsCombat(mob,a)).toBe(false);
    expect(game.permitsCombat({x:52,y:20},{x:53,y:20})).toBe(false);
});
