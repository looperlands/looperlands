const {createShift} = require('./relay-shift');

function enter(shift, x, y, now = 0, players = new Map()) {
    return shift.step('a', [x, y + 1], [x, y], now, players);
}

function push(shift, name, dx, dy) {
    const [x, y] = shift.state[name];
    shift.step('a', [x - dx, y - dy], [x, y], 0);
}

function extendBridge(shift) {
    const [x, y] = shift.state.box;
    if (y !== 83) push(shift, 'box', 0, 83 - y);
    for (let i = x; i < 60; i++) push(shift, 'box', 1, 0);
    expect(shift.state.bridge).toBe(true);
}

function dock(shift) {
    const [x, y] = shift.state.cell;
    if (y === 83) push(shift, 'cell', 0, -1);
    for (let i = x; i < 78; i++) push(shift, 'cell', 1, 0);
    push(shift, 'cell', 0, 83 - shift.state.cell[1]);
    expect(shift.state.cell).toEqual([78, 83]);
}

function restorePower(shift) {
    dock(shift);
    [82, 86, 90].forEach((x, i) => {
        if (shift.state.target & (1 << i)) enter(shift, x, 83);
    });
    expect(shift.state.power).toBe(true);
}

function linkOptics(shift) {
    const y = shift.state.round % 2 ? 107 : 113;
    for (const [x, row] of [[32, 110], [32, y], [24, y], [24, 110]]) enter(shift, x, row);
    expect(shift.state.beam).toEqual([[35, 110], [32, 110], [32, y], [24, y], [24, 110], [16, 110]]);
    expect(shift.state.light).toBe(true);
}

function fitParts(shift, start = 0) {
    extendBridge(shift);
    restorePower(shift);
    shift.state.order.forEach((item, lane) => {
        const now = start + lane * 11000;
        enter(shift, 80 + item * 6, 108, now);
        enter(shift, 54 + lane * 8, 115, now + 7000);
        shift.tick(now + 10200, new Map());
    });
    expect(shift.state.installed).toEqual(shift.state.order);
}

function press(shift, x, now) {
    const players = new Map([['a',[x,115]]]);
    const message = enter(shift, x, 115, now, players);
    shift.tick(now, players);
    shift.tick(now+50, new Map());
    return message;
}

function assemble(shift, start = 0) {
    fitParts(shift, start);
    const [park,lift] = shift.state.round % 2 ? [52,56] : [56,52];
    [park,park,lift,lift,lift,lift].forEach((x,i) => press(shift,x,start+21300+100*i));
    expect(shift.state.belts.delivered).toBe(true);
    linkOptics(shift);
}

test('the lift waits for the parking catch, then reversing leaves the crate in place', () => {
    const shift = createShift();
    fitParts(shift);
    const {belts, mirrors} = shift.state;
    const before = [...mirrors];
    enter(shift,32,110);
    expect(mirrors).toEqual(before);
    press(shift,56,22000);
    expect(press(shift,56,23000)).toMatch(/locked/);
    expect(belts).toMatchObject({crate:56, cell:56, delivered:false});
    for (let i=0;i<3;i++) press(shift,52,24000+i*500);
    expect(belts).toMatchObject({crate:50,cell:50});
    expect(press(shift,52,26000)).toMatch(/stop/);
    for (let i=0;i<4;i++) press(shift,56,27000+i*500);
    press(shift,52,30000);
    expect(belts).toMatchObject({crate:50,cell:58,delivered:true});
});

test('opposite players cancel, and two feet on one end count as a single press until released', () => {
    const shift = createShift();
    fitParts(shift);
    const {belts} = shift.state;
    const players = new Map([['a',[52,115]],['b',[56,115]]]);
    for (const [id,tile] of players) shift.step(id,[tile[0],116],tile,22000,players);
    shift.tick(22000,players);
    expect(belts.cell).toBe(54);
    shift.tick(23000,new Map());
    players.set('b',[52,115]);
    for (const [id,tile] of players) shift.step(id,[51,116],tile,24000,players);
    shift.tick(24000,players);
    players.delete('a');
    shift.tick(25000,players);
    enter(shift,52,115,26000,players);
    expect(belts).toMatchObject({crate:52,cell:52});
    shift.tick(27000,new Map());
    press(shift,52,28000);
    expect(belts.crate).toBe(50);
});

test('pushes require adjacent cardinal steps, respect rails and can be reset until solved', () => {
    const shift = createShift();
    for (const from of [[53, 83], [51, 83], [52, 82]]) shift.step('a', from, [53, 83], 0);
    expect(shift.state.box).toEqual([53, 83]);
    for (let i = 0; i < 5; i++) push(shift, 'box', 0, 1);
    expect(shift.state.box).toEqual([53, 86]);
    enter(shift, 48, 86);
    expect(shift.state.box).toEqual([53, 83]);
    extendBridge(shift);
    enter(shift, 48, 86);
    expect(shift.state.box).toEqual([60, 83]);
    expect(shift.state.power).toBe(false);
});

