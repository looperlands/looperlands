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
    expect(events).toEqual(expect.arrayContaining([
        expect.objectContaining({type: 'bumper', points: expect.any(Number)}),
        expect.objectContaining({type: 'drain', balls: 2})
    ]));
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
