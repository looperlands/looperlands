(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    // All distances use the same coordinates as the Pixel Studio playfield.
    const cups = [
        {x: 64, y: 29, points: 100}, {x: 144, y: 29, points: 100},
        {x: 104, y: 27, points: 50}, {x: 104, y: 49, points: 40}, {x: 104, y: 71, points: 30}
    ];
    const jackpotOrder = [0, 1, 2, 3, 4, 0, 1, 2, 3];
    const balls = jackpotOrder.length;
    const aimLimit = 10 * 30;
    const center = 104, spread = 58;
    const overfill = 17, jackpotRadius = 5;
    const aimSweep = ball => 27 - ball;
    const powerSweep = ball => 39 - ball;
    const approach = 7, celebration = 24;
    const maxTicks = balls * (aimLimit + powerSweep(1) + approach + 18 + 14 + celebration);
    const maxInputs = 128;
    const maxScore = jackpotOrder.reduce((total, index) => total + cups[index].points + 100, 0);

    // Alternate starting rails so pressing immediately never locks the center.
    function aimX(ball, age) {
        const sweep = aimSweep(ball);
        const offset = sweep - Math.abs(age % (4 * sweep) - 2 * sweep);
        return center + Math.round(offset * spread / sweep) * (ball % 2 ? 1 : -1);
    }

    // Everyone gets the same opportunities, with a different order each game.
    function create(seed) {
        const jackpots = [...jackpotOrder];
        for (let i = jackpots.length - 1; i > 0; i--) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            const j = Math.floor((seed / 0x100000000) * (i + 1));
            [jackpots[i], jackpots[j]] = [jackpots[j], jackpots[i]];
        }
        return {
            tick: 0, score: 0, over: false, jackpots, ball: 1, phase: 'aim', age: 0,
            x: aimX(1, 0), y: 126, held: 0, flight: 0, roll: 0, award: 0, bonus: false, timedOut: false
        };
    }

    function validInput(input) {
        return Array.isArray(input) && input.length === 1 && (input[0] === 0 || input[0] === 1);
    }

    // The lower two bands catch rolls which miss the small cups.
    function result({x, y, jackpots, ball}) {
        if (y < overfill) return {award: 0};
        for (const [index, cup] of cups.entries()) {
            const distanceSquared = (cup.x - x) ** 2 + (cup.y - y) ** 2;
            const radius = cup.points === 100 ? 7 : 8;
            if (distanceSquared > radius ** 2) continue;
            const bonus = jackpots[ball - 1] === index && distanceSquared <= jackpotRadius ** 2;
            return {award: cup.points + (bonus ? 100 : 0), bonus};
        }
        const dx = x - center;
        if ((dx / 35) ** 2 + ((y - 56) / 43) ** 2 <= 1) return {award: 20};
        if ((dx / 55) ** 2 + ((y - 64) / 56) ** 2 <= 1) return {award: 10};
        return {award: 0};
    }

    function launch(state, cues) {
        state.phase = 'rolling';
        state.age = 0;
        state.roll = 11 + Math.floor(state.y / 17);
        state.flight = 7 + Math.floor((126 - state.y) / 16);
        cues.push('launch');
    }

    function score(state, cues) {
        state.phase = 'result';
        state.age = 0;
        const {award, bonus = false} = state.timedOut ? {award: 0} : result(state);
        state.award = award;
        state.bonus = bonus;
        state.score += award;
        cues.push(bonus ? 'bonus' : award ? 'hit' : 'miss');
    }

    function nextBall(state, cues) {
        if (state.ball === balls) {
            state.over = true;
            cues.push('end');
            return;
        }
        state.ball++;
        state.phase = 'aim';
        state.age = state.held = state.award = 0;
        state.timedOut = state.bonus = false;
        state.x = aimX(state.ball, 0);
        state.y = 126;
    }

    function aim(state, inputs, cues) {
        // Lock exactly what was visible before this tick, including a quick tap.
        for (const [action] of inputs) {
            if (action === 1 && state.phase === 'aim') {
                state.phase = 'power';
                cues.push('charge');
            } else if (action === 0 && state.phase === 'power') {
                launch(state, cues);
                return;
            }
        }
        state.age++;
        if (state.phase === 'power') {
            // A last-second lock still gets a full charge. Holding past red
            // sends the ball over the cups instead of cycling the meter.
            const sweep = powerSweep(state.ball);
            state.y = 126 - Math.round(++state.held * 117 / sweep);
            if (state.held >= sweep) launch(state, cues);
        } else if (state.age >= aimLimit) {
            state.timedOut = true;
            score(state, cues);
        } else {
            state.x = aimX(state.ball, state.age);
        }
    }

    function step(state, inputs) {
        const cues = [];
        if (state.over) return cues;
        state.tick++;
        if (state.phase === 'rolling') {
            state.age++;
            if (state.age === approach) cues.push('roll');
            if (state.age === approach + state.roll) cues.push('bounce');
            if (state.age >= approach + state.roll + state.flight) score(state, cues);
        } else if (state.phase === 'result') {
            if (++state.age >= celebration) nextBall(state, cues);
        } else {
            aim(state, inputs, cues);
        }
        return cues;
    }

    return {create, step, validInput, maxTicks, maxInputs, maxScore, cups, balls, approach, aimLimit, celebration, overfill};
});
