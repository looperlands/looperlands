(function (root, factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
    else root.PocketPoolSpectator = factory();
})(globalThis, function () {
    const prefix = 'pool-shot:';
    const maxLength = 1024;

    function decode(cue) {
        if (typeof cue !== 'string' || cue.length > maxLength || !cue.startsWith(prefix)) return null;
        let payload;
        try { payload = JSON.parse(cue.slice(prefix.length)); } catch (_) { return null; }
        if (!Array.isArray(payload) || payload.length !== 5) return null;
        const [angle, power, mode, turn, balls] = payload;
        if (!Number.isFinite(angle) || Math.abs(angle) > Math.PI ||
            !Number.isFinite(power) || power < .05 || power > 1 || (mode !== 0 && mode !== 1) ||
            (turn !== 0 && (mode !== 1 || turn !== 1)) || !Array.isArray(balls) || balls.length !== 16) return null;
        const ids = new Set();
        for (const ball of balls) {
            if (!Array.isArray(ball) || ball.length !== 4) return null;
            const [id, x, y, sunk] = ball;
            if (!Number.isInteger(id) || id < 0 || id > 15 || ids.has(id) ||
                !Number.isFinite(x) || x < 0 || x > 512 || !Number.isFinite(y) || y < 0 || y > 270 ||
                (sunk !== 0 && sunk !== 1)) return null;
            ids.add(id);
        }
        if (balls[0][0] !== 0 || balls[0][3]) return null;
        return {angle, power, mode: mode ? 'match' : 'solo', turn,
            balls: balls.map(([id, x, y, sunk]) => ({id, x, y, sunk: !!sunk, vx: 0, vy: 0}))};
    }

    function encode(game, angle, power) {
        // Match snapshots come from the table; solo snapshots come from the same
        // engine locally. Only the kinematic data is exposed, never the player.
        const normal = Math.atan2(Math.sin(angle), Math.cos(angle));
        return prefix + JSON.stringify([normal, power, Number(game.mode === 'match'), game.turn,
            game.balls.map(ball => [ball.id, ball.x, ball.y, Number(ball.sunk)])]);
    }

    return {prefix, encode, decode};
});
