const duckville = require('../../server/maps/world_server_duckville.json');
const walls = new Set(duckville.collisions);
const doors = new Map(duckville.doors.map(door => [door.y*duckville.width+door.x, {x:door.tx,y:door.ty,map:door.tmap}]));
const game = require('./ufochase-engine')({
    isColliding:(x,y) => walls.has(y*duckville.width+x),
    getDoorDestination:(x,y) => doors.get(y*duckville.width+x)
});

function steps(run, count) {
    for (let i = 0; i < count; i++) game.tick(run);
}
function idleAt(actor, tile) {
    Object.assign(actor, {tile, to: tile, progress: 0, direction: null});
}
function meet(run, tile) {
    idleAt(run.player, tile);
    idleAt(run.ufos[0], tile);
    run.ufos[0].launch = 0;
    run.phase = 'playing';
    run.input = null;
}

test('every dot, potion and tunnel is reachable from the lobby-side spawn', () => {
    const run = game.create(), seen = new Set([game.spawn]);
    for (const tile of seen) for (const next of Object.values(game.neighbors[tile])) seen.add(next);
    for (const tile of [...run.dots,...run.potions,game.hangar]) expect(seen.has(tile)).toBe(true);
    expect(run.potions.size).toBe(4);
    const [top,bottom,left,right] = game.exits;
    for (const tile of seen) {
        const {x,y} = game.worldPoint(tile);
        expect(walls.has(y*duckville.width+x)).toBe(false);
    }
    expect(game.neighbors[top].up).toBe(bottom);
    expect(game.neighbors[bottom].down).toBe(top);
    expect(game.neighbors[left].left).toBe(right);
    expect(game.neighbors[right].right).toBe(left);
});

test('immediate reversal retraces the current edge and early turns wait for a junction', () => {
    const r = game.create();
    game.steer(r,'left'); steps(r,3);
    const before = game.point(r.player);
    game.steer(r,'right');
    expect(game.point(r.player)).toEqual(before);
    steps(r,3);
    expect(r.player.tile).toBe(game.spawn);
    game.steer(r,'left'); steps(r,2); game.steer(r,'down'); steps(r,30);
    expect(r.player.direction).toBe('down');
});

test('potions count ten active seconds, catch a UFO, then expire', () => {
    const r = game.create(), tile = [...r.potions][0];
    meet(r,tile); game.tick(r);
    expect(r).toMatchObject({power:300,lives:3});
    expect(r.score).toBeGreaterThanOrEqual(250);
    expect(r.ufos[0].tile).toBe(game.hangar);
    r.ufos.forEach(u => {u.launch = 10000;});
    steps(r,299);
    expect(r.power).toBe(1);
    game.tick(r);
    expect(r.power).toBe(0);
});

test('three hits end the run and lives preserve collectibles and score', () => {
    const r = game.create(); r.dots.add(game.spawn-1);
    for (let remaining = 2; remaining >= 0; remaining--) {
        meet(r,game.spawn-1); game.tick(r);
        expect(r.lives).toBe(remaining);
        expect(r.phase).toBe(remaining ? 'ready' : 'lost');
        expect(r.score).toBeGreaterThan(0);
        expect(r.dots.has(game.spawn-1)).toBe(false);
    }
    game.steer(r,'right'); game.tick(r);
    expect(r.phase).toBe('lost');
    expect(game.create().lives).toBe(3);
});

test('crossing two adjacent coin tiles gives one pickup and ten points on each arrival', () => {
    const run = game.create(), events = jest.fn();
    const first = game.neighbors[game.spawn].right, second = game.neighbors[first].right;
    run.dots = new Set([first,second]);
    game.steer(run,'right');
    function moveToNextTile() {
        for (let tick = 0; tick < 6; tick++) game.tick(run,events);
    }
    moveToNextTile();
    expect([...run.dots]).toEqual([second]);
    expect(run).toMatchObject({score:10,phase:'playing'});
    expect(events.mock.calls).toEqual([['gold',{...game.worldPoint(first),points:10}]]);
    events.mockClear();
    moveToNextTile();
    expect(run).toMatchObject({score:20,phase:'won'});
    expect(events.mock.calls).toEqual([['gold',{...game.worldPoint(second),points:10}]]);
});

