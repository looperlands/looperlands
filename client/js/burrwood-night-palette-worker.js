(function () {
    function rgb(c) {
        return [c.r, c.g, c.b];
    }
    function parseColor(hex) {
        return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    }
    function hash(n) {
        return (Math.imul((n ^ 0xbe41) >>> 0, 2654435761) >>> 0) / 4294967296;
    }
    // Sample irradiance every two native pixels. Keep the terrain and its
    // material ramps at full resolution, including one-pixel water highlights.
    const falloff = Float32Array.from({ length: 1025 }, (_, i) => (1 - i / 1024) ** 2.4 / (1 + (2.6 * i) / 1024) / 255);
    function bakeLights(width, height, lights) {
        const pitch = Math.ceil(width / 2),
            rows = Math.ceil(height / 2);
        const irradiance = new Float32Array(pitch * rows * 3);
        for (const { x, y, r, c, power } of lights) {
            const right = Math.min(pitch, (x + r) / 2),
                bottom = Math.min(rows, (y + r) / 2);
            for (let j = Math.max(0, Math.floor((y - r) / 2)); j < bottom; j++) {
                const dy = (2 * j - y) ** 2;
                for (let i = Math.max(0, Math.floor((x - r) / 2)); i < right; i++) {
                    const d = ((2 * i - x) ** 2 + dy) / (r * r);
                    if (d >= 1) continue;
                    const f = falloff[Math.round(d * 1024)] * power,
                        k = (i + j * pitch) * 3;
                    irradiance[k] += f * c[0];
                    irradiance[k + 1] += f * c[1];
                    irradiance[k + 2] += f * c[2];
                }
            }
        }
        return { irradiance, pitch };
    }
    // Map Burrwood palette ramps independently. Preserve the bright ends of leaf,
    // bark and roof ramps, even in a part of the world without a nearby lamp.
    const swatches = new Map();
    function ramp(from, to, medium) {
        const colors = to.split(' ');
        from.split(' ').forEach((s, i) => swatches.set(parseInt(s, 16), [...parseColor(colors[i]), medium]));
    }
    ramp(
        '8ebc50 79b760 80be64 94c253 86b14d 71ac5a 8ece68 a2cf58 63a156 7ca54a',
        '14291f 12251c 182f24 1a3024 10231c 10211b 214133 244230 0d1816 101e19',
        'grass'
    );
    ramp('459b54 4da459 3e8e4e 7ac547 337d49', '123326 18382a 132b21 26422d 0e231e', 'grass');
    ramp('c78f49 d3984b bd8745 e4aa4f b27e42', '302423 382b24 2c201e 573a2d 251e1d', 'grass');
    ramp(
        'edb974 ecc175 f7cc7c f2bf79 e1ae6d dab16b ffdf9a f8d18c d4a467 cda461',
        '503b34 543f38 624940 5c4639 46332f 493430 805f49 705440 402f2c 382a2a',
        'road'
    );
    ramp(
        '097996 098e9b 0a84a4 086f8a 35cabc 13aeb3 07677f 9cf7d5',
        '081b27 12313e 0b2836 081722 207070 14515e 06121b 56a99f',
        'pond'
    );
    ramp(
        '104e67 145772 125874 0f485f 1c958a 146e80 0e4258 4fcab0',
        '0a1a23 102b35 0d2832 091720 176260 135153 061015 64aca0',
        'pond'
    );
    ramp(
        '0e3338 105340 1b7748 27984b 6cb936 a5d736 e0ef5d',
        '091719 0c241e 113524 1a4a2d 437d39 83ad49 cdd75b',
        'leaves'
    );
    ramp(
        '132c3b 123d4c 0e5554 117562 17a76c 4bcf81 9aef9c',
        '091616 0c201d 0e3027 154534 1b6848 36945c 75bd7c',
        'leaves'
    );
    ramp(
        '4c2332 803031 b14b23 db701f ffa329 ffd337 fff083',
        '180c21 32112a 5b1837 97263b d34736 f88235 ffb845',
        'autumn'
    );
    ramp('631837 981637 d53922 f45b22 ff9427 ffd347', '230e25 55122e 8c1f3a b92d3e f55832 ff9e41', 'autumn');
    ramp(
        '462038 733039 ac4e2c e58434 ffc252 171831 22182d',
        '1c0d23 3e192b 702933 b34e2e f3984d 07091c 0c0819',
        'root'
    );
    ramp(
        '9b5231 86452d 71362a 552a31 492334 c48149 ac663b da9857 46283a',
        '573037 452332 371a2b 241226 180f21 9f5942 70383a bf794f 1a0e22',
        'wood'
    );
    ramp(
        '63993f 537e41 c8db57 9fc944 71af40 fffad5 eea038 ffc951 ffe987 ff8050 e34f37 b4323a b86b32',
        '235c36 153f2a a1c85b 76b34f 44863c e5ffff fb642f ffd138 fff199 ff9373 f44b4e ff435c bc3347',
        'sprigs'
    );
    ramp(
        '99c653 749f49 b5a245 94cb55 59a954 e8ae5b dfaa68 86c459 6cb459',
        '172d20 11221a 2d2b20 183026 0f221b 48342e 503b34 15291f 142c20',
        'grass'
    );
    ramp('cf9258 ffd68c eab471 c38a54 dfa366', '43312b 7d5d49 533d35 3e2c29 4d3830', 'road');
    // A scroll replaces the terrain canvas but most world pixels remain identical.
    // Keep only the last raster per layer. Match the actual source, material and
    // incident light so changes to a door, shadow or lamp still take effect.
    const previous = new Map();
    function beginShade(night, { W, H, lights }) {
        const image = night.getImageData(0, 0, W, H);
        const pixels = new Uint32Array(image.data.buffer, image.data.byteOffset, W * H);
        return { image, pixels, source: pixels.slice(), row: 0, ...bakeLights(W, H, lights) };
    }

    // A tile row has one material and eight RGB light samples. Compare the
    // row together so the usual scroll doesn't recheck each sample twice.
    function reuseStrip(work, last, pos, old, light, oldLight) {
        for (let k = 0; k < 24; k++) {
            if (work.irradiance[light + k] !== last.irradiance[oldLight + k]) return false;
        }
        for (let k = 0; k < 16; k++) {
            if (work.source[pos + k] !== last.source[old + k]) return false;
        }
        for (let k = 0; k < 16; k++) work.pixels[pos + k] = last.pixels[old + k];
        return true;
    }

    // Keep an incomplete palette private to this terrain revision. Neither the
    // canvas nor the previous-frame cache can expose partially shaded rows.
    function shade(night, patch, rows = patch.H) {
        const { layer, hot, outdoor, ox, oy, W, H, mask, stride } = patch;
        const work = patch.shading ??= beginShade(night, patch);
        const { image, pixels, source, irradiance, pitch } = work;
        const buf = image.data;
        const last = previous.get(layer);
        const dx = ox - (last?.ox ?? ox), dy = oy - (last?.oy ?? oy);
        const reuse = last && last.W === W && last.H === H && last.outdoor === outdoor &&
            last.hot === hot && dx % 16 === 0 && dy % 16 === 0 && Math.abs(dx) < W && Math.abs(dy) < H;
        // World origin deltas are in pixels. Materials are on a 16px grid and
        // lighting is stored as RGB triplets on a 2px grid.
        const pixelOffset = dy * W + dx;
        const cellOffset = (dy / 16) * stride + dx / 16;
        const lightOffset = ((dy / 2) * pitch + dx / 2) * 3;
        const forest = outdoor && oy < 160 * 16;
        const end = Math.min(H, work.row + rows);
        for (let row = work.row; row < end; row++) {
            const y = row + oy;
            const canReuse = reuse && row + dy >= 0 && row + dy < H;
            const maskRow = (row >> 4) * stride, lightRow = (row >> 1) * pitch;
            for (let col = 0; col < W; col++) {
                const pos = row * W + col, k = pos * 4;
                const cell = maskRow + (col >> 4), tag = mask[cell];
                const i = (lightRow + (col >> 1)) * 3;
                if (canReuse && !(col & 15) && col + 16 <= W && col + dx >= 0 && col + dx + 16 <= W &&
                    tag === last.mask[cell + cellOffset] && reuseStrip(work, last, pos, pos + pixelOffset, i, i + lightOffset)) {
                    col += 15;
                    continue;
                }
                if (!buf[k + 3]) continue;
                const x = col + ox;
                const r = buf[k],
                    g = buf[k + 1],
                    b = buf[k + 2],
                    lum = Math.max(r, g, b);
                const sw = outdoor && swatches.get(r * 65536 + g * 256 + b);
                let red,
                    green,
                    blue,
                    reflect = 0.82;
                if (hot) {
                    if (tag === 7) {
                        red = r * 0.89;
                        green = g * 0.84;
                        blue = b * 0.95;
                        reflect = 0.55;
                    } else if ((r > 135 && r > 1.5 * g && b < 95) || (r > 210 && g > 140)) continue;
                    else {
                        red = r * 0.6 + 6;
                        green = g * 0.52 + 5;
                        blue = b * 0.8 + 11;
                        reflect = 0.87;
                    }
                } else if (!outdoor) {
                    red = r * 0.49 + b * 0.035 + 6;
                    green = g * 0.47 + b * 0.048 + 6;
                    blue = b * 0.69 + lum * 0.12 + 10;
                } else if (tag === 2 && b > 105 && g > r * 0.87 && g > 96 && (!sw || sw[3] !== 'grass')) {
                    // The spray reflects the whole luminous spectrum even at night.
                    red = r * 0.83;
                    green = g * 0.99;
                    blue = b * 1.1;
                    reflect = 0.18;
                } else if (sw) {
                    const surface = sw[3],
                        wave = Math.sin(x * 0.021 + y * 0.01) + Math.sin(y * 0.037 - x * 0.011) * 0.45;
                    let k = 1;
                    if (surface === 'leaves' || surface === 'autumn') {
                        k = 0.86 + wave * 0.2;
                        if (forest && surface === 'autumn' && x < 86 * 16 && y < 80 * 16) k *= 0.64;
                    } else if (surface === 'pond') {
                        k = 1.04 + wave * 0.18;
                        reflect = 0.53;
                    } else if (surface === 'road') {
                        k = (y > 108 * 16 && y < 132 * 16 ? 1.25 : 0.96) + wave * 0.065;
                        reflect = 0.83;
                    } else if (surface === 'grass') {
                        k = 0.93 + wave * 0.13;
                        reflect = 0.73;
                    }
                    red = sw[0] * k;
                    green = sw[1] * k;
                    blue = sw[2] * k;
                    if (surface === 'autumn' && forest && x < 86 * 16 && y < 80 * 16) blue += 8;
                } else {
                    const k = lum / 255,
                        flare = Math.max(0, k - 0.69);
                    red = 4 + r * (0.29 + k * 0.26 + flare * 0.61);
                    green = 4 + g * (0.28 + k * 0.22 + flare * 0.54);
                    blue = 7 + b * 0.46 + lum * 0.055;
                    if (tag === 3 && g > 130 && r > 200) {
                        red = r * 0.95;
                        green = g * 0.83;
                        blue = b * 0.82;
                    }
                    if (tag === 1 && b > 205 && g > 175 && r < 140) {
                        red = 3;
                        green = 12;
                        blue = 31;
                    }
                }
                const ar = Math.min(1.05, irradiance[i]),
                    ag = Math.min(1.02, irradiance[i + 1]),
                    ab = Math.min(1, irradiance[i + 2]);
                buf[k] = red + (r * 0.81 + 31) * ar * reflect;
                buf[k + 1] = green + (g * 0.83 + 34) * ag * reflect;
                buf[k + 2] = blue + (b * 0.67 + 44) * ab * reflect;
            }
        }
        work.row = end;
        if (end < H) return false;
        patch.shading = null;
        night.putImageData(image, 0, 0);
        // Generated surfaces occupy transparent pixels in the cached terrain.
        // Share the completed two-pixel light grid with those surfaces.
        if (layer === 'background') patch.field = {irradiance, pitch, ox, oy};
        previous.set(layer, {W, H, ox, oy, hot, outdoor, mask, irradiance, source, pixels});
        return true;
    }

    self.BurrwoodPalette = { shade, hash, parseColor, rgb, swatches };
})();
