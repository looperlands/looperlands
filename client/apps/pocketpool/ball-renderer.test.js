const {roll, create} = require('./ball-renderer');

const identity = [0, 0, 0, 1];
const radius = 11;

// Observe where a painted point on the sphere ends up, independent of the
// quaternion's interchangeable positive/negative representations.
function rotatePoint([x, y, z, w], [px, py, pz]) {
    const tx = 2 * (y * pz - z * py);
    const ty = 2 * (z * px - x * pz);
    const tz = 2 * (x * py - y * px);
    return [
        px + w * tx + y * tz - z * ty,
        py + w * ty + z * tx - x * tz,
        pz + w * tz + x * ty - y * tx
    ];
}

function expectPoint(actual, expected) {
    expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, 10));
}

test.each([
    [1, 0, [1, 0, 0]],
    [-1, 0, [-1, 0, 0]],
    [0, 1, [0, 1, 0]],
    [0, -1, [0, -1, 0]],
    [Math.SQRT1_2, Math.SQRT1_2, [Math.SQRT1_2, Math.SQRT1_2, 0]]
])('a quarter circumference toward (%s, %s) rolls the top marking to the leading edge', (dx, dy, expected) => {
    const distance = Math.PI * radius / 2;
    const orientation = roll(identity, dx * distance, dy * distance, radius);
    expectPoint(rotatePoint(orientation, [0, 0, 1]), expected);
});

test('one circumference returns the painted surface to its starting orientation', () => {
    const orientation = roll(identity, 2 * Math.PI * radius, 0, radius);
    expectPoint(rotatePoint(orientation, [0, 0, 1]), [0, 0, 1]);
    expectPoint(rotatePoint(orientation, [1, 0, 0]), [1, 0, 0]);
});

test('the same distance gives the same rotation regardless of frame segmentation', () => {
    const initial = roll(identity, -8, 17, radius);
    const whole = roll(initial, 73, -29, radius);
    let segmented = initial;
    for (let frame = 0; frame < 120; frame++) {
        segmented = roll(segmented, 73 / 120, -29 / 120, radius);
    }
    for (const point of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
        expectPoint(rotatePoint(segmented, point), rotatePoint(whole, point));
    }
});

test('retracing a path after a rebound restores the prior surface orientation', () => {
    const initial = roll(identity, 12, 4, radius);
    const outward = roll(roll(initial, 28, -15, radius), -7, 33, radius);
    const returned = roll(roll(outward, 7, -33, radius), -28, 15, radius);
    for (const point of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
        expectPoint(rotatePoint(returned, point), rotatePoint(initial, point));
    }
});

test('direction changes rotate around table axes instead of the ball’s previous orientation', () => {
    const quarter = Math.PI * radius / 2;
    const rightThenDown = roll(roll(identity, quarter, 0, radius), 0, quarter, radius);
    const downThenRight = roll(roll(identity, 0, quarter, radius), quarter, 0, radius);
    expectPoint(rotatePoint(rightThenDown, [0, 0, 1]), [1, 0, 0]);
    expectPoint(rotatePoint(downThenRight, [0, 0, 1]), [0, 1, 0]);
    expectPoint(rotatePoint(rightThenDown, [0, 1, 0]), [0, 0, -1]);
});

test('stationary redraws keep exactly the same orientation', () => {
    const orientation = roll(identity, 19, -6, radius);
    expect(roll(orientation, 0, 0, radius)).toBe(orientation);
    expect(identity).toEqual([0, 0, 0, 1]);
});

test('many changes of direction keep a unit rotation without distorting the sphere', () => {
    let orientation = identity;
    for (let step = 0; step < 10000; step++) {
        orientation = roll(orientation, Math.cos(step / 31) * 2, Math.sin(step / 47) * 2, radius);
    }
    expect(Math.hypot(...orientation)).toBeCloseTo(1, 12);
    expect(Math.hypot(...rotatePoint(orientation, [0.6, 0, 0.8]))).toBeCloseTo(1, 12);
});

