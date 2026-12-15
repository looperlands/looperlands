// Warm Sunrays ribbons and canopy occlusion, opt-in per authored scene.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.ForestSunrays = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    const cap = x => Math.max(0, Math.min(1, x));
    const ease = x => { x = cap(x); return x * x * (3 - 2 * x); };
    const altitudes = [16, 27, 38];
    const spacing = 164;
    const step = 3;
    const guard = 96;
    const reach = 120;

    function canMask(scene, pointFrame) {
        return scene?.weatherExposure !== 'indoor' && scene?.id != null && pointFrame?.sceneShadows === true &&
            String(pointFrame.terrain?.sceneId) === String(scene.id);
    }

    function heightColumns(terrain, raised, ox, oy, w, h, step) {
        // Conservatively reduce the native per-pixel map to the atmospheric grid.
        const out = new Uint8Array(w * h);
        let rowStart = Math.max(0, terrain.y - oy);
        const rowEnd = Math.min(h * step, terrain.y + terrain.height - oy);
        const colStart = Math.max(0, terrain.x - ox);
        const colEnd = Math.min(w * step, terrain.x + terrain.width - ox);
        for (; rowStart < rowEnd; rowStart++) {
            const destRow = Math.floor(rowStart / step) * w;
            const sourceRow = (oy + rowStart - terrain.y) * terrain.width + ox - terrain.x;
            for (let x = colStart; x < colEnd;) {
                const col = Math.floor(x / step), end = Math.min(colEnd, (col + 1) * step);
                let peak = out[destRow + col];
                for (; x < end; x++) peak = Math.max(peak, terrain.ground[sourceRow + x]);
                out[destRow + col] = peak;
            }
        }
        for (const {stamp, x, y, flip} of raised) {
            const levels = stamp.elevated.levels, x0 = terrain.x + x - ox, y0 = terrain.y + y - oy;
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


    function createHeightMask(pointFrame, left, top, width, height) {
        const {terrain, dynamic, scenery} = pointFrame;
        // Pan over fixed terrain and props. Characters are deliberately not
        // baked into the cache, so a moving player cannot leave a phantom shadow.
        const props = (dynamic || []).slice(0, scenery?.length || 0).filter(prop => prop.casts);
        const raised = [...(terrain.raised || [])];
        for (const {stamp, x, y, flip} of props) {
            if (stamp.elevated?.levels.length) raised.push({stamp, x: x - terrain.x, y: y - terrain.y, flip});
        }
        const pad = reach / step;
        const cols = width + 2 * pad, rows = height + 2 * pad;
        const grid = heightColumns(terrain, raised, left - reach, top - reach, cols, rows, step);
        const data = new Uint8ClampedArray(width * height * 4);
        const rayLength = 21;
        const addresses = new Int32Array(altitudes.length * rayLength);
        const heights = new Float32Array(addresses.length);
        for (let ray = 0; ray < altitudes.length; ray++) {
            for (let i = 0; i < rayLength; i++) {
                const dist = i * 5, z = altitudes[ray] + dist * .58, index = ray * rayLength + i;
                addresses[index] = Math.floor((1 - dist + z) / step) * cols + Math.floor((1 + dist * .5) / step);
                heights[index] = z;
            }
        }
        const fx0 = left + 1 - terrain.x, fy0 = top + 1 - terrain.y;
        let y = 0;
        function advance(deadline, now) {
            // Once the cheap column raster is available, bound ray work per
            // frame. Keep drawing the previous world-space mask while it fills.
            do {
                const rayRow = (y + pad) * cols + pad;
                const fy = fy0 + y * step;
                const faceRow = fy >= 0 && fy < terrain.height ? fy * terrain.width : -1;
                for (let x = 0; x < width; x++) {
                    let occlusion = 0;
                    const cell = rayRow + x;
                    for (let first = 0; first < addresses.length; first += rayLength) {
                        let hit = 0;
                        for (let i = first; i < first + rayLength; i++) {
                            const depth = grid[cell + addresses[i]] - heights[i];
                            if (depth >= 8) { hit = 8; break; }
                            if (depth > hit) hit = depth;
                        }
                        occlusion += hit;
                    }
                    const fx = fx0 + x * step;
                    const face = faceRow >= 0 && fx >= 0 && fx < terrain.width ? terrain.face[faceRow + fx] : 0;
                    data[(y * width + x) * 4 + 3] =
                        Math.round(158 * Math.max(occlusion / (altitudes.length * 8), .88 * cap((face - 5) / 30)));
                }
                y++;
            } while (y < height && now() < deadline);
            return y >= height;
        }
        return {advance, data};
    }

    function heightMask(pointFrame, left, top, width, height) {
        const work = createHeightMask(pointFrame, left, top, width, height);
        work.advance(Infinity, () => 0);
        return work.data;
    }

    function ribbonPixels(width, height) {
        const data = new Uint8ClampedArray(width * height * 4);
        for (let y = 0, i = 0; y < height; y++) {
            const along = y / (height - 1);
            const fade = (.96 - .42 * along) * (1 - ease((along - .62) / .38));
            for (let x = 0; x < width; x++, i += 4) {
                const across = Math.abs((x + .5) / width * 2 - 1);
                // Short pixel bands define the edge without large, repeating teeth.
                const edge = Math.round((1 - ease((across - .38) / .55)) * 5) / 5;
                const grain = .94 + .12 * ((x * 13 + y * 37 + x * y * 11) & 15) / 15;
                data[i] = 255;
                data[i + 1] = Math.round(212 - 10 * along);
                data[i + 2] = Math.round(112 - 16 * along);
                data[i + 3] = Math.round(191 * edge * (1 - across * .78) * fade * grain);
            }
        }
        return data;
    }

    function beam(offset, anchor, height, time, hash) {
        const phase = hash(offset, 2, 8) * 6.28, open = .5 + .5 * Math.sin(time * .42 + phase);
        return {
            x: offset * spacing - anchor + hash(offset, 3, 8) * 44 + Math.sin(time * .29 + phase) * 3.2,
            breadth: 31 + hash(offset, 4, 8) * 13 + open * 4,
            length: height * (.68 + hash(offset, 1, 8) * .21),
            opacity: .77 + .22 * open
        };
    }

    class Pass {
        constructor(createCanvas = (width, height) => new OffscreenCanvas(width, height), now = () => performance.now()) {
            this.createCanvas = createCanvas;
            this.now = now;
            this.clear();
        }

        clear() {
            this.region = this.mask = this.layer = this.pending = null;
        }

        maskFor(pointFrame, view, width, height) {
            const {cameraX: x, cameraY: y, mapId} = view, {sceneId} = pointFrame.terrain;
            const matches = region => region?.width === width && region.height === height && region.sceneId === sceneId && region.mapId === mapId;
            const contains = (region, inset) => x >= region.left + inset && y >= region.top + inset &&
                x + width <= region.right - inset && y + height <= region.bottom - inset;
            if (this.region && !matches(this.region)) this.clear();
            const cached = this.region;
            if (cached && contains(cached, 20)) return cached;
            const deadline = this.now() + 2;
            if (!matches(this.pending) || !contains(this.pending, 0)) {
                const left = Math.floor(x / step) * step - guard / 2;
                const top = Math.floor(y / step) * step - guard / 2;
                const w = Math.ceil((width + 2 * guard) / step), h = Math.ceil((height + 2 * guard) / step);
                this.pending = {left, top, width, height, right: left + w * step,
                    bottom: top + h * step, sceneId, mapId, w, h, work: createHeightMask(pointFrame, left, top, w, h)};
            }
            const {work, w, h, ...region} = this.pending;
            if (!work.advance(deadline, this.now)) return cached;
            this.mask = this.surface(this.mask, w, h);
            this.paint(this.mask, work.data);
            this.pending = null;
            return this.region = region;
        }

        surface(canvas, width, height) {
            return canvas?.width === width && canvas?.height === height ? canvas : this.createCanvas(width, height);
        }

        paint(canvas, bytes) {
            const ctx = canvas.getContext('2d');
            const image = ctx.createImageData(canvas.width, canvas.height);
            image.data.set(bytes);
            ctx.putImageData(image, 0, 0);
        }

        drawRibbons(ctx, view, time, intensity, hash) {
            const scale = view.scale || 1, {width, height} = ctx.canvas;
            const nativeWidth = width / scale, nativeHeight = height / scale;
            if (!this.ribbon) {
                this.ribbon = this.createCanvas(64, 128);
                this.paint(this.ribbon, ribbonPixels(64, 128));
            }
            const anchor = view.cameraX * .25 + view.cameraY * .125;
            ctx.save();
            const opacity = ctx.globalAlpha;
            ctx.globalCompositeOperation = 'screen';
            ctx.imageSmoothingEnabled = false;
            for (let i = Math.floor(anchor / spacing); i <= Math.ceil((anchor + nativeWidth + nativeHeight * .5) / spacing); i++) {
                const ray = beam(i, anchor, nativeHeight, time, hash);
                ctx.save();
                ctx.transform(scale, 0, -.5 * scale, scale, ray.x * scale, 0);
                ctx.globalAlpha = opacity * intensity * ray.opacity;
                ctx.drawImage(this.ribbon, -ray.breadth * .4, 0, ray.breadth, ray.length);
                ctx.globalAlpha = opacity * intensity * .15;
                ctx.drawImage(this.ribbon, ray.breadth * .57, 1, Math.max(7, ray.breadth * .31), ray.length * .72);
                ctx.restore();
            }
            ctx.restore();
        }

        draw(ctx, view, pointFrame, time, intensity, hash) {
            if (!pointFrame) {
                if (this.region || this.pending) this.clear();
                this.drawRibbons(ctx, view, time, intensity, hash);
                return;
            }
            const scale = view.scale || 1, {width, height} = ctx.canvas;
            const region = this.maskFor(pointFrame, view, width / scale, height / scale);
            if (!region) {
                this.drawRibbons(ctx, view, time, intensity, hash);
                return;
            }
            this.layer = this.surface(this.layer, width, height);
            const layer = this.layer.getContext('2d');
            layer.clearRect(0, 0, width, height);
            this.drawRibbons(layer, view, time, intensity, hash);
            layer.save();
            layer.globalCompositeOperation = 'destination-out';
            layer.imageSmoothingEnabled = true;
            layer.drawImage(this.mask, (region.left - view.cameraX) * scale, (region.top - view.cameraY) * scale,
                this.mask.width * step * scale, this.mask.height * step * scale);
            layer.restore();
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            ctx.drawImage(this.layer, 0, 0);
            ctx.restore();
        }
    }

    return {canMask, heightMask, beam, ribbonPixels, Pass};
});
