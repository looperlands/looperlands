const {createScene} = require('./relay-factory');

function factory() {
    const a = {id: 1, x: 128, y: 19, hasEnteredGame: true, isBot: () => false};
    const b = {...a, id: 2};
    const world = {players: {a,b}, sendNotifications: jest.fn()};
    const scene = createScene(world);
    const packet = (player = a) => scene.packet(player).rendererExtensions[0].data;
    const dispatch = player => packet(player).dispatch;
    function move(x, y, player = a) {
        Object.assign(player, {x,y});
        scene.tick();
    }
    function press([x,y], player = a) {
        move(x,y+1,player);
        move(x,y,player);
    }
    scene.tick();
    return {scene, world, packet, dispatch, a, b, move, press};
}

test('dispatch controls require a fresh neighbouring step and keep personal progress across map changes', () => {
    const {scene, world, packet, dispatch, a, b, move, press} = factory();
    const {coolant,signal} = dispatch();
    expect(coolant.selected).toBeNull();
    move(...signal.pads[0]); // A jump onto a switch is not a press.
    expect(dispatch().signal).toEqual(signal);
    press(coolant.pads[0]);
    scene.tick();
    expect(dispatch().coolant.selected).toBe(0);
    expect(dispatch(b).coolant).toEqual(coolant);
    press(signal.pads[2],b);
    expect(dispatch().signal).toEqual(signal);
    expect(dispatch(b).signal.lights).toEqual([false,true,true, true,true,false, false,true,false]);
    move(56,42);
    expect(dispatch()).toBeUndefined();
    expect(packet().round).toBe(1);
    scene.forget(a);
    world.players.a = {...a, id: 3, sceneProgress: structuredClone(a.sceneProgress), x: 134, y: 19};
    scene.tick();
    expect(dispatch(world.players.a).coolant).toMatchObject({selected: 0, levels: [8,0,0]});
    expect(dispatch(b).coolant).toEqual(coolant);
});

test('pouring respects both tanks, rejects empty sources and full targets, and each bank resets separately', () => {
    const {dispatch, press} = factory();
    const {coolant,signal} = dispatch();
    const [left,middle,right] = coolant.pads;
    press(right);
    expect(dispatch().coolant).toEqual(coolant);
    press(left);
    press(left);
    expect(dispatch().coolant).toEqual(coolant);
    press(left);
    press(middle);
    press(left);
    press(middle);
    expect(dispatch().coolant).toMatchObject({levels: [3,5,0], selected: 0});
    press(right);
    press(middle);
    press(left);
    expect(dispatch().coolant).toMatchObject({levels: [5,0,3], selected: null});
    press(signal.pads[4]);
    const changed = dispatch().signal;
    expect(changed.lights).toEqual([false,true,false, false,false,false, false,false,false]);
    press(left);
    press(coolant.reset);
    expect(dispatch()).toMatchObject({coolant, signal: changed});
    press(left);
    press(signal.reset);
    expect(dispatch()).toMatchObject({coolant: {selected: 0}, signal});
});

test('three different flights work in either order and launch once without restarting the shared shift', () => {
    const {dispatch, packet, press, b, world} = factory();
    const initial = dispatch();
    const ab = [0,1], bc = [1,2], ca = [2,0];
    const routes = [
        {pours: [ab,bc,ca,bc,ab,bc,ca], switches: [0,2,4,7]},
        {pours: [ab,bc,ca,bc,ca,bc,ab,bc,ca], switches: [0,2,4,5,7]},
        {pours: [ab,bc,ca,bc,ab,bc,ca,bc,ab,bc,ca], switches: [0,1,3,4,6,8]}
    ];
    for (const [i,route] of routes.entries()) {
        const {launch,replay,coolant,signal} = dispatch();
        const tanks = route.pours.flat().map(index => coolant.pads[index]);
        const switches = route.switches.map(index => signal.pads[index]);
        const [first,second] = i % 2 ? [switches,tanks] : [tanks,switches];
        expect(dispatch()).toMatchObject({round: i+1, launchedAt: null, coolant: {solved: false}, signal: {solved: false}});
        for (const tile of first) press(tile);
        press(launch);
        press(replay);
        expect(dispatch()).toMatchObject({round: i+1, launchedAt: null});
        for (const tile of second) press(tile);
        press(coolant.reset);
        press(signal.reset);
        expect(dispatch()).toMatchObject({coolant: {solved: true, levels: coolant.target}, signal: {solved: true}});
        press(launch);
        const launched = dispatch();
        expect(launched.launchedAt).toEqual(expect.any(Number));
        world.sendNotifications.mockClear();
        press(launch);
        expect(world.sendNotifications).not.toHaveBeenCalled();
        expect(dispatch()).toEqual(launched);
        press(replay);
        expect(dispatch(b)).toEqual(initial);
        expect(packet()).toMatchObject({round: 1, awake: false, bridge: false});
    }
    expect(dispatch()).toEqual({...initial, round: 4, delivered: 3});
});