test('last dot wins even on contact and a completed run cannot score twice', () => {
    const r = game.create(); r.dots = new Set([game.spawn-1]);
    meet(r,game.spawn-1); game.tick(r); game.tick(r);
    expect(r).toMatchObject({phase:'won',score:10,lives:3});
});

test('a single bonus cherry becomes available halfway, scores once and can expire', () => {
    const r = game.create();
    r.phase = 'playing';
    r.dots = new Set([...r.dots].slice(0,20));
    game.tick(r);
    const first = r.fruit;
    expect(first).toBeTruthy();
    idleAt(r.player,first.tile); game.tick(r);
    expect(r.score).toBeGreaterThanOrEqual(250);
    expect(r.fruit).toBeNull();
    game.tick(r); expect(r.fruit).toBeNull();
    const expired = game.create();
    expired.phase = 'playing'; expired.fruitOffered = true;
    expired.fruit = {tile:game.hangar,until:1};
    game.tick(expired); expect(expired.fruit).toBeNull();
});

test('independent cabinets replay identical input ticks deterministically', () => {
    function play() {
        const r = game.create(727);
        for (let i = 0; i < 700; i++) {
            if (i%37 === 0) game.steer(r,['right','down','left','up'][Math.floor(i/37)%4]);
            game.tick(r);
        }
        return r;
    }
    const a = play(), b = play();
    expect(a).toEqual(b);
    expect(a.dots).not.toBe(b.dots);
    expect(a.score).toBeGreaterThan(0);
});

test('each corner recharges after 30 seconds of active play and survives a lost life', () => {
    const run = game.create(), [first,second] = run.potions;
    const playAt = tile => {
        run.phase = 'playing';
        idleAt(run.player,tile);
        run.input = null;
    };
    playAt(first); game.tick(run);
    steps(run,19);
    playAt(second); game.tick(run);
    expect(run.recharge.get(second)-run.recharge.get(first)).toBe(20);
    meet(run,game.spawn); run.power = 0; game.tick(run);
    expect(run.phase).toBe('ready');
    steps(run,1200);
    expect(run.ticks).toBe(22);
    playAt(game.spawn);
    run.ufos.forEach(u => {u.launch=10000;});
    steps(run,878);
    expect(run.potions.has(first)).toBe(false);
    game.tick(run);
    expect(run.potions.has(first)).toBe(true);
    expect(run.potions.has(second)).toBe(false);
    steps(run,20);
    expect(run.potions.size).toBe(4);
    expect(run.recharge.size).toBe(0);
});

test('one pickup cue per collection and increasing rewards at the captured UFO position', () => {
    const run = game.create(), events = jest.fn();
    const [corner,anotherCorner] = run.potions;
    meet(run,corner);
    run.dots.add(corner);
    game.tick(run,events);
    expect(events.mock.calls.map(([type]) => type)).toEqual(['gold','potion','capture']);
    const first = events.mock.calls[2][1], position = game.worldPoint(corner);
    expect(events.mock.calls[0][1]).toMatchObject({...position,points:10});
    expect(events.mock.calls[1][1]).toMatchObject({...position,points:50});
    expect(first.points).toBe(200);
    expect(Math.abs(first.x-position.x)+Math.abs(first.y-position.y)).toBeLessThan(1);
    expect(run.ufos[0].tile).toBe(game.hangar);
    events.mockClear();
    game.tick(run,events);
    expect(events).not.toHaveBeenCalled();
    const before = run.score;
    for (let i=0;i<4;i++) {meet(run,corner);game.tick(run,events);}
    expect(events.mock.calls.map(([,capture])=>capture.points)).toEqual([400,800,1600,1600]);
    expect(run.score-before).toBe(4400);
    meet(run,anotherCorner);game.tick(run,events);
    expect(events.mock.calls.at(-1)).toEqual(['capture',expect.objectContaining({points:200})]);
    expect(run.captures).toBe(6);
    expect(game.create().captures).toBe(0);
});