describe('ball surface rendering', () => {
    let documentBefore;
    beforeEach(() => { documentBefore = Object.getOwnPropertyDescriptor(global, 'document'); });
    afterEach(() => {
        if (documentBefore) Object.defineProperty(global, 'document', documentBefore);
        else delete global.document;
    });

    function setup(id = 1) {
        const width = 16 * 24, pixels = new Uint8ClampedArray(width * 24 * 4);
        const ivory = [[242, 232, 201, 255], [221, 216, 190, 255],
            [183, 190, 160, 255], [143, 156, 130, 255]];
        for (let ballId = 0; ballId < 16; ballId++) {
            for (let y = 0; y < 24; y++) {
                for (let x = 0; x < 24; x++) {
                    if (Math.hypot(x - 11.5, y - 11.5) > radius) continue;
                    const shade = y >= 18 ? 3 : x >= 16 ? 2 : x <= 5 ? 1 : 0;
                    const color = ballId ? [230 - shade * 35, 40 + ballId * 8, 30, 255] : ivory[shade];
                    pixels.set(ballId && x === 12 && y === 12 ? [23, 33, 43, 255] : color,
                        (y * width + ballId * 24 + x) * 4);
                }
            }
        }
        const contexts = [];
        global.document = {createElement: jest.fn(() => {
            const canvas = {};
            const context = {
                drawImage: jest.fn(),
                getImageData: jest.fn(() => ({data: pixels})),
                createImageData: jest.fn((w, h) => ({data: new Uint8ClampedArray(w * h * 4)})),
                putImageData: jest.fn(image => { canvas.frame = Array.from(image.data); })
            };
            canvas.getContext = () => context;
            contexts.push(context);
            return canvas;
        })};
        const art = {naturalWidth: width};
        const renderer = create(art, radius);
        const ball = {id, x: 100, y: 100, sunk: false};
        const game = {balls: [ball]};
        const frames = [];
        const output = {drawImage: jest.fn(canvas => { frames.push([...canvas.frame]); })};
        function paint(target = ball) {
            renderer.paint(output, target);
            return frames.at(-1);
        }
        renderer.track(game);
        return {renderer, ball, game, paint, art, contexts, output};
    }

    test('travel changes surface pixels while stationary frames reuse the last painted tile', () => {
        const {renderer, ball, game, paint, contexts} = setup();
        const initial = paint();
        ball.x += Math.PI * radius / 2;
        renderer.track(game);
        const rolled = paint();
        expect(rolled).not.toEqual(initial);
        expect(rolled.filter((_, i) => i % 4 === 3)).toEqual(initial.filter((_, i) => i % 4 === 3));
        renderer.track(game);
        expect(paint()).toEqual(rolled);
        expect(contexts[0].getImageData).toHaveBeenCalledTimes(1);
        expect(contexts[1].putImageData).toHaveBeenCalledTimes(2);
        expect(ball).toEqual({id: 1, x: 100 + Math.PI * radius / 2, y: 100, sunk: false});
    });

    test('authoritative snapshots preserve the surface and rebase future travel to corrected positions', () => {
        const {renderer, ball, game, paint} = setup(9);
        paint();
        ball.y += 8;
        renderer.track(game);
        const beforeSnapshot = paint();
        const replacement = {...ball, x: 310, y: 180};
        const nextGame = {balls: [replacement]};
        renderer.replace(game, nextGame);
        renderer.track(nextGame);
        expect(paint(replacement)).toEqual(beforeSnapshot);
        replacement.x += 8;
        renderer.track(nextGame);
        expect(paint(replacement)).not.toEqual(beforeSnapshot);
    });

    test('scratched and respotted balls start fresh without turning the teleport into a roll', () => {
        const {renderer, ball, game, paint, output} = setup(0);
        const initial = paint();
        ball.x += 8;
        renderer.track(game);
        expect(paint()).not.toEqual(initial);
        ball.sunk = true;
        renderer.track(game);
        const beforeSunkPaint = output.drawImage.mock.calls.length;
        paint();
        expect(output.drawImage).toHaveBeenCalledTimes(beforeSunkPaint);
        Object.assign(ball, {sunk: false, x: 170, y: 154});
        renderer.track(game);
        expect(paint()).toEqual(initial);
        ball.x += 8;
        renderer.track(game);
        expect(paint()).not.toEqual(initial);
        ball.x += 100;
        renderer.track(game);
        expect(paint()).toEqual(initial);
    });

    test('a new rack starts fresh while returning to the same practice balls retains their rotation', () => {
        const {renderer, ball, game, paint} = setup();
        const initial = paint();
        ball.x += 8;
        renderer.track(game);
        const practiceFrame = paint();
        const reracked = {...ball, x: 200, y: 140};
        renderer.track({balls: [reracked]});
        expect(paint(reracked)).toEqual(initial);
        renderer.track(game);
        expect(paint()).toEqual(practiceFrame);
    });

    test('artwork can finish loading after the first frame', () => {
        const {paint, art, output} = setup();
        const width = art.naturalWidth;
        art.naturalWidth = 0;
        paint();
        expect(output.drawImage).not.toHaveBeenCalled();
        art.naturalWidth = width;
        expect(paint().some(value => value !== 0)).toBe(true);
        expect(output.drawImage).toHaveBeenCalledTimes(1);
    });
});
