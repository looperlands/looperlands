const fs = require('fs'), vm = require('vm');
let MotionCamera;
vm.runInNewContext(fs.readFileSync(require.resolve('./motioncamera'), 'utf8'), {
    define(factory) { MotionCamera = factory(); }
});

function track(mode = 'smooth') {
    const motion = new MotionCamera(mode);
    const game = {
        renderer: {mobile: false}, map: {mapId:'burrwood'},
        player: {getScene: () => game.scene, isAttacking: () => false},
        app: {settings: {getReducedMotion: () => false}}
    };
    function point(ms, x, y = 0) {
        game.currentTime = ms;
        Object.assign(game.player, {x, y});
        const focus = motion.focus(game);
        return [focus.x, focus.y];
    }
    point(0, 0);
    return {point, game};
}

test.each([30, 60, 120, 144])('smooth follow eases into a walk and stops without overshoot at %i Hz', hz => {
    const {point} = track();
    let x = 0;
    for (let i = 1; i <= hz * 2; i++) {
        const player = Math.min(120, i * 120 / hz);
        const [next] = point(i * 1000 / hz, player);
        expect(next).toBeGreaterThanOrEqual(x);
        expect(next).toBeLessThanOrEqual(player);
        if (i === 1) expect(next).toBeLessThan(player * .25);
        if (i === hz) expect(next).toBeCloseTo(109, 0);
        x = next;
    }
    expect(x).toBe(120);
});

test.each(['smooth', 'ahead'])('%s rounds a corner, bounds sprint displacement and settles exactly', mode => {
    const {point} = track(mode);
    let x, y;
    for (let i = 1; i <= 50; i++) [x, y] = point(i*16, 2*i);
    if (mode === 'smooth') expect(x).toBeLessThan(100);
    else expect(x).toBeGreaterThan(100);
    const [turnX, turnY] = point(816, 100, 2);
    expect(Math.hypot(turnX-x, turnY-y)).toBeLessThan(4);
    for (let i = 2; i <= 50; i++) {
        const p = 100 - 3*i, q = 3*i;
        [x,y] = point(800 + i*16, p, q);
        expect(Math.hypot(x - p, y - q)).toBeLessThanOrEqual(16.001);
    }
    for (let i = 1; i <= 80; i++) [x, y] = point(1600 + i*16, -50, 150);
    expect([x, y]).toEqual([-50, 150]);
});

test('look ahead stays in front at full sprint (one tile every 48 ms)', () => {
    const {point} = track('ahead');
    let x;
    for (let i = 1; i <= 90; i++) [x] = point(i * 16, i * 16 / 3);
    expect(x).toBeGreaterThan(480);
    expect(x).toBeLessThanOrEqual(496);
});

test('look ahead gives up its lead during an attack', () => {
    const {game, point} = track('ahead');
    for (let i = 1; i <= 50; i++) point(i*16, 2*i);
    game.player.isAttacking = () => true;
    for (let i = 51; i <= 99; i++) point(i*16, 2*i);
    expect(point(1600, 200)[0]).toBeLessThan(200);
});

test.each([
    ['reduced motion', g => {g.app.settings.getReducedMotion = () => true;}],
    ['mobile', g => {g.renderer.mobile = true;}],
    ['scene change', g => {g.scene = {};}],
    ['other map', g => {g.map.mapId = 'main';}],
    ['death', g => {g.player.isDead = true;}],
    ['respawn', g => {g.player = {...g.player};}]
])('%s clears the follow history', (_, change) => {
    const {game, point} = track('ahead');
    for (let i = 1; i <= 50; i++) point(i*16, 2*i);
    change(game);
    expect(point(816, 102)).toEqual([102, 0]);
});

test('teleports, hidden tabs and clock resets do not pan across the map', () => {
    const {point} = track();
    point(16, 2);
    expect(point(32, 500, 300)).toEqual([500, 300]);
    expect(point(32, 500, 300)).toEqual([500, 300]);
    expect(point(1500, 510, 300)).toEqual([510, 300]);
    expect(point(10, 511, 300)).toEqual([511, 300]);
});
