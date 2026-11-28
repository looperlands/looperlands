const heats = require('./winter-penguin-heat-worker');
const createRace = require('./winter-penguin-race-worker');

test('every bird launches and its trail cracks into holes which no later racer can enter', () => {
    const winners = new Set();
    for (let round = 0; round < 32; round++) {
        const heat = heats.plan(round);
        const used = new Set();
        for (const racer of heat.racers) {
            expect(racer.moves.length).toBeGreaterThan(1);
            for (const [index, move] of racer.moves.entries()) {
                expect(used.has(move.tile)).toBe(false);
                used.add(move.tile);
                if (index === 0) continue;
                const before = racer.moves[index - 1];
                const dx = Math.abs(move.tile % heats.columns - before.tile % heats.columns);
                const dy = Math.abs(Math.floor(move.tile / heats.columns) - Math.floor(before.tile / heats.columns));
                expect(dx + dy).toBe(1);
                expect(heat.cracks[before.tile]).toBe(before.at);
                expect([0, 550, 1250].map(offset => heats.iceFrame(before.at, before.at + offset))).toEqual([1, 2, 3]);
            }
        }
        const finishers = heat.racers.filter(racer => racer.moves.at(-1).tile === heats.finish);
        expect(finishers.map(racer => racer.id)).toEqual([heat.winner]);
        expect(finishers[0].moves.at(-1).at).toBe(heat.finishedAt);
        expect(heat.finishedAt).toBeLessThan(heats.interval - 4000);
        winners.add(heat.winner);
    }
    expect(winners.size).toBe(8);
});

function spectator() {
    const load = jest.fn(async name => name);
    const draw = createRace(load);
    const ctx = {canvas: {width: 320, height: 240}, save() {}, restore() {}, scale() {}, translate: jest.fn(),
        fillRect: jest.fn(), fillText: jest.fn(), drawImage: jest.fn(), measureText: () => ({width: 60})};
    const course = {sceneId: 742, x: 138, y: 24, pick: 4};
    const view = {sceneId: '742', cameraX: 2080, cameraY: 320, worldTime: 0, scale: 1};
    const frame = changes => {
        ctx.fillText.mockClear(); ctx.drawImage.mockClear(); ctx.translate.mockClear();
        draw(ctx, course, {...view, ...changes});
        return {label: ctx.fillText.mock.calls[0]?.[0], images: [...ctx.drawImage.mock.calls],
            positions: [...ctx.translate.mock.calls]};
    };
    return {load, frame, course};
}
const loaded = () => new Promise(resolve => setImmediate(resolve));

test('spectators can arrive mid-heat or rewind across the clock boundary and see identical progress', async () => {
    const a = spectator(), b = spectator();
    a.frame({worldTime: 100}); b.frame({worldTime: 14000});
    await loaded();
    const start = a.frame({worldTime: 0});
    expect(start.label).toBe('AT THE LINE  PICK #4');
    const middle = b.frame({worldTime: 14000});
    expect(a.frame({worldTime: 14000})).toEqual(middle);
    expect(start.positions).not.toEqual(middle.positions);
    expect(b.frame({worldTime: heats.interval}).label).toBe(start.label);
    expect(b.frame({worldTime: 0})).toEqual(start);
    expect(a.load).toHaveBeenCalledTimes(2);
});

test('off-screen and other-scene views skip loading; quiet settings show still bibs and the actual winner', async () => {
    const {load, frame, course} = spectator();
    frame({sceneId: 999}); frame({cameraX: 5000}); frame({worldTime: undefined});
    expect(load).not.toHaveBeenCalled();
    frame({worldTime: 100});
    await loaded();
    const heat = heats.plan(0);
    course.pick = heat.winner + 1;
    const racing = frame({worldTime: 10000, reducedMotion: true});
    expect(racing).toEqual(frame({worldTime: heat.finishedAt - 1, ambienceEnabled: false}));
    expect(racing.images.filter(call => call[0].endsWith('racers.png'))).toHaveLength(8);
    const won = frame({worldTime: heat.finishedAt, reducedMotion: true});
    expect(won.label).toBe('WINNER #' + course.pick + '  YOUR PICK WON');
    expect(won.positions).not.toEqual(racing.positions);
    expect(frame({worldTime: heats.interval - 1, ambienceEnabled: false})).toEqual(won);
    expect(frame({worldTime: heats.interval - 1}).label).toBe(won.label);
    expect(frame({worldTime: heats.interval, reducedMotion: true}).label).toBe('AT THE LINE  PICK #' + course.pick);
});
