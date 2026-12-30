const {BOARDS, createLocks} = require('./relay-locks');

const directions = {u:[0,-1],r:[1,0],d:[0,1],l:[-1,0]};
const same = ([x,y],[a,b]) => x === a && y === b;

function tick(locks, ...moves) {
    return locks.resolve(new Map(moves.map(([id,from]) => [id,from])),
        new Map(moves.map(([id,,to]) => [id,to])));
}

function step(locks, from, to) {
    return tick(locks,['a',from,to]);
}

// Independently solved routes. Capitals push a crate; lowercase steps walk, including the exit route.
const proofs = [
    ['01',9,'uruUUdRdrUUluLLLddrrdL','dd'],
    ['02',12,'uluuluurDrRRurDldddllluUluRRRRddlUddlluuurRdrU','dddlld'],
    ['03',17,'urrruUUUUruLLLLrrdrdddlluRdrUUUruLLLrdrdddlllllluRrrrR','dlddld'],
    ['04',20,'ulUUluuluurrDLulDDDrRRldddrruuUllluurDldRddllUUUdrrRRUdRR','dddllld'],
    ['05',23,'ulllluRUdRdrUUllUluRRrrrRlllluurDldRDDldRRRuruUluRRlddrUUdddddlUU','ddlld'],
    ['06',29,'uluuurRRDrruulDrdLullldlddrrrrUUruLLLullddrUdlddrruRUruLLLUUluLrRRRllddlDrrrdddrUUruLLLulD','rrdddlld'],
    ['07',34,'uuruulUdrruulLrrrrruLruulDDDDDDrdLLLLllLLuuuUUUddrrrrruRdrruulDrdLLLLLllLdlUUUdddrdddrrrUUUdrruulLllL','ddddrrrdd'],
    ['08',39,'uuuurruLdrrruLruulllDlDurDDDrdLLLLrruruLLLdlUrrruuurrrDDLrrdLLLLLLLUUdddlUUUddrrrruurDrdLLLLLdlUdddrUU','ddrrrd'],
    ['09',46,'uuuuuuuuurrrDDDrruLLLLuurrrDDDDLrrdLLuLLrDDrdLLLlldlUUUUUruLdrrrruulDrdLLLrrDDDrdLllLdllUUUUUUUdRRlddlddrD','rrrrdd'],
    ['10',53,'uruRRdrUUruLllLLLLLLdlUUUruurrrdrrruullDldRRluurrdDDlddrrddlldlluRRRUruuLrdLLLLLLdlUUUUrurrdrrdDrdLLLLLdlUUUddrrrrrrddRdrUUruLllLLLLLdlU','rrrrrrddldld']
];

