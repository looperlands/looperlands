const fs = require('fs');
const Course = require('../../shared/js/turtlesurf');
global.Types = {};
const Ride = require('./turtlesurfer');
const Water = require('../../client/js/watersurfaces');
const clientMap = require('../../client/maps/world_client_m88n2.json');
const serverMap = require('../maps/world_server_m88n2.json');
const trigger = clientMap.triggers.find(t => t.minigame === 'turtlesurfer');
const start = Course.launch(trigger);

test('the open yacht berth has one matching trigger and the entire slalom stays in navigable ocean', () => {
    const script = fs.readFileSync(require.resolve('../../client/maps/world_client_m88n2.js'),'utf8');
    const tmx = fs.readFileSync(require.resolve('../../tools/maps/tmx/m88n2.tmx'),'utf8');
    expect(tmx).toMatch(/<object [^>]*name="Turtle Surfer" x="592" y="4384" width="48" height="64">\s*<properties>\s*<property name="minigame" value="turtlesurfer"/);
    for (const map of [clientMap,serverMap,JSON.parse(script.slice(script.indexOf('{')))]) {
        const triggers = map.triggers.filter(t => t.minigame === 'turtlesurfer');
        expect(triggers).toHaveLength(1);
        expect(triggers[0]).toMatchObject({id:trigger.id,x:37,y:274,w:3,h:4,promptAnchor:'38.5,277'});
    }
    const blocked = new Set([...serverMap.collisions,...clientMap.collisions,...clientMap.blocking]);
    const water = new Water.Field(require('../../tools/worlds/m88n2.json').waterSurfaces, clientMap);
    expect(blocked.has(274*clientMap.width+start.x)).toBe(false);
    expect(water.sample(start.x*16+8,274*16+15)).toBeNull();
    const tiles = new Set();
    for (let time=0; time<=Course.duration; time+=.05) {
        const f=Course.frame(start,time);
        for (let roll=-1; roll<=1.001; roll+=.05) {
            const p=Course.position(f,roll*f.lane);
            tiles.add(Math.round(p.y)*clientMap.width+Math.round(p.x));
        }
    }
    for (const tile of tiles) {
        expect(blocked.has(tile)).toBe(false);
        expect(water.sample(tile%clientMap.width*16+8,Math.floor(tile/clientMap.width)*16+15)?.depth).toBeGreaterThan(0);
    }
    const gates=Course.gates(start);
    expect(gates).toHaveLength(31);
    expect(new Set(gates.map(g=>g.section)).size).toBe(3);
    for (const gate of gates) for (const p of [gate.left,gate.right]) {
        expect(blocked.has(Math.round(p.y)*clientMap.width+Math.round(p.x))).toBe(false);
    }
    expect(Course.duration).toBeGreaterThanOrEqual(90);
    expect(Course.frame(start,0).speed).toBeGreaterThan(4);
    expect(Course.frame(start,Course.duration).speed).toBeGreaterThan(7);
    expect(require('../maps/world_server_m88n.json').triggers.some(t=>t.minigame==='turtlesurfer')).toBe(false);
});

function playerAt(x,y) {
    return {id:1,x,y, isBot:()=>false, send:jest.fn(), broadcast:jest.fn(), clearTarget:jest.fn(), hitPoints:98765,
        applyDamage:jest.fn(function(_source,points){this.hitPoints-=points;this.isDead=this.hitPoints<=0;}),
        setPosition(nx,ny) {this.x=nx;this.y=ny;}, zone_callback:jest.fn(),
        server:{turtleBerth:trigger,releasePlayerAggro:jest.fn(), isValidPosition:()=>true, combat:{teleport:jest.fn()}}};
}

