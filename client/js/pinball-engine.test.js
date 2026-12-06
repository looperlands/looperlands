const {PinballEngine, BALL_RADIUS} = require('./pinball-engine');
const {BOARD_HEIGHT, PLUNGER, PINBALL_TABLES} = require('./pinball-tables');

const [orbit, forge, undertow] = Object.values(PINBALL_TABLES);

function advance(engine, seconds) {
    for (let frame = 0; frame < Math.round(60 * seconds); frame++) engine.step(1 / 60);
}

function launch(engine) {
    engine.setLaunch(true);
    engine.setLaunch(false);
}

function place(engine, x, y, vx = 0, vy = 0) {
    Object.assign(engine.ball, {x, y, vx, vy});
}

function rollOver(engine, lane) {
    place(engine, lane.x, lane.y);
    engine.step(1 / 60);
}

function hit(engine, target) {
    place(engine, target.x, target.y - target.radius - BALL_RADIUS - 1, 0, 560);
    engine.step(1 / 60);
}

function loseBall(engine) {
    place(engine, 155, BOARD_HEIGHT + BALL_RADIUS, 0, 300);
    engine.step(1 / 60);
}

it.each(Object.values(PINBALL_TABLES))('launches into $name, hits features and reaches a working drain', table => {
    const events = [];
    const engine = new PinballEngine(table, event => events.push(event));
    launch(engine);
    for (let frame = 0; engine.phase === 'playing' && frame < 60 * 45; frame++) engine.step(1 / 60);
    expect(engine).toMatchObject({phase: 'ready', balls: 2});
    expect(engine.ball).toMatchObject(PLUNGER);
    expect(engine.score).toBeGreaterThan(0);
    expect(events.some(event => ['bumper', 'lane', 'target', 'route'].includes(event.type) && event.points > 0)).toBe(true);
    expect(events).toContainEqual(expect.objectContaining({type: 'gate'}));
    expect(events).toContainEqual(expect.objectContaining({type: 'drain', balls: 2}));
});

it('charges a held plunger and ignores an interrupted launch', () => {
    const engine = new PinballEngine(orbit);
    engine.setLaunch(true);
    advance(engine, 0.4);
    expect(engine).toMatchObject({phase: 'ready', launchHeld: true});
    expect(engine.charge).toBeCloseTo(0.51, 2);
    engine.cancelLaunch();
    engine.setLaunch(false);
    expect(engine).toMatchObject({phase: 'ready', charge: 0});
    engine.setLaunch(true);
    advance(engine, 1);
    engine.setLaunch(false);
    expect(engine).toMatchObject({phase: 'playing', charge: 0, ball: {vy: -1170}});
});

it('records three drains and one game over, with one opportunity for a fast auto-save per ball', () => {
    const events = [];
    const engine = new PinballEngine(orbit, event => events.push(event));
    for (const balls of [3, 2, 1]) {
        launch(engine);
        loseBall(engine);
        expect(engine).toMatchObject({phase: 'playing', balls, ballSave: 0});
        loseBall(engine);
        expect(engine.balls).toBe(balls - 1);
    }
    expect(engine.phase).toBe('over');
    expect(events.filter(event => event.type === 'save')).toHaveLength(3);
    expect(events.filter(event => event.type === 'over')).toEqual([expect.objectContaining({balls: 0})]);
    launch(engine);
    expect(engine.phase).toBe('over');
    engine.restart();
    expect(engine).toMatchObject({phase: 'ready', balls: 3, score: 0});
});

it('uses a moving flipper to transfer power back up the playfield', () => {
    const events = [];
    const engine = new PinballEngine(orbit, event => events.push(event));
    launch(engine);
    place(engine, 130, 452, 0, 100);
    engine.setFlipper('left', true);
    advance(engine, 0.1);
    expect(engine.ball.vy).toBeLessThan(-800);
    expect(engine.flippers[0].y2).toBeLessThan(engine.flippers[0].y);
    expect(events).toContainEqual(expect.objectContaining({type: 'flip-hit', side: 'left'}));
});

it('nudges the ball, cools down and locks the flippers and scoring on rapid slaps', () => {
    const events = [];
    const engine = new PinballEngine(orbit, event => events.push(event));
    launch(engine);
    place(engine, 145, 385, 0, 10);
    engine.nudge(-1);
    expect(engine.ball).toMatchObject({vx: -175, vy: -155});
    expect(engine.tilt).toBeCloseTo(0.44);
    engine.nudge(1);
    expect(engine.tilt).toBeCloseTo(0.44);
    advance(engine, 1.6);
    expect(engine.tilt).toBe(0);

    for (let tap = 0; tap < 3; tap++) {
        engine.nudge(0);
        advance(engine, 0.23);
    }
    expect(engine).toMatchObject({tilt: 1, tilted: true, ballSave: 0});
    const score = engine.score;
    hit(engine, orbit.bumpers[0]);
    engine.setFlipper('left', true);
    advance(engine, 0.1);
    expect(engine.flippers[0].y2).toBeGreaterThan(engine.flippers[0].y);
    expect(engine.score).toBe(score);
    expect(events.filter(event => event.type === 'tilt')).toHaveLength(1);
    loseBall(engine);
    expect(engine).toMatchObject({tilt: 0, tilted: false, balls: 2});
});