test.each(proofs)('room %s can be solved in %i pushes from the entrance and exited', (id,count,route,back) => {
    const board = BOARDS.find(b => b.id === id);
    const locks = createLocks([board]), [room] = locks.state;
    const left = room.entry[0] - board.rows.at(-1).indexOf('@'), top = room.entry[1] - board.rows.length + 1;
    let p = room.entry, pushes = 0;
    for (const [i,c] of [...route+back].entries()) {
        const [dx,dy] = directions[c.toLowerCase()];
        const to = [p[0]+dx,p[1]+dy];
        expect(board.rows[to[1]-top]?.[to[0]-left]).toMatch(/^[^#]$/);
        expect(room.crates.some(q => same(q,to))).toBe(c === c.toUpperCase());
        expect(locks.blockedSteps().some(([x,y,a,b]) => same(p,[x,y]) && same(to,[a,b]))).toBe(false);
        const before = room.crates;
        const result = step(locks,p,to);
        expect(result.blocked).toEqual([]);
        expect(result.solved).toEqual(i === route.length-1 ? [id] : []);
        if (room.crates !== before) pushes++;
        p = to;
    }
    expect(pushes).toBe(count);
    expect(room.solved).toBe(true);
    expect(room.crates).toEqual(expect.arrayContaining(room.goals));
    expect(p).toEqual(room.entry);
});

function arena(row, above = '#.......#', below = '#.......#') {
    return createLocks([{id:'test', entry:[4,4], reset:[6,5],
        rows:['#########',above,row,below,'####@####']}]);
}

test('bad approaches, chain pushes, walls and entry stay blocked while players may walk on controls', () => {
    const locks = arena('#.$$<++*#','#..*....#');
    for (const from of [[1,2],[1,1],[2,4]]) {
        expect(step(locks,from,[2,2]).blocked).toEqual(['a']);
    }
    expect(step(locks,[4,2],[5,2]).blocked).toEqual([]);
    expect(locks.state[0].crates).toEqual([[2,2],[3,2]]);
    expect(step(arena('#..$...*#','##.#....#'),[3,3],[3,2]).blocked).toEqual(['a']);
    expect(step(arena('#......*#',undefined,'#...$...#'),[4,2],[4,3]).blocked).toEqual(['a']);
});

test.each([
    ['#.$>...*#', [1,2],[2,2],[3,2]],
    ['#*...<$.#', [7,2],[6,2],[5,2]],
    ['#.$<...*#', [1,2],[2,2],null],
    ['#.$~~..*#', [1,2],[2,2],[5,2]],
    ['#.$~~#.*#', [1,2],[2,2],[4,2]],
    ['#.$~~+.*#', [1,2],[2,2],[4,2]],
    ['#.$~~<.*#', [1,2],[2,2],[4,2]]
])('push rules and the client prediction agree for %s', (row,from,to,end) => {
    const locks = arena(row);
    expect(locks.blockedSteps().some(([x,y,a,b]) => same(from,[x,y]) && same(to,[a,b]))).toBe(!end);
    expect(step(locks,from,to).blocked).toEqual(end ? [] : ['a']);
    if (end) expect(locks.state[0].crates).toContainEqual(end);
});

test('a crate opens the adjacent gate before leaving the switch and can leave a closed gate', () => {
    const locks = arena('#.$=+*..#');
    expect(locks.state[0].specials).toEqual([[3,2,'='],[4,2,'+']]);
    for (const x of [2,3,4]) expect(step(locks,[x-1,2],[x,2]).blocked).toEqual([]);
    expect(locks.state[0].solved).toBe(true);
    expect(step(locks,[4,2],[5,2]).blocked).toEqual(['a']);
    const closed = arena('#.$+*=..#');
    expect(tick(closed,['a',[1,2],[2,2]],['b',[5,2],[5,2]]).blocked).toEqual(['a']);
});

test('concurrent pushes reserve one crate or destination once and permit independent pushes', () => {
    const left = ['a',[1,2],[2,2]], right = ['b',[5,2],[4,2]];
    const locks = arena('#.$.$.**#');
    expect(tick(locks,left,right).blocked).toEqual(['b']);
    expect(locks.state[0].crates).toEqual([[3,2],[4,2]]);
    const duplicate = arena('#.$....*#');
    expect(tick(duplicate,left,['b',[2,1],[2,2]]).blocked).toEqual(['b']);
    expect(duplicate.state[0].crates).toEqual([[3,2]]);
    const concurrent = arena('#.$..$**#');
    expect(tick(concurrent,left,['b',[4,2],[5,2]]).blocked).toEqual([]);
    expect(concurrent.state[0].crates).toEqual([[3,2],[6,2]]);
});

test('a slide cannot pass through a teammate or use them as a brake', () => {
    const locks = arena('#.$~~~.*#');
    for (const x of [3,4,5,6]) {
        expect(tick(locks,['a',[1,2],[2,2]],['b',[x,2],[x,2]]).blocked).toEqual(['a']);
    }
    expect(step(locks,[1,2],[2,2]).blocked).toEqual([]);
    expect(locks.state[0].crates).toEqual([[6,2]]);
});

test('a push cannot wall off its pusher or a teammate from the exit', () => {
    const trap = arena('##.$..*.#','#########','####.####');
    expect(step(trap,[2,2],[3,2]).blocked).toEqual(['a']);
    const locks = arena('##.$..*.#','#########','###..####');
    expect(tick(locks,['a',[2,2],[3,2]],['b',[6,2],[6,2]]).blocked).toEqual(['a']);
    expect(step(locks,[2,2],[3,2]).blocked).toEqual([]);
});

test('reset needs a fresh step onto the plate and cannot interrupt a teammate', () => {
    const locks = arena('#.$*....#');
    const reset = ['a',[5,5],[6,5]];
    expect(tick(locks,reset,['b',[1,2],[2,2]])).toMatchObject({busy:['a'],solved:['test']});
    expect(tick(locks,reset,['b',[2,2],[2,2]]).busy).toEqual(['a']);
    for (const from of [undefined,[6,5],[1,1]]) expect(step(locks,from,[6,5]).reset).toEqual([]);
    expect(locks.state[0].solved).toBe(true);
    expect(tick(locks,reset).reset).toEqual(['test']);
    expect(locks.state[0]).toMatchObject({crates:[[2,2]],solved:false});
});

test.each([['^',-1], ['v',1]])('an arrow permits entry only in the %s direction', (symbol,dy) => {
    const control = '#..'+symbol+'....#';
    const locks = arena('#..$...*#',control,control);
    expect(step(locks,[3,2+dy],[3,2]).blocked).toEqual(['a']);
    expect(step(locks,[3,2-dy],[3,2]).blocked).toEqual([]);
    expect(locks.state[0].crates).toEqual([[3,2+dy]]);
});

test('one player can reset a room while a teammate pushes in another', () => {
    const locks = createLocks(), [a,b] = locks.state;
    const initial = a.crates, start = b.crates, steps = locks.blockedSteps();
    const below = ([x,y]) => [x,y+1];
    step(locks,below(initial[0]),initial[0]);
    expect(a.crates).not.toEqual(initial);
    expect(locks.blockedSteps()).not.toEqual(steps);
    const events = tick(locks,['a',below(a.reset),a.reset],['b',below(start[0]),start[0]]);
    expect(events).toMatchObject({reset:[a.id],blocked:[],busy:[]});
    expect(a.crates).toEqual(initial);
    expect(b.crates).not.toEqual(start);
    expect(createLocks().state[1].crates).toEqual(start);
});

test('a held push stops before the wall even while the last push is in flight', () => {
    const locks=createLocks([BOARDS[4]]);
    for (let x=14; x<20; x++) {
        const from=[x,96], to=[x+1,96];
        expect(locks.blockedSteps(from)).not.toContainEqual([...to,x+2,96]);
        expect(step(locks,from,to).blocked).toEqual([]);
    }
    const before=[20,96], last=[21,96], wall=[22,96];
    expect(locks.blockedSteps(before)).not.toContainEqual([...before,...last]);
    expect(locks.blockedSteps(before)).toContainEqual([...last,...wall]);
    expect(locks.blockedSteps([21,95])).not.toContainEqual([...last,...wall]);
    expect(step(locks,before,last).blocked).toEqual([]);
    expect(locks.blockedSteps(last)).toContainEqual([...last,...wall]);
});

test('one more push is prevented on completion but remains possible behind sliding cargo', () => {
    expect(arena('#.$*....#').blockedSteps([1,2])).toContainEqual([2,2,3,2]);
    expect(arena('#.$~~*..#').blockedSteps([1,2])).not.toContainEqual([2,2,3,2]);
});
