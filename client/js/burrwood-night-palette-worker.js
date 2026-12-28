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
        '052433 062133 07283b 07293a 051d2e 071b30 0c3946 0b3948 051322 061824',
        'grass'
    );
    ramp('459b54 4da459 3e8e4e 7ac547 337d49', '052c36 063139 052534 113843 061d2f', 'grass');
    ramp('c78f49 d3984b bd8745 e4aa4f b27e42', '29212e 302533 241e2a 4f3240 201b28', 'grass');
    ramp(
        'edb974 ecc175 f7cc7c f2bf79 e1ae6d dab16b ffdf9a f8d18c d4a467 cda461',
        '483451 493754 55405e 533d5a 3e2e4a 402e4a 745271 644967 362848 312542',
        'road'
    );
    ramp(
        '097996 098e9b 0a84a4 086f8a 35cabc 13aeb3 07677f 9cf7d5',
        '031436 072355 041f4b 031233 0262a2 04447f 020f27 3993ca',
        'pond'
    );
    ramp(
        '104e67 145772 125874 0f485f 1c958a 146e80 0e4258 4fcab0',
        '051635 062342 091d45 031129 065480 034977 040e1f 4597be',
        'pond'
    );
    ramp(
        '0e3338 105340 1b7748 27984b 6cb936 a5d736 e0ef5d',
        '020e22 031b28 042d39 06433f 26724b 73ab52 bed857',
        'leaves'
    );
    ramp(
        '132c3b 123d4c 0e5554 117562 17a76c 4bcf81 9aef9c',
        '030e20 02162a 032240 053458 075782 128597 43bbb5',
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
        '085760 063642 3dcba9 15af98 0c7d7e e5ffff fb642f ffd138 fff199 ff9373 f44b4e ff435c bc3347',
        'sprigs'
    );
    ramp(
        '99c653 749f49 b5a245 94cb55 59a954 e8ae5b dfaa68 86c459 6cb459',
        '08283b 061b2e 202139 082a38 051c2f 3e3048 483451 072439 052634',
        'grass'
    );
    ramp('cf9258 ffd68c eab471 c38a54 dfa366', '392a43 6f5163 493654 352641 44304c', 'road');
    function shade(night, { lights, hot, outdoor, ox, oy, W, H, mask, stride }) {
        const { irradiance, pitch } = bakeLights(W, H, lights);
        const image = night.getImageData(0, 0, W, H),
            buf = image.data;

        const forest = outdoor && oy < 160 * 16;
        for (let k = 0; k < buf.length; k += 4) {
            if (!buf[k + 3]) continue;
            const r = buf[k],
                g = buf[k + 1],
                b = buf[k + 2],
                lum = Math.max(r, g, b);
            const pos = k / 4,
                x = (pos % W) + ox,
                y = Math.floor(pos / W) + oy;
            const tag = mask[Math.floor(pos / W / 16) * stride + Math.floor((pos % W) / 16)];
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
                if (surface === 'autumn' && forest && x < 86 * 16 && y < 80 * 16) blue += 20;
            } else {
                const k = lum / 255,
                    flare = Math.max(0, k - 0.69);
                red = 4 + r * (0.29 + k * 0.26 + flare * 0.61);
                green = 4 + g * (0.28 + k * 0.22 + flare * 0.54);
                blue = 11 + b * 0.54 + lum * 0.08;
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
            const i = (((y - oy) >> 1) * pitch + ((x - ox) >> 1)) * 3;
            const ar = Math.min(1.05, irradiance[i]),
                ag = Math.min(1.02, irradiance[i + 1]),
                ab = Math.min(1, irradiance[i + 2]);
            buf[k] = red + (r * 0.81 + 31) * ar * reflect;
            buf[k + 1] = green + (g * 0.83 + 34) * ag * reflect;
            buf[k + 2] = blue + (b * 0.67 + 44) * ab * reflect;
        }
        night.putImageData(image, 0, 0);
    }

    self.BurrwoodPalette = { shade, hash, parseColor, rgb };
})();
