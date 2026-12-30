(function () {
    const { hash } = self.BurrwoodPalette;
    // The eight molten inks in gorge.pxa. Copper decks and basalt have their
    // own ramps, even at the same brightness as the river.
    const magma = new Set([0xd6441b, 0xf34a08, 0xfe6508, 0xff8310, 0xff9e13, 0xffd72e, 0xffed49, 0xfff898]);

    function distanceToBank(width, height, rgba) {
        const depth = new Uint8Array(width * height);
        // Two chamfer passes measure how far a sample can travel in either
        // axis without touching a bank. Leave the outside border at zero.
        for (let y = 1; y < height - 1; y++) {
            for (let i = y * width + 1; i < (y + 1) * width - 1; i++) {
                const p = i * 4;
                if (!rgba[p + 3] || !magma.has((rgba[p] << 16) | (rgba[p + 1] << 8) | rgba[p + 2])) continue;
                depth[i] = 1 + Math.min(15, depth[i - 1], depth[i - width - 1], depth[i - width], depth[i - width + 1]);
            }
        }
        for (let i = depth.length - width - 2; i > width; i--) {
            if (depth[i]) depth[i] = Math.min(depth[i], 1 + Math.min(depth[i + 1], depth[i + width - 1],
                depth[i + width], depth[i + width + 1]));
        }
        return depth;
    }

    function vents(width, height, depth) {
        const sites = [];
        for (let row = 0; row < height; row += 29) {
            for (let col = 0; col < width; col += 35) {
                const id = row * width + col;
                const x = col + 6 + Math.floor(hash(id) * 23);
                const y = row + 5 + Math.floor(hash(id * 17) * 19);
                if (x >= width || y >= height || depth[y * width + x] < 9) continue;
                const large = depth[y * width + x] >= 12 && hash(id * 43) < 0.4;
                const period = 2500 + hash(id * 31) * 2900;
                sites.push({x, y, large, period, offset: period * hash(id * 71)});
            }
        }
        return sites;
    }

    // Cross two slow currents in world space. Compute the wave terms once
    // per column and row. The original highlights travel with the surface.
    function ripple(buffer, tick, width, height, depth, rgba) {
        const { image, left, top, across, along } = buffer;
        const t = tick / 20;
        const pixels = image.data;
        pixels.fill(0);
        const right = Math.min(width, left + image.width), bottom = Math.min(height, top + image.height);
        for (let x = Math.max(0, left); x < right; x++) {
            across[x - left] = 1.4 * Math.sin(x * 0.085 - t * 1.35);
            along[x - left] = 1.8 * Math.sin(x * 0.1 - t * 1.72) + 1.2 * Math.sin(x * 0.17 + t * 0.86);
        }
        for (let y = Math.max(0, top); y < bottom; y++) {
            const dx = 2.7 * Math.sin(y * 0.11 - t * 1.89) + 1.4 * Math.sin(y * 0.21 + t * 0.9);
            const dy = 1.6 * Math.sin(y * 0.112 - t * 1.5);
            for (let x = Math.max(0, left); x < right; x++) {
                const i = y * width + x;
                if (depth[i] <= 2) continue;
                const strength = Math.min(1, (depth[i] - 2) / 6);
                const u = Math.round(strength * (dx + across[x - left]));
                const v = Math.round(strength * (dy + along[x - left]));
                const src = (i + u + v * width) * 4;
                const dst = ((y - top) * image.width + x - left) * 4;
                pixels[dst] = rgba[src];
                pixels[dst + 1] = rgba[src + 1];
                pixels[dst + 2] = rgba[src + 2];
                pixels[dst + 3] = 255;
            }
        }
        buffer.ctx.putImageData(image, 0, 0);
    }

    self.BurrwoodMagma = magma;
    self.createBurrwoodLava = function (width, height, rgba, surface) {
        const depth = distanceToBank(width, height, rgba);
        const sites = vents(width, height, depth);
        let buffer;
        return function draw(ctx, left, top, time, boil) {
            const w = ctx.canvas.width, h = ctx.canvas.height;
            // Keep a small margin so camera motion between 20 Hz water
            // ticks only repositions the cached native-resolution surface.
            const pad = 12, tick = Math.floor(time / 50);
            if (!buffer || buffer.w !== w || buffer.h !== h) {
                const layer = surface(w + pad * 2, h + pad * 2, true);
                const image = layer.createImageData(layer.canvas.width, layer.canvas.height);
                buffer = {w, h, ctx: layer, image, across: new Float32Array(image.width), along: new Float32Array(image.width)};
            }
            if (tick !== buffer.tick || left < buffer.left || top < buffer.top ||
                left > buffer.left + 2 * pad || top > buffer.top + 2 * pad) {
                buffer.left = left - pad;
                buffer.top = top - pad;
                buffer.tick = tick;
                ripple(buffer, tick, width, height, depth, rgba);
            }
            ctx.drawImage(buffer.ctx.canvas, buffer.left - left, buffer.top - top);
            if (!boil) return;
            for (const {x, y, large, period, offset} of sites) {
                const u = x - left, v = y - top;
                if (u < -10 || u >= w + 10 || v < -8 || v >= h + 12) continue;
                const frame = Math.floor(((time + offset) % period) / (large ? 104 : 84));
                if (frame < 10) ctx.drawImage(boil, frame * 20, large ? 0 : 20, 20, 20, u - 10, v - 12, 20, 20);
            }
        };
    };
})();