test('cell detours around obstacles, only a docked cell powers switches and matching voltage latches', () => {
    const shift = createShift();
    extendBridge(shift);
    enter(shift, 82, 83);
    expect(shift.state.volts).toBe(0);
    for (let i = 0; i < 4; i++) push(shift, 'cell', 1, 0);
    expect(shift.state.cell).toEqual([74, 83]);
    enter(shift, 69, 86);
    expect(shift.state.cell).toEqual([72, 83]);
    dock(shift);
    enter(shift, 86, 83);
    shift.step('a', [86, 83], [86, 83], 0);
    expect(shift.state.volts).toBe(2);
    enter(shift, 86, 83);
    enter(shift, 90, 83);
    enter(shift, 82, 83);
    enter(shift, 82, 83);
    enter(shift, 69, 86);
    expect(shift.state).toMatchObject({volts: 5, power: true, bridge: true, cell: [78, 83]});
});

test('the shared crane rejects missing prerequisites, unordered, concurrent and duplicate parts', () => {
    const shift = createShift();
    enter(shift, 80, 108);
    expect(shift.state.cargo).toBeNull();
    extendBridge(shift);
    enter(shift, 80, 108);
    expect(shift.state.cargo).toBeNull();
    restorePower(shift);
    enter(shift, 92, 108);
    expect(shift.state.cargo).toBeNull();
    enter(shift, 86, 108);
    shift.step('b', [80, 107], [80, 108], 1);
    shift.tick(2999, new Map());
    expect(shift.state.cargo).toEqual({item: 1, phase: 'hoist', since: 0, lane: null});
    shift.tick(3000, new Map());
    enter(shift, 54, 115, 6999);
    expect(shift.state.cargo.phase).toBe('belt');
    shift.tick(7100, new Map());
    expect(shift.state.cargo).toMatchObject({phase: 'wait', since: 7000});
    enter(shift, 54, 115, 8000);
    expect(shift.state.cargo.phase).toBe('sort');
    shift.tick(10000, new Map());
    expect(shift.state.cargo.phase).toBe('return');
    shift.tick(12000, new Map());
    expect(shift.state.cargo).toEqual({item: 1, phase: 'wait', since: 12000, lane: null});
    shift.step('b', [62, 114], [62, 115], 12500);
    shift.tick(15699, new Map());
    expect(shift.state.cargo.phase).toBe('arm');
    expect(shift.state.installed).toEqual([]);
    shift.tick(15700, new Map());
    enter(shift, 86, 108, 16000);
    expect(shift.state.installed).toEqual([1]);
    expect(shift.state.cargo).toBeNull();
});

test('one player can leave a delayed, persistent echo and stand on the opposite plate', () => {
    const shift = createShift();
    enter(shift, 32, 85);
    expect(shift.state.echo).toBeNull();
    assemble(shift);
    enter(shift, 32, 85, 22000);
    shift.step('b', [33, 85], [32, 85], 22000);
    shift.step('b', [20, 83], [20, 82], 22001);
    expect(shift.state.echo.track).toEqual([[32, 85]]);
    shift.forget('a');
    expect(shift.state.echo).toBeNull();
    enter(shift, 32, 85, 23000);
    for (let x = 31; x >= 20; x--) shift.step('a', [x + 1, 85], [x, 85], 24000 + (31 - x) * 180);
    for (let y = 84; y >= 82; y--) shift.step('a', [20, y + 1], [20, y], 27000 + (84 - y) * 180);
    shift.forget('a');
    expect(shift.state.echo.since).toBe(27360);
    const players = new Map([['a', [20, 88]]]);
    shift.tick(27360 + 15 * 180 - 1, players);
    expect(shift.state.awake).toBe(false);
    shift.tick(60000, players);
    expect(shift.state.awake).toBe(true);
    expect(shift.tick(60100, players)).toBeUndefined();
});

test('two players can wake the core in every layout and must clear the bridge before replay', () => {
    const shift = createShift();
    const state = shift.state;
    const players = new Map([['a', [20, 82]], ['b', [20, 88]]]);
    const orders = new Set(), targets = new Set();
    for (let round = 1; round <= 6; round++) {
        const now = round * 30000;
        shift.tick(now, players);
        enter(shift, 19, 85, now, players);
        expect(state).toMatchObject({round, bridge: false, power: false, awake: false, light: false, installed: [], belts: null, echo: null});
        expect(state.beam.at(-1)).toEqual([28, round % 2 ? 113 : 107]);
        orders.add(state.order.join(','));
        targets.add(state.target);
        assemble(shift, now);
        shift.tick(now + 22000, players);
        expect(state.awake).toBe(true);
        players.set('a', [19, 85]);
        for (const x of [59, 60, 65, 66]) {
            players.set('b', [x, 83]);
            expect(enter(shift, 19, 85, now + 23000, players)).toMatch(/bridge/);
            expect(state.round).toBe(round);
            expect(state.bridge).toBe(true);
        }
        players.set('b', [67, 83]);
        enter(shift, 19, 85, now + 24000, players);
        expect(state.round).toBe(round + 1);
        players.set('a', [20, 82]);
        players.set('b', [20, 88]);
    }
    expect(orders.size).toBe(6);
    expect(targets.size).toBe(3);
});

test('reaching an inactive control never advances a later factory stage', () => {
    const shift=createShift();
    const before=shift.state.mirrors.slice();
    push(shift,'cell',1,0);
    enter(shift,32,110);
    expect(shift.state.cell).toEqual([72,83]);
    expect(shift.state.mirrors).toEqual(before);
});