it('lights each orbit once per visit and requires three distinct laps inside the combo window', () => {
    const events = [];
    const engine = new PinballEngine(orbit, event => events.push(event));
    launch(engine);
    rollOver(engine, orbit.lanes[0]);
    rollOver(engine, orbit.lanes[0]);
    expect(engine.progress).toBe(1);
    expect(events.filter(event => event.type === 'lane')).toHaveLength(1);
    for (let frame = 0; frame < 60 * orbit.mode.combo + 1; frame++) {
        place(engine, 155, 430, 0, 130);
        engine.step(1 / 60);
    }
    expect(engine.progress).toBe(0);
    orbit.lanes.forEach(lane => rollOver(engine, lane));
    expect(engine).toMatchObject({progress: 3, multiplier: 2});
    const score = engine.score;
    hit(engine, orbit.bumpers[0]);
    expect(engine.score - score).toBe(orbit.bumpers[0].points * 2);
});

it('drops each rune once and activates the forge when all four are down', () => {
    const engine = new PinballEngine(forge);
    launch(engine);
    hit(engine, forge.targets[0]);
    expect(engine.targetHits.has(0)).toBe(true);
    const score = engine.score;
    hit(engine, forge.targets[0]);
    expect(engine.score).toBe(score);
    forge.targets.slice(1).forEach(target => hit(engine, target));
    expect(engine).toMatchObject({progress: 4, multiplier: 3});
});

it('only opens the Undertow treasure after both tide lanes have been lit', () => {
    const engine = new PinballEngine(undertow);
    launch(engine);
    hit(engine, undertow.targets[0]);
    expect(engine.progress).toBe(0);
    undertow.lanes.forEach(lane => rollOver(engine, lane));
    expect(engine).toMatchObject({progress: 2, multiplier: 1});
    for (let frame = 0; frame < 30; frame++) {
        place(engine, 155, 430, 0, 130);
        engine.step(1 / 60);
    }
    hit(engine, undertow.targets[0]);
    expect(engine).toMatchObject({progress: 3, multiplier: 2});
});

const emptyField = {...orbit, walls: [], bumpers: [], targets: [], lanes: [], routes: [], skillShot: null};
const route = {
    id: 'test-route', name: 'Test route', points: 100, window: 0.6,
    shots: [{x: 40, y: 180, radius: 16}, {x: 100, y: 180, radius: 16}, {x: 170, y: 180, radius: 16}],
    reward: {name: 'Route bonus', points: 900, duration: 0.7, multiplier: 3}
};

it('lights ordered route waypoints on entry and resets progress when the shot window runs out', () => {
    const events = [];
    const engine = new PinballEngine({...emptyField, routes: [route]}, event => events.push(event));
    const [first, second, last] = route.shots;
    launch(engine);
    rollOver(engine, last);
    expect(engine.routeStates[0].next).toBe(0);
    rollOver(engine, first);
    rollOver(engine, first);
    rollOver(engine, last);
    expect(engine.routeStates[0]).toMatchObject({next: 1, completions: 0});
    expect(events.filter(event => event.type === 'route').map(event => event.step)).toEqual([1]);

    advance(engine, 0.7);
    expect(engine.routeStates[0]).toMatchObject({next: 0, remaining: 0});
    rollOver(engine, second);
    expect(engine.routeStates[0].next).toBe(0);

    route.shots.forEach(shot => rollOver(engine, shot));
    expect(engine.routeStates[0]).toMatchObject({next: 0, remaining: 0, completions: 1});
    expect(engine.special).toMatchObject({name: route.reward.name, multiplier: 3});
    expect(engine.score).toBe(1300);
    expect(events.filter(event => event.type === 'route').map(event => event.step)).toEqual([1, 1, 2, 3]);
    expect(events.filter(event => event.type === 'special')).toEqual([
        expect.objectContaining({label: route.reward.name, points: 900})
    ]);
    engine.startMode(last);
    expect(engine.multiplier).toBe(3);
    advance(engine, 0.8);
    expect(engine.special).toBeNull();
    expect(engine.multiplier).toBe(2);
});

