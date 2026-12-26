const {railPacket, railStep} = require('./relay-rail');
const {createScene} = require('./relay-factory');

const {ticket, whistle, switches, valves} = railPacket();
const [small, large, vent] = valves;
const boiler = [small, large, vent, small];
const yard = [switches[0], switches[2]];
const press = (state, [x,y], id) => railStep(state, [x,y+1], [x,y], id);
const follow = (state, route) => route.reduce((current, tile) => press(current,tile).state, state);

test('only a fresh neighbouring step can punch a ticket and both stations require it', () => {
    expect(railStep(undefined, undefined, ticket)).toBeUndefined();
    expect(railStep(undefined, ticket, ticket)).toBeUndefined();
    expect(railStep(undefined, [132,145], ticket)).toBeUndefined();
    expect(railStep(undefined, [132,142], [133,142])).toBeUndefined();
    for (const tile of [whistle, ...switches, ...valves]) {
        const action = press(undefined,tile);
        expect(action.message).toMatch(/ticket/);
        expect(action.state).toBeUndefined();
    }
    const issued = railStep(undefined, [131,142], ticket).state;
    expect(issued).toMatchObject({issued: true, pattern: [true,false,true]});
    expect(press(issued,ticket,2)).toBeUndefined();
});

test('the three ticket patterns can all be set, and a wrong switch can be undone', () => {
    const patterns = new Set();
    for (const id of [1,2,3]) {
        const issued = press(undefined,ticket,id).state;
        const {pattern} = issued;
        expect(pattern.filter(Boolean)).toHaveLength(2);
        patterns.add(String(pattern));
        const wrong = switches[pattern.indexOf(false)];
        const flipped = press(issued,wrong).state;
        expect(railPacket(flipped).pointsSet).toBe(false);
        const corrected = press(flipped,wrong).state;
        expect(corrected).toEqual(issued);
        const aligned = follow(corrected, switches.filter((_,i) => pattern[i]));
        expect(railPacket(aligned)).toMatchObject({pointsSet: true, points: pattern});
    }
    expect(patterns.size).toBe(3);
});

test('the boiler rejects a partial vent or overflow and can recover from full pressure', () => {
    const low = follow(undefined,[ticket,small]);
    expect(press(low,vent).state).toBeUndefined();
    expect(low.pressure).toBe(3);
    const full = follow(undefined,[ticket,large,large]);
    expect(railPacket(full)).toMatchObject({capacity: 10, pressure: 10});
    expect(press(full,small).state).toBeUndefined();
    expect(follow(full,[vent,vent,large]).pressure).toBe(7);
});

test.each([
    ['yard', yard, boiler, /boiler/],
    ['boiler', boiler, yard, /points/]
])('solving the %s first locks its controls, but both stations must be ready to start the train', (_, first, second, missing) => {
    const partial = follow(undefined,[ticket,...first]);
    expect(press(partial,first[0])).toBeUndefined();
    const early = press(partial,whistle);
    expect(early.message).toMatch(missing);
    expect(early.state).toBeUndefined();
    const ready = follow(partial,second);
    expect(railPacket(ready)).toMatchObject({running: false, pressure: 7, pointsSet: true});
    const running = press(ready,whistle).state;
    expect(running.running).toBe(true);
    for (const tile of [ticket,whistle,...switches,...valves]) expect(press(running,tile)).toBeUndefined();
});

test('a personal train survives a map transfer without changing another ticket, dispatch or the shared shift', () => {
    const a = {id: 1, x: 128, y: 20, hasEnteredGame: true, isBot: () => false};
    const b = {...a, id: 2, x: 132, y: 142};
    const world = {players: {a,b}, sendNotifications: jest.fn()};
    const scene = createScene(world);
    const packet = player => scene.packet(player).rendererExtensions[0].data;
    function step(player, x, y) {
        Object.assign(player, {x,y});
        scene.tick();
    }
    scene.tick();
    step(a,128,19);
    const dispatch = structuredClone(packet(a).dispatch);
    expect(dispatch.coolant.selected).toBe(0);
    step(a,132,142);
    const before = structuredClone(packet(a));
    step(a,...ticket);
    expect(packet(b).rail.issued).toBe(false);
    step(b,...ticket);
    const other = structuredClone(packet(b).rail);
    expect(other.pattern).not.toEqual(packet(a).rail.pattern);
    world.sendNotifications.mockClear();
    for (const [x,y] of [...yard,...boiler,whistle]) {
        step(a,x,y+1);
        step(a,x,y);
    }
    scene.tick();
    expect(packet(a).rail.running).toBe(true);
    expect(packet(b).rail).toEqual(other);
    expect(world.sendNotifications).toHaveBeenCalledWith(a, 'Train running.');
    expect(world.sendNotifications).not.toHaveBeenCalledWith(b, expect.anything());
    scene.forget(a);
    const returning = {...a, id: 3, x:132, y:142, sceneProgress: structuredClone(a.sceneProgress)};
    world.players.a = returning;
    scene.tick();
    const after = packet(returning);
    expect(after.rail).toMatchObject({running: true, pointsSet: true, pressure: 7, pattern: [true,false,true]});
    expect(after).toEqual({...before, rail: after.rail});
    step(returning,128,20);
    expect(packet(returning).dispatch).toEqual(dispatch);
});
