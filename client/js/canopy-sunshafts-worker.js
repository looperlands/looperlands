// Sparse atmospheric scattering from the native height-shadow field.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.CanopySunshafts = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    const clamp = x => Math.max(0, Math.min(1, x));
    const ease = x => {
        x = clamp(x);
        return x * x * (3 - 2 * x);
    };
    const altitudes = [13, 20, 27, 34, 41];
    const crossSamples = [-11, -7, -4, -2, 2, 4, 7, 11];
    const snap = 24;
    function enabled(mapId, scene, sun, options, enabledCompositor, directLight = 1) {
        return mapId === 'burrwood' && String(scene?.id) === '1' &&
            scene.weatherExposure === 'outdoor' && !!enabledCompositor &&
            options?.shadows !== false && !options?.inspectShadowProxies &&
            !!sun?.sun && sun.strength >= .045 && directLight > .15;
    }
    function heightColumns(field, ox, oy, w, h, step) {
        // Conservatively reduce the native per-pixel map to the atmospheric grid.
        const out = new Uint8Array(w * h);
        for (let y = 0; y < h * step; y++) {
            const sy = oy + y - field.y;
            if (sy < 0 || sy >= field.height) continue;
            const row = sy * field.width;
            for (let x = 0; x < w * step; x++) {
                const sx = ox + x - field.x;
                if (sx < 0 || sx >= field.width) continue;
                const i = Math.floor(y / step) * w + Math.floor(x / step);
                out[i] = Math.max(out[i], field.ground[row + sx]);
            }
        }
        for (const {stamp, x, y, flip} of field.raised || []) {
            const levels = stamp.elevated.levels, x0 = field.x + x - ox, y0 = field.y + y - oy;
            if (x0 >= w * step || x0 + stamp.width < 0 || y0 >= h * step || y0 + stamp.elevated.bottom < 0) continue;
            levels.forEach((runs, z) => {
                for (const r of runs || []) {
                    const rx = x0 + (flip ? stamp.width - r.x - r.width : r.x);
                    const x1 = Math.max(0, Math.floor(rx / step)), x2 = Math.min(w - 1, Math.floor((rx + r.width - 1) / step));
                    const y1 = Math.max(0, Math.floor((y0 + r.y) / step)), y2 = Math.min(h - 1, Math.floor((y0 + r.y + r.depth) / step));
                    for (let iy = y1; iy <= y2; iy++) for (let ix = x1; ix <= x2; ix++) {
                        const i = iy * w + ix;
                        out[i] = Math.max(out[i], z);
                    }
                }
            });
        }
        return out;
    }

    function scatter(field, {left, top, width, height}, sun, step = 4) {
        const {x: sx, y: sy} = sun;
        const peak = field.casterHeight ?? 160;
        const pad = 224;
        // Air is sampled at several heights. Screen y + z is the map cell below it.
        const originX = left - pad, originY = top - pad;
        const nw = Math.ceil(width / step), nh = Math.ceil(height / step);
        const gw = Math.ceil((width + 2 * pad) / step), gh = Math.ceil((height + 2 * pad) / step);
        const columns = heightColumns(field, originX, originY, gw, gh, step);
        const getZ = (x, y) => {
            const cx = Math.floor(x / step), cy = Math.floor(y / step);
            return cx < 0 || cx >= gw || cy < 0 || cy >= gh ? 0 : columns[cy * gw + cx];
        };
        const radiance = new Float32Array(nw * nh), shade = new Float32Array(nw * nh);
        const faceSample = new Uint8Array(nw * nh);
        for (let py = 0; py < nh; py++) for (let px = 0; px < nw; px++) {
            const vx = px * step + step / 2, vy = py * step + step / 2, i = py * nw + px;
            const fx = Math.floor(left - field.x + vx), fy = Math.floor(top - field.y + vy);
            const face = fx >= 0 && fy >= 0 && fx < field.width && fy < field.height ? field.face[fy * field.width + fx] : 0;
            faceSample[i] = face;
            let light = 0;
            const groundX = pad + vx, groundY = pad + vy;
            for (const z of altitudes) {
                let deepest = 0;
                for (let t = 1; t <= 32; t++) {
                    const rise = t * 3.25;
                    if (z + rise >= peak) break;
                    const zMap = getZ(groundX - sx * rise, groundY + z - sy * rise);
                    deepest = Math.max(deepest, zMap - z - rise);
                    if (deepest >= 9) break;
                }
                const transmission = 1 - ease(deepest / 7);
                const weight = z <= 34 ? 1 : .75;
                light += transmission * weight;
            }
            radiance[i] = light / 4.75;
            shade[i] = 1 - radiance[i];
        }
        const im = {data: new Uint8ClampedArray(nw * nh * 4), width: nw, height: nh};
        const norm = Math.hypot(sx, sy - 1);
        const dx = sx / norm, dy = (sy - 1) / norm;
        const ux = -dy, uy = dx;
        const warmth = clamp((Math.abs(sx) - .45) / 1.28);
        const values = new Float32Array(nw * nh);
        for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
            const i = y * nw + x, o = i * 4;
            let ambient = 0, n = 0;
            for (const off of crossSamples) {
                const xx = Math.round(x + off * ux), yy = Math.round(y + off * uy);
                if (xx >= 0 && yy >= 0 && xx < nw && yy < nh) {ambient += shade[yy * nw + xx]; n++;}
            }
            // Only make sunlit air visible where nearby air is in the shade.
            const contrast = ease((ambient / Math.max(1, n) - .04) / .32);
            const aperture = ease((radiance[i] - .48) / .52);
            const overhead = 1 - .78 * ease(faceSample[i] / 28);
            const intensity = contrast * aperture * overhead;
            values[i] = intensity;
            im.data[o] = 255; im.data[o + 1] = Math.round(230 - 53 * warmth);
            im.data[o + 2] = Math.round(157 - 45 * warmth);
        }
        // Integrate scattering along the sun's projected direction, not a painted strip.
        for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
            const i = y * nw + x;
            const aperture = ease((radiance[i] - .33) / .67);
            if (!aperture) continue;
            let smooth = 0, ws = 0;
            for (let d = -11; d <= 11; d += 2) {
                const xx = Math.round(x + d * dx), yy = Math.round(y + d * dy), w = 1 - Math.abs(d) / 15;
                if (xx >= 0 && xx < nw && yy >= 0 && yy < nh) {smooth += values[yy * nw + xx] * w; ws += w;}
            }
            const result = clamp((values[i] * .32 + smooth / Math.max(1, ws) * .86) * aperture);
            im.data[i * 4 + 3] = Math.round((110 + 53 * warmth) * result * Math.min(1, Math.sqrt(sun.strength / .18)));
        }
        return {image: im, values, width: nw, height: nh, warmth};
    }

    class Pass {
        draw(ctx, data, sun, directLight, {scale, animationClock, reducedMotion}) {
            if (!data?.field) return;
            const {left, top, width, height, field} = data;
            const cachedLeft = Math.floor(left / snap) * snap;
            const cachedTop = Math.floor(top / snap) * snap;
            const step = Math.max(4, Math.ceil(Math.max(width / 190, height / 110)));
            const quantized = {x: Math.round(sun.x * 28) / 28, y: Math.round(sun.y * 28) / 28,
                strength: Math.round(sun.strength * 24) / 24};
            const key = [cachedLeft, cachedTop, width, height, step, quantized.x, quantized.y, quantized.strength].join(':');
            if (this.key !== key) {
                this.key = key;
                this.field = scatter(field, {left: cachedLeft, top: cachedTop,
                    width: width + snap, height: height + snap}, quantized, step);
                const {image, width: cols, height: rows} = this.field;
                if (this.surface?.width !== cols || this.surface?.height !== rows)
                    this.surface = new OffscreenCanvas(cols, rows);
                this.surface.getContext('2d').putImageData(new ImageData(image.data, cols, rows), 0, 0);
            }
            const {width: cols, height: rows, warmth, values} = this.field;
            const offsetX = cachedLeft - left, offsetY = cachedTop - top;
            ctx.save();
            ctx.scale(scale, scale);
            ctx.globalCompositeOperation = 'screen';
            ctx.imageSmoothingEnabled = true;
            ctx.globalAlpha = directLight;
            ctx.drawImage(this.surface, offsetX, offsetY, cols * step, rows * step);
            if (!reducedMotion) {
                ctx.globalCompositeOperation = 'source-over';
                ctx.fillStyle = warmth > .45 ? '#ffe4a8' : '#fff0c7';
                const t = animationClock * .00043;
                const endY = top + height, endX = left + width;
                for (let y = Math.floor(top / 17) * 17; y < endY; y += 17) {
                    for (let x = Math.floor(left / 17) * 17; x < endX; x += 17) {
                        const seed = ((x * 29 + y * 101) % 997 + 997) % 997;
                        if (seed % 3 === 0) continue;
                        const dx = x - left + 3 + 9 * Math.sin(seed + t * .51), dy = y - top + 4 + 7 * Math.cos(seed + t * .37);
                        const ix = Math.floor((dx - offsetX) / step), iy = Math.floor((dy - offsetY) / step);
                        if (ix < 0 || ix >= cols || iy < 0 || iy >= rows) continue;
                        const light = values[iy * cols + ix];
                        if (light < .29) continue;
                        ctx.globalAlpha = directLight * Math.min(.57, light * .58) * (.68 + .32 * Math.sin(seed + t));
                        ctx.fillRect(Math.floor(dx), Math.floor(dy), 1, 1);
                    }
                }
            }
            ctx.restore();
        }
    }

    return {enabled, heightColumns, scatter, Pass};
});
