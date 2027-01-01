define(['../../shared/js/midway-crossing', 'midway-pixels'], function (
    {width, height, tile, hopTicks, pauseTicks, stages}, {led, star}
) {
    const keys = new Map([
        ['ArrowUp', 0], ['KeyW', 0], ['ArrowRight', 1], ['KeyD', 1],
        ['ArrowDown', 2], ['KeyS', 2], ['ArrowLeft', 3], ['KeyA', 3]
    ]);
    const gestures = new WeakMap();
    const sprites = {
        taxi: [0, 0], coupe: [24, 0], van: [48, 0], ferry: [0, 16]
    };
    const colours = {mint: '#7df6e3', coral: '#ff5969', cream: '#fff3cc', gold: '#ffba53'};

    function input(state, event) {
        if (state.pause || state.over) return null;
        const {code, type, x, y} = event;
        if (type === 'keydown' && keys.has(code)) return [keys.get(code)];
        if (type === 'pointerdown') gestures.set(state, {x, y});
        if (type !== 'pointerup' || !gestures.has(state)) return null;
        const origin = gestures.get(state);
        gestures.delete(state);
        let dx = x - origin.x, dy = y - origin.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) {
            dx = x - state.x;
            dy = y - (state.row * tile + 8);
        }
        if (Math.abs(dx) > Math.abs(dy)) return [dx > 0 ? 1 : 3];
        return [dy > 0 ? 2 : 0];
    }

    function status(state) {
        if (state.result) {
            return {timeout: 'TIME UP', crash: 'BUMP!', splash: 'SPLASH!', clear: 'CLEAR!'}[state.result];
        }
        return state.stage + '/' + stages + ' · ' + Math.ceil(state.time / 30) + 's';
    }

    function laneTraffic(ctx, sheet, lane, frame) {
        const [u, v] = sprites[lane.sprite];
        const left = lane.velocity < 0;
        const y = lane.row * tile;
        const first = Math.floor(lane.phase / 30) - lane.stride;
        ctx.save();
        if (left) ctx.scale(-1, 1);
        for (let center = first; center < width + lane.size; center += lane.stride) {
            const x = (left ? -center : center) - lane.size / 2;
            if (lane.sprite === 'ferry') {
                const wake = Math.floor(frame / 4) % 3;
                ctx.drawImage(sheet, 48, 16, 16, 16, x - 10 - wake, y - 1, 16, 16);
                ctx.fillStyle = colours.mint;
                ctx.fillRect(x + 2, y + 14, 7 + wake, 1);
                ctx.fillRect(x + lane.size - 5, y + 13, 6, 1);
                ctx.fillRect(x + lane.size, y + 4 + wake, 2, 4);
            } else {
                ctx.fillStyle = '#14102e';
                ctx.fillRect(x + 1, y + 11, lane.size - 2, 4);
                ctx.fillStyle = '#ff53675c';
                ctx.fillRect(x - 5, y + 8, 6, 1);
                ctx.fillStyle = '#ffdf8d3b';
                ctx.fillRect(x + lane.size - 1, y + 8, 5, 3);
            }
            ctx.drawImage(sheet, u, v, lane.size, 16, x, y, lane.size, 16);
        }
        ctx.restore();
    }

    function lamps(ctx, sheet, state) {
        for (let i = 0; i < 3; i++) {
            ctx.globalAlpha = i < state.lives ? 1 : .22;
            ctx.drawImage(sheet, 96, 0, 16, 16, 2 + i * 14, 159, 16, 16);
            ctx.globalAlpha = 1;
            ctx.fillStyle = i < state.stage ? colours.mint : '#51486c';
            const x = 168 + i * 14;
            ctx.fillRect(x, 165, 6, 4);
            ctx.fillRect(x + 1, 164, 4, 6);
            ctx.fillRect(x + 2, 163, 2, 8);
        }
    }

    function bursts(ctx, x, y, age, colour) {
        if (age >= 18) return;
        ctx.fillStyle = colour;
        for (let i = 0; i < 10; i++) {
            const angle = i * Math.PI / 5;
            const distance = 4 + age * (i % 2 ? .5 : 1);
            const dx = Math.round(Math.cos(angle) * distance);
            const dy = Math.round(Math.sin(angle) * distance + age * age / 45);
            ctx.fillRect(x + dx, y + dy, age > 10 ? 1 : 2, 2);
        }
    }

    function looper(ctx, state, {avatar, reduced}) {
        const {direction, hop, result, pause} = state;
        const progress = hop / hopTicks;
        const x = hop ? Math.round(state.x + (state.fromX - state.x) * progress) : state.x;
        const y = Math.round((state.row + [1, 0, -1, 0][direction] * progress) * tile) + 8;
        const lift = reduced ? 0 : Math.round(5 * Math.sin(progress * Math.PI));
        const elapsed = pauseTicks - pause;
        const splash = result === 'splash';
        ctx.fillStyle = '#1010299e';
        ctx.fillRect(x - 6, y + 3, 12, 3);
        ctx.fillRect(x - 4, y + 2, 8, 5);
        ctx.fillStyle = result && result !== 'clear' ? colours.coral : colours.mint;
        ctx.fillRect(x - 5, y + 6, 10, 1);
        ctx.fillRect(x - 7, y + 4, 2, 2);
        ctx.fillRect(x + 5, y + 4, 2, 2);

        if (!reduced && state.pickup) {
            bursts(ctx, state.pickup.x, state.pickup.row * tile + 8, state.tick - state.pickup.tick, colours.gold);
        }
        if (!reduced && result) {
            bursts(ctx, x, y, elapsed, splash ? colours.mint : result === 'clear' ? colours.gold : colours.coral);
            if (splash && elapsed > 7) return;
        }
        const size = splash && !reduced ? 22 - elapsed * 2 : 22;
        if (state.row === 9 && !hop && !result) {
            ctx.fillStyle = colours.cream;
            ctx.fillRect(x - 3, y - 19, 7, 1);
            ctx.fillRect(x - 2, y - 18, 5, 1);
            ctx.fillRect(x - 1, y - 17, 3, 1);
        }
        avatar(x, Math.max(19, y + 7 - lift), size, result === 'clear' ? 'down' : ['up', 'right', 'down', 'left'][direction], !!hop);
    }

    function draw(ctx, state, helpers) {
        const ground = helpers.image('crossing-ground.png');
        const sheet = helpers.image('crossing.png');
        if (ground) ctx.drawImage(ground, 0, 0);
        if (!sheet || !ground) return;
        const frame = helpers.reduced ? 0 : state.tick;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.clip();
        if (!helpers.reduced) {
            for (let i = 0; i < 9; i++) {
                const t = (frame + i * 17) % 66;
                if (t < 12) star(ctx, 10 + i * 23, 18 + i * 17 % 42, t < 5 ? 2 : 1, colours.mint);
            }
        }
        for (const ticket of state.tickets) {
            const flip = frame % 36 >= 30;
            const y = ticket.row * tile - (frame % 24 > 11 ? 1 : 0);
            ctx.drawImage(sheet, 80, flip ? 16 : 0, 16, 16, ticket.x - 8, y, 16, 16);
        }
        // A passing car must stay readable even when covering a ticket.
        for (const lane of state.lanes) laneTraffic(ctx, sheet, lane, frame);
        lamps(ctx, sheet, state);
        looper(ctx, state, helpers);
        if (state.result) {
            const message = state.result === 'clear' ? 'CROSSING ' + state.stage + ' CLEAR!' : status(state);
            led(ctx, helpers.image('midway-led.png'), message, width / 2, 68, true);
        } else if (state.pickup && state.tick - state.pickup.tick < 18) {
            led(ctx, helpers.image('midway-led.png'), '+50', width / 2, 164, true);
        }
        ctx.restore();
    }

    return {
        width, height, input, status, draw, accent: colours.mint,
        objective: 'Dodge traffic and ride the rafts to the finish. Three crossings, three lives. Gold tickets earn 50 points.',
        gamepadControls: 'Hop with the left stick or D-pad',
        controls: 'Arrows / WASD · Swipe or tap beside your Looper'
    };
});