it('applies instant route specials without replacing a timed multiplier', () => {
    const kicker = {...route, shots: route.shots.slice(0, 1), reward: {name: 'Kickback', points: 300, kick: {vx: 150, vy: -590}}};
    const save = {...route, shots: route.shots.slice(1, 2), reward: {name: 'Second chance', repeatName: 'Jackpot', points: 500, ballSave: 8}};
    const events = [];
    const engine = new PinballEngine({...emptyField, routes: [kicker, save]}, event => events.push(event));
    launch(engine);
    loseBall(engine);
    expect(engine.ballSave).toBe(0);
    engine.special = {name: 'Turbo', remaining: 5, duration: 5, multiplier: 4};
    rollOver(engine, kicker.shots[0]);
    expect(engine.ball.vx).toBe(150);
    expect(engine.ball.vy).toBeLessThan(-570);
    expect(engine.special.name).toBe('Turbo');

    rollOver(engine, save.shots[0]);
    expect(engine.ballSave).toBeGreaterThan(7.9);
    loseBall(engine);
    expect(engine).toMatchObject({phase: 'playing', balls: 3, ballSave: 0});
    rollOver(engine, save.shots[0]);
    expect(engine.ballSave).toBe(0);
    expect(events[events.length - 1]).toMatchObject({type: 'special', label: 'Jackpot', points: 500, ballSave: 0});
    loseBall(engine);
    expect(engine).toMatchObject({phase: 'ready', balls: 2, special: null, routeSaveEarned: false});
});

it('awards the skill light once per launch, expires it, and does not reopen it on a saved ball', () => {
    const lane = {x: 90, y: 280, radius: 18, label: 'Launch Lane', points: 100};
    const table = {...emptyField, lanes: [lane], skillShot: {lane: 0, points: 2400, seconds: 0.5}};
    const events = [];
    const engine = new PinballEngine(table, event => events.push(event));
    launch(engine);
    rollOver(engine, lane);
    expect(engine.skillShotTime).toBe(0);
    rollOver(engine, {x: 160, y: 300});
    rollOver(engine, lane);
    expect(engine.score).toBe(2600);
    expect(events.filter(event => event.type === 'light')).toHaveLength(1);
    loseBall(engine);
    expect(engine.skillShotTime).toBe(0);
    rollOver(engine, lane);
    expect(events.filter(event => event.type === 'skill-shot')).toHaveLength(1);

    loseBall(engine);
    launch(engine);
    place(engine, 160, 300);
    advance(engine, 0.6);
    rollOver(engine, lane);
    expect(events.filter(event => event.type === 'skill-shot')).toHaveLength(1);
});

it.each(Object.values(PINBALL_TABLES))('can hit the lit $name skill lane from the shooter', table => {
    let scored = false;
    const engine = new PinballEngine(table, event => { if (event.type === 'skill-shot') scored = true; });
    for (let charge = 0; charge <= 10 && !scored; charge++) {
        engine.restart();
        engine.launch(charge / 10);
        advance(engine, table.skillShot.seconds);
    }
    expect(scored).toBe(true);
});

it('emits an impact cue when a falling ball hits an unpowered flipper', () => {
    const events = [];
    const engine = new PinballEngine({...emptyField, flippers: [{side: 'left', x: 99}]}, event => events.push(event));
    launch(engine);
    place(engine, 125, 465, 0, 360);
    engine.step(1 / 60);
    expect(events).toContainEqual(expect.objectContaining({type: 'flipper-contact', side: 'left', points: 0}));
    expect(engine.score).toBe(0);
});

it('uses authored flipper dimensions and moves auxiliary flippers with their side', () => {
    const positions = [
        {side: 'left', x: 90, y: 453, length: 42},
        {side: 'right', x: 220, y: 465, length: 47},
        {side: 'right', x: 225, y: 300, length: 29}
    ];
    const events = [];
    const engine = new PinballEngine({...emptyField, flippers: positions}, event => events.push(event));
    engine.setFlipper('right', true);
    advance(engine, 0.2);
    expect(engine.flippers.map(flipper => flipper.held)).toEqual([false, true, true]);
    for (const [index, flipper] of engine.flippers.entries()) {
        expect(flipper).toMatchObject(positions[index]);
        expect(Math.hypot(flipper.x2 - flipper.x, flipper.y2 - flipper.y)).toBeCloseTo(positions[index].length);
    }
    expect(events.filter(event => event.type === 'flipper').map(event => event.index)).toEqual([1, 2]);
    engine.setFlipper('right', false);
    expect(engine.flippers.every(flipper => !flipper.held)).toBe(true);
});

it.each(Object.values(PINBALL_TABLES))('gives $name players more reaction time without delaying the flippers', table => {
    const events = [];
    const engine = new PinballEngine(table, event => events.push(event));
    const [left] = engine.flippers;
    launch(engine);
    place(engine, left.x + 24, 375, 0, 430);

    // All three original tables had already bounced this controlled return by 200 ms.
    advance(engine, 0.2);
    expect(events.some(event => event.type === 'flipper-contact')).toBe(false);
    engine.setFlipper('left', true);
    advance(engine, 0.05);
    expect(left.y2).toBeLessThan(left.y);
    expect(events).toContainEqual(expect.objectContaining({type: 'flip-hit', side: 'left'}));
    expect(engine.ball.vy).toBeLessThan(-500);
    expect(engine.ballSave).toBeCloseTo(4.75);
});
