// One sprite sheet for a whole volley. The native foreground batches all the
// sparks as WebGPU instances, including in photos. Canvas uses the same crops.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else root.createBeachShells = factory;
})(typeof self !== 'undefined' ? self : null, function () {
    const palettes = {
        gold: [255, 158, 28], cyber: [19, 255, 191], ice: [52, 164, 255],
        neon: [255, 42, 124], arcane: [166, 68, 255]
    };
    const accent = {gold: 'ice', cyber: 'gold', ice: 'cyber', neon: 'gold', arcane: 'neon'};
    const rows = Object.keys(palettes);
    const glow = {left: 0, size: 33}, star = {left: 33, size: 15}, bead = {left: 48, size: 9};
    const ember = {left: 57, size: 5}, streak = {left: 62, size: 1};
    const width = 64, height = rows.length * glow.size;
    const paletteY = Object.fromEntries(rows.map((name, row) => [name, row * glow.size]));

    function atlas(upload) {
        const pixels = new Uint8ClampedArray(width * height * 4);
        for (const name of rows) {
            const color = palettes[name];
            for (const sprite of [glow, star, bead, ember, streak]) {
                const {left, size} = sprite, r = (size - 1) / 2;
                for (let y = -r; y <= r; ++y) for (let x = -r; x <= r; ++x) {
                    const d = Math.hypot(x, y);
                    const ray = sprite === star && (!x || !y);
                    const core = sprite === ember || sprite === streak ? .45 : 1;
                    const hot = sprite === glow ? 0 : d === 0 ? core : ray ? .8 : 0;
                    const halo = Math.max(0, 1 - d / (r + 1)) ** 2;
                    const i = ((paletteY[name] + y + r) * width + left + x + r) * 4;
                    for (let c = 0; c < 3; c++) pixels[i + c] = color[c] + (255 - color[c]) * hot;
                    pixels[i + 3] = 255 * (ray ? Math.sqrt(halo) : halo);
                }
            }
        }
        if (upload) return upload(width, height, pixels, 'Party Beach sparks');
        const image = new OffscreenCanvas(width, height);
        image.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
        return image;
    }

    // Sample trajectories by age, never by frame count. A spectator arriving
    // mid-burst gets exactly the same trails without replaying the simulation.
    const maxTrail = 32;
    const shells = new WeakMap();
    function particles(shot) {
        if (shells.has(shot)) return shells.get(shot);
        let seed = shot.seed;
        const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
        const points = [];
        const {shape, radius, palette} = shot;
        const palm = shape === 'palm', willow = shape === 'willow';
        const add = (angle, distance, color, life, trail, bright) => {
            points.push({dx: Math.cos(angle) * radius * distance, dy: Math.sin(angle) * radius * distance * .84,
                color, life, trail, bright, phase: random() * 6.28, gravity: (willow ? 18 : palm ? 16 : 12) * (.8 + random() * .4)});
        };
        if (palm || willow) {
            // Closely spaced embers follow each of the long arcing fronds.
            const fronds = willow ? 36 : 17;
            for (let i = 0; i < fronds; i++) {
                const angle = willow ? i * Math.PI * 2 / fronds : -Math.PI / 2 + (i / (fronds - 1) - .5) * 3.24;
                const reach = .85 + random() * .2;
                add(angle, reach, palette, willow ? 2.68 : 2.1, maxTrail, true);
                for (let j = 0; j < (willow ? 5 : 8); j++) {
                    add(angle + (random() - .5) * .1, reach * (.69 + random() * .33), j === 0 ? 'gold' : palette,
                        (willow ? 1.7 : 1.3) + random() * .95, 5, false);
                }
            }
        } else {
            // A dense spherical shell or two sharply defined concentric rings.
            const ring = shape === 'ring';
            for (let i = 0; i < 160; i++) {
                const inner = ring && i >= 96;
                const angle = i * Math.PI * 2 / (inner ? 64 : ring ? 96 : 160);
                const reach = ring ? (inner ? .62 : 1) : Math.sqrt(1 - random() ** 2);
                const bright = i % 9 === 0;
                const trail = ring ? 4 : bright ? 22 : 7;
                add(angle + random() * .021, reach * (.96 + random() * .08),
                    inner ? accent[palette] : palette, 1.45 + random() * .85, trail, bright);
            }
        }
        for (let i = 0; i < 52; i++) {
            add(random() * Math.PI * 2, .12 + random() * .36, i % 3 ? 'gold' : accent[palette],
                .62 + random() * .75, 4, i % 11 === 0);
        }
        shells.set(shot, points);
        return points;
    }

    let image, output;
    function beginFrame(upload) {
        if (!image || output !== upload) {
            image = atlas(upload);
            output = upload;
        }
    }

    function spark(ctx, color, sprite, x, y, alpha, w, h = w) {
        if (alpha <= .025) return;
        const {left, size} = sprite;
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.drawImage(image, left, paletteY[color], size, size,
            Math.round(x - w / 2), Math.round(y - h / 2), w, h);
    }

    function reflection(ctx, x, age, power, color, width) {
        spark(ctx, color, glow, x, -17, .54 * power, width * 2, 78);
        for (let i = 0; i < 27; i++) {
            const y = -44 + i * 2.4;
            const wave = Math.sin(i * 14 + age * 4);
            const size = Math.ceil(width * (.19 + .12 * wave));
            const offset = Math.sin(i * 8 + age * 3) * width * .32;
            const alpha = power * (1 - i / 34);
            spark(ctx, color, streak, x + offset, y, alpha * (.55 + .3 * wave), size, 1);
            spark(ctx, color, bead, x - offset * .73, y + 1, alpha, size * 2 + 1, 3);
        }
    }

    function launch(ctx, shot, progress) {
        const {x, launchX, height, palette} = shot;
        // Leave the last sparks hanging briefly after ignition of the shell.
        for (let i = 48; i >= 0; i--) {
            const p = progress - i * .011;
            if (p < 0 || p >= 1) continue;
            const dx = launchX + (x - launchX) * p + Math.sin(p * 12) * (1 - p);
            const dy = -height * p * (1.7 - .7 * p);
            const spread = Math.sin(i * 13 + p * 17) * i * .15;
            spark(ctx, 'gold', ember, dx + spread, dy + i * .16, 1 - i / 49, 3);
            if (i < 25) spark(ctx, palette, i ? bead : star, dx, dy, 1 - i / 25, i ? 5 : 19);
            if (!i) spark(ctx, 'gold', glow, dx, dy, .65, 26);
        }
    }

    const reach = new Float32Array(maxTrail + 1);
    function burst(ctx, shot, age) {
        const {x, height, radius, palette, shape} = shot;
        const y = -height;
        const drag = shape === 'willow' || shape === 'palm' ? 1.75 : 2.55;
        spark(ctx, palette, glow, x, y, .63 * Math.exp(-age * 1.3), radius * 2.8);
        if (age < .24) spark(ctx, 'gold', star, x, y, 1 - age / .24, 58);
        // Every star in this shell samples the same drag curve.
        const step = .025;
        const samples = Math.min(maxTrail, Math.floor(age / step));
        for (let i = 0; i <= samples; i++) reach[i] = 1 - Math.exp(-drag * (age - i * step));
        for (const point of particles(shot)) {
            const {dx, dy, life, color, gravity, phase, bright, trail} = point;
            if (age > life + Math.max(.49, trail * step)) continue;
            const flicker = Math.sin(phase + age * 25);
            // Drag slows the outward motion. Gravity keeps the falling tips
            // moving after the sphere has opened and the launch trail has cooled.
            for (let i = Math.min(trail, samples); i >= 0; i--) {
                const t = age - i * step;
                if (t > life) break;
                const px = x + dx * reach[i], py = y + dy * reach[i] + gravity * t * t;
                const fade = Math.min(1, (life - t) * 3, -py / 14);
                if (i) {
                    const light = (bright ? .93 : .6) * (1 - i / (trail + 1)) * fade;
                    spark(ctx, color, ember, px, py, light, bright ? 5 : 3);
                } else {
                    const twinkle = t < life * .55 ? 1 : .68 + .32 * flicker;
                    spark(ctx, color, bright && flicker > .1 ? star : bead, px, py, fade * twinkle,
                        bright ? 11 : 7);
                }
            }
            // Small, delayed pops break up the fading outline.
            const pop = age - life - phase * .05;
            if (pop > 0 && pop < .17) {
                const distance = 1 - Math.exp(-drag * life);
                const py = y + dy * distance + gravity * life * life;
                if (py < -4) spark(ctx, phase < 3 ? 'gold' : color, star, x + dx * distance + flicker * 2,
                    py, Math.sin(Math.PI * pop / .17), 9);
            }
        }
    }

    function draw(ctx, shot, age) {
        const progress = age / shot.burstAt;
        const seconds = (age - shot.burstAt) / 1000;
        if (progress < 1.54) launch(ctx, shot, progress);
        if (seconds < 0) {
            reflection(ctx, shot.launchX, seconds, .68 * (1 - progress), 'gold', 26);
            return;
        }
        reflection(ctx, shot.x, seconds, Math.exp(-seconds * .94), shot.palette, shot.radius);
        burst(ctx, shot, seconds);
    }

    function finale(ctx, duck, age, alpha) {
        const x = 96, y = -135;
        reflection(ctx, x, age, alpha * .65, 'gold', 72);
        spark(ctx, 'gold', glow, x, y, alpha * .66, 94);
        for (let i = 0; i < 44; i++) {
            const phase = i * Math.PI / 22 + age * .28;
            spark(ctx, i % 4 ? 'gold' : 'ice', star, x + Math.cos(phase) * 40, y + Math.sin(phase) * 33,
                alpha * (.55 + .45 * Math.sin(age * 8 + i * 2)), i % 3 ? 5 : 11);
        }
        ctx.globalAlpha = alpha;
        ctx.drawImage(duck, x - 24, y - 20, 48, 40);
    }
    return {beginFrame, draw, finale};
});