test('mount requires the berth and finishes at a walkable dock tile on dismount after a perfect first lap', () => {
    const player = playerAt(41,271);
    Ride.command(player,'mount');
    expect(player.turtleRide).toBeFalsy();
    player.x = 39; player.y = 274;
    const platform = {recordMinigameScore:jest.fn().mockResolvedValue({accepted:true})};
    player.nftId = 'reef-rider';
    Ride.command(player,'mount',platform);
    const run = player.turtleRide, gates = Course.gates(start);
    let time = run.lastTick;
    for (let tick=0; run.lap===1 && tick<1250; tick++) {
        const target = gates[run.passed];
        const desired = (target?.offset ?? 0)/Course.lane;
        const error = desired-run.roll;
        Ride.command(player, Math.abs(error)<.04?'steady':error<0?'left':'right');
        Ride.tick(player,time+=85);
    }
    expect(run).toMatchObject({phase:'riding',lap:2,passed:0,cleared:31});
    expect(Course.clockRate(2)).toBeGreaterThan(Course.clockRate(1));
    expect(Course.gates(start,2)[0].width).toBeLessThan(gates[0].width);
    expect(platform.recordMinigameScore).not.toHaveBeenCalled();
    Ride.command(player,'leave');
    Ride.command(player,'leave');
    Ride.tick(player,time+400);
    expect(platform.recordMinigameScore.mock.calls).toEqual([
        ['turtlesurfer.gates',expect.stringMatching(/^[0-9a-f-]{36}$/),player.nftId,31]
    ]);

    expect(player).toMatchObject({x:39,y:274,turtleRide:null});
});

test('a wipeout locks in a lethal shark strike within half a second, even for a high-HP rider', () => {
    const player = playerAt(39,274);
    Ride.command(player,'mount');
    Ride.command(player,'right');
    const run = player.turtleRide;
    let time = run.lastTick;
    for (let i=0; run.phase==='riding' && i<120; i++) Ride.tick(player,time+=90);
    expect(run.phase).toBe('wipeout');
    Ride.command(player,'leave');
    Ride.tick(player,time+250);
    expect(player.applyDamage).not.toHaveBeenCalled();
    Ride.tick(player,time+400);
    expect(player.applyDamage).toHaveBeenCalledWith(expect.objectContaining({kind:Types.Entities.SHARKBOSS}),98765);
    expect(player.isDead).toBe(true);
    expect(player.x).toBeGreaterThan(start.x);
});

test('a clean crossing breaks the miss streak, and three consecutive misses end the run', () => {
    const run=Course.create(start), gates=Course.gates(start);
    for (const [index,hit] of [false,false,true,false,false,false].entries()) {
        const gate=gates[index];
        run.seconds=gate.seconds-.02;
        run.roll=hit ? gate.offset/Course.lane : gate.offset<0 ? .8 : -.8;
        Course.advance(run,.04);
        expect(run.clean).toBe(hit);
        expect(run.phase).toBe(index===5 ? 'missed' : 'riding');
    }
    expect(run.cleared).toBe(1);
});

test('the last missed gate and a wipeout each settle once with their own run ID, only after a clear', () => {
    const player = playerAt(39,274), platform = {recordMinigameScore:jest.fn().mockResolvedValue({accepted:true})};
    player.nftId = 'reef-rider';
    for (const phase of ['missed','wipeout']) {
        Ride.command(player,'mount',platform);
        const run = player.turtleRide;
        Object.assign(run,{cleared:2,passed:4,seconds:Course.gates(start)[4].seconds-.02,roll:-.7,misses:2});
        if (phase === 'wipeout') Object.assign(run,{roll:1,edge:1,lean:1});
        Ride.tick(player,run.lastTick+100);
        expect(run.phase).toBe(phase);
        Ride.command(player,'leave');
        Ride.tick(player,run.lastTick+100);
        player.turtleRide = null;
        player.setPosition(39,274);
    }
    Ride.command(player,'mount',platform);
    Ride.command(player,'leave');
    const calls = platform.recordMinigameScore.mock.calls;
    expect(calls.map(([board,,looper,gates])=>[board,looper,gates])).toEqual([
        ['turtlesurfer.gates',player.nftId,2], ['turtlesurfer.gates',player.nftId,2]
    ]);
    expect(calls[0][1]).not.toBe(calls[1][1]);
});
