const {entryTile, pursuitStep, distance} = require('./survivalmovement');
const {layout} = require('../world-definitions/survival-site');

const area = {x:10,y:15,width:10,height:8};
const config = {area,...layout(area)};

test.each([
    ['west',10,15], ['east',19,15], ['north',19,15], ['south',19,22]
])('a crowded %s lane can use its farthest free tile', (lane,x,y) => {
    const open = (tx,ty) => tx===x && ty===y;
    expect(entryTile(config,lane,open)).toEqual({x,y});
});

test('a full edge waits rather than spawning inside the arena or on another edge', () => {
    expect(entryTile(config,'west',x=>x>area.x)).toBeUndefined();
});

test.each([[1,0],[0,1]])('a pursuing mob can step around a blocked approach (%i, %i)', (dx,dy) => {
    const target = {x:2*dx,y:2*dy};
    let mob = {x:0,y:0};
    for (let turn=0;turn<3;turn++) {
        const open = (x,y) => x>=0 && y>=0 && (x!==dx || y!==dy) && (x!==mob.x || y!==mob.y);
        const next = pursuitStep(mob,target,open);
        expect(open(next.x,next.y)).toBe(true);
        expect(distance(mob,next)).toBe(1);
        mob = next;
    }
    expect(distance(mob,target)).toBe(1);
});

test('mobs hold position when the only free step leads into a dead end', () => {
    expect(pursuitStep({x:1,y:1},{x:1,y:3},(x,y)=>x===2 && y===1)).toBeUndefined();
});
