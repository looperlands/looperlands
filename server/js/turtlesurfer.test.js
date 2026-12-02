const fs = require('fs');
const Course = require('../../shared/js/turtlesurf');
global.Types = {};
const Ride = require('./turtlesurfer');
const Water = require('../../client/js/watersurfaces');
const clientMap = require('../../client/maps/world_client_m88n2.json');
const serverMap = require('../maps/world_server_m88n2.json');
const trigger = clientMap.triggers.find(t => t.minigame === 'turtlesurfer');
const start = Course.launch(trigger);

test('the open yacht berth has one matching trigger and six gates entirely in navigable ocean', () => {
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
    for (let step=0; step<=340; step++) {
        for (let roll=-2.4; roll<=2.4; roll+=.2) {
            const p = Course.point(start, step/340, roll);
            tiles.add(Math.round(p.y)*clientMap.width+Math.round(p.x));
        }
    }
    for (const tile of tiles) {
        expect(blocked.has(tile)).toBe(false);
        expect(water.sample(tile%clientMap.width*16+8,Math.floor(tile/clientMap.width)*16+15)?.depth).toBeGreaterThan(0);
    }
    expect(Course.gates(start)).toHaveLength(6);
    expect(require('../maps/world_server_m88n.json').triggers.some(t=>t.minigame==='turtlesurfer')).toBe(false);
});

function playerAt(x,y) {
    return {id:1,x,y, isBot:()=>false, send:jest.fn(), broadcast:jest.fn(), clearTarget:jest.fn(),
        setPosition(nx,ny) {this.x=nx;this.y=ny;}, zone_callback:jest.fn(),
        server:{turtleBerth:trigger,releasePlayerAggro:jest.fn(), isValidPosition:()=>true, combat:{teleport:jest.fn()}}};
}

test('mount requires the berth and finishes at a walkable dock tile after six clean crossings', () => {
    const player = playerAt(41,271);
    Ride.command(player,'mount');
    expect(player.turtleRide).toBeFalsy();
    player.x = 39; player.y = 274;
    Ride.command(player,'mount');
    const run = player.turtleRide, gates = Course.gates(start);
    let time = run.lastTick;
    for (let tick=0; player.turtleRide && tick<480; tick++) {
        const target = gates[run.passed];
        const center = Course.point(start,Math.max(0,run.seconds)/Course.duration);
        const desired = Math.max(-.55,Math.min(.55,((target?.x ?? start.x)-center.x)/2.4));
        const error = desired-run.roll;
        Ride.command(player, Math.abs(error)<.04?'steady':error<0?'left':'right');
        Ride.tick(player,time+=85);
    }
    expect(run).toMatchObject({phase:'finish',passed:6,cleared:6});
    expect(player).toMatchObject({x:39,y:274,turtleRide:null});
});

test('holding a rein causes a wipeout and dismounts the rider at their ocean tile', () => {
    const player = playerAt(39,274);
    Ride.command(player,'mount');
    Ride.command(player,'right');
    const run = player.turtleRide;
    let time = run.lastTick;
    for (let i=0; player.turtleRide && i<120; i++) Ride.tick(player,time+=90);
    expect(run.phase).toBe('wipeout');
    expect(player.turtleRide).toBeNull();
    expect(player.y).toBeGreaterThan(276);
    Ride.command(player,'left');
    expect(player.turtleRide).toBeNull();
});
