define(['../../shared/js/midway-skeeball', 'midway-pixels'], function (
    {cups, balls, approach, aimLimit, celebration, overfill}, {led, star}
) {
    const ink = '#100e28', ivory = '#fff7cd', mint = '#95f7de', gold = '#ffb351', red = '#f34c72';
    const width = 208, height = 240;
    const lerp = (a, b, t) => Math.round(a + (b - a) * t);

    function input(state, event) {
        if (state.phase !== 'aim' && state.phase !== 'power') return null;
        if (event.type === 'pointerdown' || (event.type === 'keydown' && event.code === 'Space')) return [1];
        if (event.type === 'pointerup' || (event.type === 'keyup' && event.code === 'Space')) return [0];
        return null;
    }

    function jackpot(ctx, state, atlas, reduced) {
        const {x, y} = cups[state.jackpots[state.ball - 1]];
        const top = y < 40;
        if (!top) {
            ctx.fillStyle = gold;
            ctx.fillRect(x + 13, y, 16, 1);
        }
        led(ctx, atlas, '+100', top ? x : x + 43, top ? 5 : y - 3, true);
        const t = reduced ? 0 : state.tick / 20;
        for (let i = 0; i < 10; i++) {
            const angle = t + Math.PI * 2 * i / 10;
            star(ctx, x + Math.round(14 * Math.cos(angle)), y + Math.round(13 * Math.sin(angle)),
                i % 2 ? 1 : 2, i % 2 ? gold : ivory);
        }
    }

    function cabinet(ctx, state, helpers) {
        const board = helpers.image('skeeball.png');
        if (board) ctx.drawImage(board, 0, 0);
        const frame = helpers.reduced ? 0 : Math.floor(state.tick / 4) % 4;
        for (let i = 0; i < balls; i++) {
            const x = 56 + i * 12;
            ctx.fillStyle = ink;
            ctx.fillRect(x - 4, 210, 9, 5);
            ctx.fillStyle = i === state.ball - 1 ? ivory : i < state.ball ? '#914264' : mint;
            ctx.fillRect(x - 3, 211, 7, 3);
            if (i === state.ball - 1) ctx.fillRect(x - 2, 209, 5, 7);
        }
        for (const sign of [-1, 1]) {
            for (let i = frame; i < 10; i += 4) {
                star(ctx, 104 + sign * 66, 22 + i * 10, 4, ivory);
            }
            for (let i = 3 - frame; i < 7; i += 4) {
                const y = 129 + i * 13;
                star(ctx, 104 + sign * (68 + Math.round((y - 123) * .22)), y, 4, mint);
            }
        }
    }

    function guide(ctx, state, reduced) {
        const {x, y} = state;
        const charging = state.phase === 'power';
        const start = reduced ? 0 : Math.floor(state.tick / 2) % 6;
        for (let i = 0; i < 66; i += 6) {
            const dx = lerp(103, x, (i + start) / 66);
            ctx.fillStyle = ink;
            ctx.fillRect(dx - 1, 191 - i - start, 4, 4);
            ctx.fillStyle = mint;
            ctx.fillRect(dx, 192 - i - start, 2, 2);
        }
        ctx.globalAlpha = .68;
        for (let i = 12; i < 125; i += 5) {
            if (cups.some(cup => Math.abs(x - cup.x) < 9 && Math.abs(i - cup.y) < 6)) continue;
            if (Math.abs(x - 104) < 7 && (Math.abs(i - 90) < 6 || Math.abs(i - 110) < 6)) continue;
            ctx.fillStyle = ink;
            ctx.fillRect(x - 1, i - 1, 3, 4);
            ctx.fillStyle = charging ? ivory : mint;
            ctx.fillRect(x, i, 1, 2);
        }
        ctx.globalAlpha = 1;
        if (charging) {
            // Align both power meters with the point where the ball will drop.
            for (const edge of [15, 193]) {
                ctx.fillStyle = ink;
                ctx.fillRect(edge - 5, 7, 11, 122);
                for (let j = 0; j < 29; j++) {
                    const row = 123 - j * 4;
                    ctx.fillStyle = row < overfill ? (row < y ? '#8f2b51' : red) :
                        row < y ? '#43255b' : row < 45 ? gold : mint;
                    ctx.fillRect(edge - 3, row, 7, 3);
                }
                ctx.fillStyle = ivory;
                ctx.fillRect(edge - 6, y, 13, 1);
            }
        }
        for (const sign of [-1, 1]) {
            for (const edge of [1, 0]) {
                ctx.fillStyle = edge ? ink : charging ? ivory : mint;
                for (let i = 0; i < 5; i++) {
                    const center = x + sign * (7 + i);
                    ctx.fillRect(center - edge, y - i - edge, 2 * edge + 1, 2 * (i + edge) + 1);
                }
            }
        }
        star(ctx, x, y, 3, ink);
        star(ctx, x, y, 2, y < overfill ? red : charging ? ivory : mint);
    }

    function sphere(ctx, strip, x, y, size, frame, lift = 0) {
        ctx.fillStyle = '#100e285c';
        ctx.fillRect(x - Math.floor(size / 2), y + Math.floor(size / 3), size, 3);
        if (!strip) return;
        // Pixel Studio render --strip separates the 16px poses by one pixel.
        const inset = Math.floor(size / 2);
        ctx.drawImage(strip, frame % 6 * 17, 0, 16, 16, x - inset, y - inset - lift, size, size);
    }

    function delivery(ctx, state, helpers) {
        const {x, y, phase, age, roll, flight} = state;
        const strip = helpers.image('skeeball-ball.png');
        const walking = phase === 'rolling' && age < approach;
        const run = phase === 'rolling' ? Math.min(1, age / approach) : phase === 'result' ? 1 - age / celebration : 0;
        const wind = phase === 'power' || walking ? (126 - y) / 117 * (1 - run) : 0;
        const px = 91 + Math.round((x - 104) * .11 * (1 - run));
        const py = 204 - Math.round(run * 12);
        ctx.fillStyle = '#100e2844';
        ctx.fillRect(px - 10, py - 2, 21, 4);
        helpers.avatar(px, py, 40, 'up', walking);
        if (phase === 'result') {
            if (!state.timedOut && age < 6) sphere(ctx, strip, x, y, 8 - age, age);
            return;
        }
        if (phase !== 'rolling' || walking) {
            sphere(ctx, strip, px + 12 + Math.round(wind * 3), py - 6 + Math.round(wind * 5), 15, 0);
            return;
        }
        const t = age - approach;
        if (t <= roll) {
            sphere(ctx, strip, lerp(103, x, t / roll), lerp(186, 131, t / roll), lerp(15, 11, t / roll), t);
        } else {
            const f = (t - roll) / flight;
            const lift = Math.round(f * (1 - f) * 55);
            sphere(ctx, strip, x, lerp(131, y, f), lerp(11, 8, f), t, lift);
        }
    }

    function feedback(ctx, state, helpers, atlas) {
        if (state.timedOut || !state.award) return;
        const {age, x, y, bonus} = state;
        if (!helpers.reduced) {
            for (let i = 0; i < 12; i++) {
                const angle = Math.PI * i / 6;
                const r = 5 + age * (i % 2 ? 1.7 : 1.2);
                star(ctx, x + Math.round(r * Math.cos(angle)),
                    y + Math.round(r * Math.sin(angle) + age * age * .025),
                    age < 14 ? 2 : 1, bonus ? gold : i % 2 ? mint : ivory);
            }
        }
        led(ctx, atlas, '+' + state.award, x, Math.max(4, y - 12 - (helpers.reduced ? 0 : Math.floor(age / 2))), true);
    }

    function status(state) {
        const ball = 'BALL ' + state.ball + '/' + balls;
        if (state.phase !== 'aim') return ball;
        const remaining = Math.ceil((aimLimit - state.age) / 30);
        return remaining <= 5 ? ball + ' · ' + remaining + 's' : ball;
    }

    function draw(ctx, state, helpers) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        const atlas = helpers.image('midway-led.png');
        cabinet(ctx, state, helpers);
        if (state.phase === 'aim' || state.phase === 'power') guide(ctx, state, helpers.reduced);
        if (state.phase !== 'result') jackpot(ctx, state, atlas, helpers.reduced);
        delivery(ctx, state, helpers);
        if (state.phase === 'result') feedback(ctx, state, helpers, atlas);
        const result = state.timedOut ? 'TIME UP' : state.y < overfill ? 'TOO STRONG' :
            state.award ? (state.bonus ? 'JACKPOT ' : '') + '+' + state.award : 'MISS';
        const prompt = {aim: 'HOLD TO LOCK AIM', power: 'RELEASE TO ROLL', rolling: 'ROLLING', result};
        const action = helpers.spectator && (state.phase === 'aim' || state.phase === 'power')
            ? 'BALL ' + state.ball + '/' + balls : prompt[state.phase];
        led(ctx, atlas, action, 104, 227);
        ctx.restore();
    }

    return {
        width, height, input, draw, status, accent: mint,
        objective: 'Nine balls. Hit the center of the sparkling cup for 100 extra points.',
        gamepadControls: 'Hold A to lock aim. Release at cup height. Red means too strong!',
        controls: 'Hold Space or press the lane to lock aim. Release at cup height. Power rises once. Red means too strong!'
    };
});
