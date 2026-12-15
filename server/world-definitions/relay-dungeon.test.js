const {createDungeon} = require('./relay-dungeon');
const {roamingAreas} = require('../maps/world_server_relaylabs.json');

test('each patrol counts once per team sweep, even across respawns, until the line restarts', () => {
    const areas=roamingAreas.map(({x,y})=>({x,y,entities:[{spawningX:x,spawningY:y,isDead:false}]}));
    const hunt=createDungeon(areas);
    const room=()=>hunt.packet({x:116,y:23});
    const foyer=()=>hunt.packet({x:125,y:48});
    const [x,y]=room().room.targets[0];
    const grinder=areas.find(a=>a.x===x && a.y===y).entities[0];
    expect(room().room.total).toBe(12);
    expect(foyer().cleared).toEqual(Array(6).fill(false));
    grinder.isDead=true;
    hunt.tick(0);
    expect(room().room.targets).toHaveLength(11);
    grinder.isDead=false;
    hunt.tick(18000);
    grinder.isDead=true;
    hunt.tick(21000);
    expect(room().room.targets).toHaveLength(11);
    for (const area of areas) area.entities[0].isDead=area.x>=79;
    hunt.tick(24000);
    expect(foyer()).toMatchObject({cleared:Array(6).fill(true),next:undefined});
    for (const area of areas) area.entities[0].isDead=false;
    grinder.isDead=true; // Defeated again just before the new sweep.
    hunt.tick(113999);
    expect(room().room.targets).toEqual([]);
    hunt.tick(114000);
    expect(room().room.targets).toHaveLength(12);
    hunt.tick(115000);
    expect(room().room.targets).toHaveLength(12);
    grinder.isDead=false;
    hunt.tick(134000);
    grinder.isDead=true;
    hunt.tick(136000);
    expect(room().room.targets).toHaveLength(11);
    expect(foyer().cleared).toEqual(Array(6).fill(false));
});
