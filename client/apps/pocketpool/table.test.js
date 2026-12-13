const pool = require('./pool');

describe('Pocket Pool drop feedback', () => {
    let motion, ctx, draw, frames, time;
    beforeEach(() => {
        time = 0;
        jest.spyOn(performance, 'now').mockImplementation(() => time);
        frames = new Map();
        let id = 0;
        global.requestAnimationFrame = fn => { frames.set(++id, fn); return id; };
        global.cancelAnimationFrame = frame => frames.delete(frame);
        motion = {matches: false};
        global.window = {matchMedia: () => motion, PoolBallRenderer: require('./ball-renderer')};
        ctx = {drawImage: jest.fn(), fillRect: jest.fn(), clearRect() {}, beginPath() {}, ellipse() {}, fill() {},
            save() {}, restore() {}, getImageData: () => ({data: new Uint8ClampedArray(384 * 24 * 4)}),
            createImageData: () => ({data: new Uint8ClampedArray(24 * 24 * 4)}), putImageData() {}};
        global.document = {querySelector: () => ({naturalWidth: 384}), createElement: () => ({getContext: () => ctx})};
        jest.isolateModules(() => require('./table'));
        draw = window.createPoolPainter({getContext: () => ctx}, pool);
    });
    afterEach(() => {
        jest.restoreAllMocks();
        for (const key of ['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame']) delete global[key];
    });

    function opening() {
        const game = pool.create();
        draw(game, 0, 0, null);
        pool.shoot(game, Math.atan2(-63, 43), .65);
        while (game.phase === 'rolling') {
            pool.tick(game);
            draw.track(game);
        }
        expect(game.balls[1].sunk).toBe(true);
        draw(game, 0, 0, null);
        return game;
    }

    test('a last-tick pot finishes visibly at the mouth without delaying the next turn', () => {
        const game = opening();
        const settled = JSON.stringify(game);
        expect(game.phase).toBe('aim');
        expect(frames.size).toBe(1);
        ctx.drawImage.mockClear();
        time = 96;
        frames.values().next().value();
        // Five-argument sprite draws for the drop are distinct from the 512px board.
        const drop = ctx.drawImage.mock.calls.find(args => args.length === 5 && args[3] < 24);
        expect(drop[1] + drop[3] / 2).toBeCloseTo(pool.pockets[1].x, 0);
        expect(drop[2] + drop[4] / 2).toBeCloseTo(pool.pockets[1].y, 0);
        expect(frames.size).toBe(1);
        time = 400;
        frames.values().next().value();
        expect(frames.size).toBe(0);
        expect(JSON.stringify(game)).toBe(settled);
    });

    test('server reconciliation keeps an in-flight drop but a new rack clears it', () => {
        const game = opening(), next = JSON.parse(JSON.stringify(game));
        draw.replace(game, next);
        draw(next, 0, 0, null);
        expect(frames.size).toBe(1);
        const other = pool.create();
        other.balls[1].sunk = true;
        draw(other, 0, 0, null);
        expect(frames.size).toBe(0);
    });

    test('a server correction that puts the ball back also cancels the drop', () => {
        const game = opening(), next = pool.create();
        draw.replace(game, next);
        draw(next, 0, 0, null);
        expect(frames.size).toBe(0);
    });

    test('no extra animation loop while the table is still rolling', () => {
        const game = opening();
        pool.shoot(game, 0, .6);
        draw(game, 0, 0, null);
        expect(frames.size).toBe(0);
    });

    test('reduced motion is immediate, including if toggled during the drop', () => {
        const game = opening();
        motion.matches = true;
        draw(game, 0, 0, null);
        expect(frames.size).toBe(0);
        opening();
        motion.matches = false;
        draw(game, 0, 0, null);
        expect(frames.size).toBe(0);
    });
});
