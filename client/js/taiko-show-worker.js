// The stage artwork is fixed to the map. All offsets are native pixels from
// the midpoint between bass and drums, independent of the spectator's zoom.
(function () {
    const {colors} = self.BandArt;
    const icons = [];
    const ink = '#16112d', white = '#fff6db';
    const {round, sin, PI} = Math;

    function visible(ctx, show, view) {
        const x = show.x - view.cameraX, y = show.y - view.cameraY;
        return x > -275 && x < ctx.canvas.width / view.scale + 275 &&
            y > -275 && y < ctx.canvas.height / view.scale + 275;
    }

    function rect(ctx, x, y, w, h, color) {
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
    }

    function label(ctx, text, x, y, width, size, color) {
        ctx.font = size + 'px GraphicPixel, monospace';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillStyle = color;
        ctx.fillText(text, x, y, width);
    }

    // Give each player half a side screen. Keep the instruments on the inner
    // edges so that even a narrow view can see which part is sounding.
    function sideScreen(ctx, show, slot, view) {
        const stand = show.stands[slot];
        const left = slot < 2;
        const x = left ? -269 : 163, y = -8 + (slot % 2) * 25;
        const name = stand.name || (show.duration ? 'Backing' : 'Open');
        const edge = round(show.x - view.cameraX) + x;
        const width = Math.min(97, left ? edge + 97 : ctx.canvas.width / view.scale - edge);
        if (width <= 0) return;
        const tone = colors[slot];
        const age = view.healthTime - stand.at;
        const pulse = !view.reducedMotion && age >= 0 && age < 480 ? (1 - age / 480) ** 2 : 0;
        rect(ctx, x, y, 97, 25, ink);
        rect(ctx, x + (left ? 95 : 0), y, 2, 24, tone);
        if (!icons[slot]) {
            icons[slot] = new OffscreenCanvas(32, 32);
            self.BandArt.draw(icons[slot].getContext('2d'), slot);
        }
        ctx.drawImage(icons[slot], x + (left ? 73 : 3), y + 1 - round(pulse * 2), 22, 22);
        if (width < 46) return;
        const center = round(x + (left ? 97 - (width + 25) / 2 : (width + 25) / 2));
        label(ctx, name, center, y + 8, width - 32, 9, stand.name ? white : '#b5abc9');
        for (let i = 0; i < 13; i++) {
            const height = 1 + round(pulse * (6 + 3 * sin(i * 5 + slot)));
            rect(ctx, x + (left ? 4 : 29) + 5 * i, y + 21 - height, 4, height, tone);
        }
    }

    function marquee(ctx, show, view, elapsed) {
        const count = elapsed < 0 ? Math.ceil(-elapsed / show.beat) : 0;
        const title = count ? show.title + '  ·  ' + count : show.title;
        const progress = show.duration ? Math.min(1, Math.max(0, elapsed / show.duration)) : 0;
        // The top of the backing screen can be above the camera from the foot
        // of the runway. In that case put the title on the front of the stage.
        if (show.y - view.cameraY < 79) {
            label(ctx, 'Taiko Live', -84, 43, 74, 8, colors[0]);
            label(ctx, title, 55, 43, 94, 8, white);
            if (progress) rect(ctx, 8, 48, round(94 * progress), 1, colors[1]);
            return;
        }
        rect(ctx, -93, -86, 192, 39, ink);
        label(ctx, 'TAIKO LIVE', 3, -72, 91, 12, colors[0]);
        label(ctx, title, 3, -59, 176, 11, white);
        rect(ctx, -87, -50, 180, 1, '#4b3868');
        if (progress) rect(ctx, -87, -50, round(180 * progress), 1, colors[1]);
        for (let i = 0; i < 4; i++) {
            const lit = count ? 4 - count === i : show.beat && !view.reducedMotion && Math.floor(elapsed / show.beat) % 4 === i;
            for (const side of [-1, 1]) {
                const x = 1 + side * (52 + 8 * i);
                rect(ctx, x, lit ? -77 : -74, 4, lit ? 10 : 4, colors[i]);
            }
        }
    }

    self.RendererExtensions.register('taiko-screens', {
        layer: 'foreground',
        draw(ctx, show, view) {
            if (!visible(ctx, show, view)) return;
            ctx.scale(view.scale, view.scale);
            if (view.ambienceEnabled !== false) self.TaikoRig.draw(ctx, show.stands, view);
            ctx.translate(round(show.x - view.cameraX), round(show.y - view.cameraY));
            marquee(ctx, show, view, show.duration ? view.healthTime - show.startedAt : 0);
            for (let slot = 0; slot < show.stands.length; slot++) sideScreen(ctx, show, slot, view);
        }
    });

    function fans(ctx, phase, moving) {
        for (const side of [-1, 1]) {
            for (let row = 0; row < 2; row++) {
                const shade = row ? '#171127' : '#2d2149';
                for (let i = 0; i < 10; i++) {
                    const x = side * (63 + 13 * i + row * 6);
                    const bounce = moving ? round(3 * Math.max(0, sin(phase * PI + i * .65 + row))) : 0;
                    const y = 62 + row * 13 + round(3 * sin(i * 8 + row)) - bounce;
                    const tone = colors[(i + row * 2) % 4];
                    rect(ctx, x - 6, y + 20, 13, 2, '#100b245c');
                    rect(ctx, x - 5, y + 17, 4, 4, shade);
                    rect(ctx, x + 1, y + 17, 4, 4, shade);
                    rect(ctx, x - 6, y + 11, 12, 7, shade);
                    rect(ctx, x - 4, y + 9, 8, 3, shade);
                    rect(ctx, x - 3, y, 6, 1, tone);
                    rect(ctx, x - 4, y + 1, 8, 9, shade);
                    rect(ctx, x - 4, y + 1, 2, 1, tone);
                    rect(ctx, x - 5, y + 3, 10, 5, shade);
                    if ((i + row) % 3 !== 0) continue;
                    rect(ctx, x + 5, y + 3, 3, 11, shade);
                    rect(ctx, x + 5, y - 5, 3, 8, tone);
                    rect(ctx, x + 6, y - 4, 1, 6, white);
                }
            }
        }
    }

    function confetti(ctx, age) {
        if (age < 0 || age > 1.8) return;
        for (const side of [-1, 1]) {
            for (let i = 0; i < 22; i++) {
                const t = age - i % 4 * .04;
                if (t <= 0) continue;
                const x = side * (134 + round(t * (17 + 22 * sin(i * 48))));
                const y = 53 + round(t * (99 * t - 148 + 27 * sin(i * 13)));
                if (y < 48) rect(ctx, x, y, 2, 2 + i % 3, colors[i % 4]);
            }
        }
    }

    self.RendererExtensions.register('taiko-crowd', {
        layer: 'ground',
        draw(ctx, show, view) {
            if (view.ambienceEnabled === false || !visible(ctx, show, view)) return;
            const elapsed = view.healthTime - show.startedAt;
            const lastHit = Math.max(...show.stands.map(s => s.at ?? -Infinity));
            const age = view.healthTime - lastHit;
            if (!show.duration && age > 3200) return;
            ctx.translate(show.x - view.cameraX, show.y - view.cameraY);
            ctx.globalAlpha = show.duration ? 1 : Math.min(1, (3200 - age) / 800);
            const glow = ctx.createRadialGradient(0, 0, 12, 0, 0, 275);
            glow.addColorStop(0, '#2613412b');
            glow.addColorStop(.4, '#211341c8');
            glow.addColorStop(.63, '#211341c8');
            glow.addColorStop(1, '#160e3200');
            rect(ctx, -275, -275, 550, 550, glow);
            const phase = show.beat ? elapsed / show.beat : Math.min(1, age / 480);
            fans(ctx, phase, !view.reducedMotion);
            if (show.beat && elapsed >= 0 && !view.reducedMotion) confetti(ctx, (phase % 16) * show.beat / 1000);
        }
    });
})();
