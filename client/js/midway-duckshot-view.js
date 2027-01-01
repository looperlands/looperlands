define(['../../shared/js/midway-duckshot', 'midway-pixels'], function (
    {width, height, radius, maxTicks, flightTicks}, {led, star}
) {
    const ink = '#211a39', cream = '#fff6cf', mint = '#80facd', gold = '#ffcb52', coral = '#ff766b';
    const direction = {ArrowLeft: 0, KeyA: 0, ArrowRight: 1, KeyD: 1, ArrowUp: 2, KeyW: 2, ArrowDown: 3, KeyS: 3};
    // Hover never goes over the wire or interferes with another cabinet's view.
    const cursors = new WeakMap();

    function input(state, {type, code, x, y}) {
        if (state.over) return null;
        if (type === 'pointermove' || type === 'pointerdown') {
            cursors.set(state, {x, y});
            return type === 'pointerdown' ? [0, x, y] : null;
        }
        if (type !== 'keydown' && type !== 'keyup') return null;
        if (Object.hasOwn(direction, code)) {
            cursors.delete(state);
            return [1, direction[code], type === 'keydown' ? 1 : 0];
        }
        if (type !== 'keydown' || code !== 'Space') return null;
        const cursor = cursors.get(state);
        return cursor ? [0, cursor.x, cursor.y] : [2];
    }

    function marsh(ctx, tick, helpers) {
        const landscape = helpers.image('duckshot-marsh.png');
        if (landscape) ctx.drawImage(landscape, 0, 0);
        if (helpers.reduced) return;
        for (let i = 0; i < 15; i++) {
            const t = (tick + i * 19) % 46;
            const x = 186 + (i * 13) % 44 + Math.floor(t / 6);
            const y = 131 + (i * 23) % 29;
            if (t < 12) star(ctx, x, y, t < 5 ? 2 : 1, cream);
        }
        if (tick % 90 < 19) star(ctx, 271, 80, 5, cream);
    }

    function duckSprite(ctx, helpers, duck, x, y, frame) {
        const sprite = helpers.image(duck.gold ? 'duckshot-goldFly.png' : 'duckshot-mallardFly.png');
        if (!sprite) return;
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(duck.dir, 1);
        // Pixel Studio strips separate the four 32 × 24 poses by one pixel.
        ctx.drawImage(sprite, frame * 33, 0, 32, 24, -16, -12, 32, 24);
        ctx.restore();
    }

    function flock(ctx, state, helpers) {
        for (const duck of state.ducks) {
            const frame = helpers.reduced ? 0 : Math.floor((duck.flutter + state.tick) / 3) % 4;
            if (duck.gold) {
                for (let i = 0; i < 3; i++) {
                    const d = helpers.reduced ? 0 : (state.tick + i * 3) % 8;
                    star(ctx, duck.x - duck.dir * (17 + d), duck.y - 7 + i * 7, d < 5 ? 2 : 1, gold);
                }
            }
            duckSprite(ctx, helpers, duck, duck.x, duck.y, frame);
        }
    }

    function photographer(ctx, state, helpers, aim) {
        const x = state.looper;
        const last = state.photo;
        const flash = last && state.tick - last.tick < 4 && !helpers.reduced;
        const facing = aim.x < x - 24 ? 'left' : aim.x > x + 24 ? 'right' : 'up';
        const lens = x + (facing === 'left' ? -13 : 13);
        const camera = helpers.image('duckshot-camera.png');
        ctx.fillStyle = '#211a39a0';
        ctx.fillRect(x - 13, 184, 26, 4);
        helpers.avatar(x, flash ? 184 : 186, 43, facing, state.walking && !helpers.reduced);
        if (camera) ctx.drawImage(camera, lens - 8, flash ? 158 : 161);
        if (flash) {
            star(ctx, lens, 158, 9, gold);
            star(ctx, lens, 158, 5, cream);
        }
    }

    function focus(ctx, state, {x, y}) {
        const left = state.nextSnap - state.tick;
        const inFrame = state.ducks.some(duck => (duck.x - x) ** 2 + (duck.y - y) ** 2 <= radius ** 2);
        const color = left > 0 ? (state.photo.duck ? mint : coral) : inFrame ? mint : cream;
        const size = left > 0 ? 11 : radius;
        for (const side of [-1, 1]) {
            for (const top of [-1, 1]) {
                const px = x + side * size, py = y + top * size;
                ctx.fillStyle = ink;
                ctx.fillRect(px + side, py + top, -side * 9, -top * 4);
                ctx.fillRect(px + side, py + top, -side * 4, -top * 9);
                ctx.fillStyle = color;
                ctx.fillRect(px, py, -side * 7, -top * 2);
                ctx.fillRect(px, py, -side * 2, -top * 7);
            }
        }
        ctx.fillStyle = ink;
        ctx.fillRect(x - 1, y - 1, 3, 3);
        ctx.fillStyle = cream;
        ctx.fillRect(x, y, 1, 1);
        if (left > 0) {
            const duration = state.photo.delay;
            ctx.fillStyle = ink;
            ctx.fillRect(x - 11, y + 15, 22, 4);
            ctx.fillStyle = color;
            ctx.fillRect(x - 10, y + 16, Math.round(20 * (1 - left / duration)), 2);
        }
    }

    function printPhoto(ctx, helpers, photo, age) {
        const x = 34, y = 158 + (helpers.reduced ? 0 : Math.max(0, 14 - age) * 2);
        ctx.fillStyle = ink;
        ctx.fillRect(x - 19, y - 15, 38, 35);
        ctx.fillStyle = photo.duck.gold ? gold : cream;
        ctx.fillRect(x - 18, y - 14, 36, 33);
        ctx.fillStyle = '#ff9990';
        ctx.fillRect(x - 16, y - 12, 32, 24);
        duckSprite(ctx, helpers, photo.duck, x, y, 0);
        if (photo.centered) star(ctx, x + 15, y - 10, 4, cream);
    }

    function capture(ctx, state, helpers, atlas) {
        const {photo} = state;
        if (!photo) return;
        const {duck, award} = photo;
        const age = state.tick - photo.tick;
        // Anchor feedback at the exposure, even as the player aims at the next duck.
        const {x, y} = duck || photo;
        if (age <= 12) {
            const strip = helpers.image(duck ? 'duckshot-hit.png' : 'duckshot-miss.png');
            const frame = helpers.reduced ? 1 : Math.floor((age - 1) / 2);
            if (duck && age <= 8) {
                // Briefly freeze the photographed pose, then shrink it into the burst.
                const scale = helpers.reduced ? 1 : Math.min(1, (9 - age) / 4);
                ctx.save();
                ctx.translate(x, y);
                ctx.scale(scale, scale);
                duckSprite(ctx, helpers, duck, 0, 0, helpers.reduced ? 0 : Math.floor((duck.flutter + photo.tick) / 3) % 4);
                ctx.restore();
            }
            if (strip) ctx.drawImage(strip, frame * 49, 0, 48, 48, x - 24, y - 24, 48, 48);
        }
        const label = duck ? 'HIT +' + award : 'MISS';
        const half = label.length * 3 + 4;
        const cx = Math.max(half + 1, Math.min(width - half - 1, x));
        const lift = helpers.reduced ? 0 : Math.min(8, Math.floor(age / 2));
        const cy = y < 46 ? y + 30 + lift : y - 30 - lift;
        ctx.fillStyle = ink;
        ctx.fillRect(cx - half - 1, cy - 8, half * 2 + 2, 17);
        ctx.fillStyle = duck ? (duck.gold ? gold : mint) : coral;
        ctx.fillRect(cx - half, cy - 7, half * 2, 15);
        ctx.fillStyle = ink;
        ctx.fillRect(cx - half + 2, cy - 5, half * 2 - 4, 11);
        led(ctx, atlas, label, cx, cy - 3);
    }

    function draw(ctx, state, helpers) {
        const atlas = helpers.image('midway-led.png');
        if (state.tick === 0) {
            helpers.image('duckshot-hit.png');
            helpers.image('duckshot-miss.png');
        }
        const aim = (!helpers.spectator && cursors.get(state)) || state.aim;
        marsh(ctx, state.tick, helpers);
        photographer(ctx, state, helpers, aim);
        if (state.photo?.duck) printPhoto(ctx, helpers, state.photo, state.tick - state.photo.tick);
        flock(ctx, state, helpers);
        led(ctx, atlas, 'SNAPS ' + state.photos, 34, 185, true);
        led(ctx, atlas, 'COMBO X' + Math.max(1, state.combo), 286, 185, true);
        ctx.fillStyle = state.tick > maxTicks - 150 ? coral : gold;
        ctx.fillRect(0, 0, Math.ceil(width * (1 - state.tick / maxTicks)), 2);
        focus(ctx, state, aim);
        capture(ctx, state, helpers, atlas);
    }

    function status(state) {
        const seconds = state.over ? 0 : Math.ceil((flightTicks - state.tick % flightTicks) / 30);
        return 'FLIGHT ' + (state.flight + 1) + '/3 · ' + seconds + 's';
    }

    return {
        width, height, input, draw, status, accent: '#ffcb72',
        objective: 'Center each duck for extra points. Chain photos up to ×5. Golden ducks count double!',
        gamepadControls: 'Aim with the left stick or D-pad. Press A to snap',
        controls: 'Tap or click a duck, or aim with arrows / WASD and snap with Space.'
    };
});
