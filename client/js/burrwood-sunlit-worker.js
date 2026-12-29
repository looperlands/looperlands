// Filtered woodland light. Bake the canopy once at native resolution, then
// move its shadow and scattering gently in map space as the leaves sway.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = () =>
        factory(require('./burrwood-light-worker'), require('./burrwood-surface-map').BurrwoodSurfaceMap);
    else {
        if (!root.BurrwoodLight) importScripts('burrwood-light-worker.js');
        if (!root.BurrwoodSurfaceMap) importScripts('burrwood-surface-map.js');
        root.RendererExtensions.register('burrwood-sunlit', factory(root.BurrwoodLight, root.BurrwoodSurfaceMap));
    }
})(typeof self !== 'undefined' ? self : null, function (light, surfaces) {
    const {sin, cos, floor, round, max, min} = Math;
    const size = 384;
    const clamp = n => min(1, max(0, n));
    const smooth = n => n * n * (3 - 2 * n);
    function random(x, y) {
        let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    function canopy(x, y, period) {
        const u = x / period, v = y / period, i = floor(u), j = floor(v);
        const a = smooth(u - i), b = smooth(v - j);
        const wrap = size / period;
        const row = k => (1 - a) * random(i, k) + a * random((i + 1) % wrap, k);
        return (1 - b) * row(j) + b * row((j + 1) % wrap);
    }

    let field;
    function bake() {
        const canvas = new OffscreenCanvas(size, size), ink = canvas.getContext('2d');
        const image = ink.createImageData(size, size);
        for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
            // Patchy openings with small breaks in the leaf shapes along the edges.
            const gap = .49 * canopy(x, y, 96) + .27 * canopy(y, x, 32) + .14 * canopy(x, y, 12)
                + .07 * canopy(y, x, 6) + .03 * canopy(x, y, 3);
            const light = smooth(clamp((gap - .395) * 4.65));
            const bright = light > .52;
            image.data[i] = bright ? 255 : 23;
            image.data[i + 1] = bright ? 224 : 48;
            image.data[i + 2] = bright ? 121 : 79;
            image.data[i + 3] = bright ? (light - .52) * 96 : (.52 - light) * 132;
        }
        ink.putImageData(image, 0, 0);
        return canvas;
    }

    function project(ctx, view, time) {
        const {width, height} = ctx.canvas;
        const scale = view.scale;
        const x = round(-view.cameraX), y = round(-view.cameraY);
        ctx.scale(scale, scale);
        const scene = view.scene || view.weatherBounds;
        if (scene) {
            ctx.beginPath();
            ctx.rect(x + scene.x * 16, y + scene.y * 16, scene.width * 16, scene.height * 16);
            ctx.clip();
        }
        ctx.translate(x, y);
        return {x: -x, y: -y, w: width / scale, h: height / scale,
            sway: round(2 * sin(time * .61) + sin(time * .94))};
    }

    function sunlight(settings, view) {
        if (view.ambienceEnabled === false || view.mapId !== settings.mapId ||
            !settings.sceneIds.includes(Number(view.sceneId))) return 0;
        return (1 - light.nightOpacity(view.daylight)) * view.sunlight * view.clearSky;
    }

    // The lower half of a building may be in the ground batch while the
    // upper half is drawn over players. Neither half should get ground tint.
    const walls = new WeakMap();
    function wallBands(tiles, tileset) {
        const rows = new Map();
        for (const {tileid, cellid, gridW} of tiles) {
            const runs = surfaces.facadeRuns(tileset, tileid);
            if (!runs) continue;
            const left = (cellid % gridW) * 16, top = floor(cellid / gridW) * 16;
            for (const {y, start, end} of runs) {
                if (!rows.has(top + y)) rows.set(top + y, []);
                rows.get(top + y).push({left: left + start, right: left + end});
            }
        }
        // Adjacent rows of a straight wall need only one set of GPU quads.
        const bands = [];
        for (const top of [...rows.keys()].sort((a, b) => a - b)) {
            const spans = rows.get(top).sort((a, b) => a.left - b.left);
            const last = bands.at(-1);
            if (last?.bottom === top && spans.length === last.spans.length && spans.every((span, i) =>
                span.left === last.spans[i].left && span.right === last.spans[i].right)) {
                last.bottom++;
            } else bands.push({top, bottom: top + 1, spans});
        }
        walls.set(tiles, bands);
        return bands;
    }

    function clipGroundLight(ctx, view, image) {
        if (image && image !== '/img/parallax/burrwood-dapple.png') return;
        const {tiles, tileset} = view.sources || {};
        if (!tiles?.length || !tileset) return;
        const bands = walls.get(tiles) || wallBands(tiles, tileset);
        if (!bands.length) return;
        // The parallax image can move by fractions of a pixel. Its cutouts
        // stay on the same whole pixels as the terrain in both renderers.
        const x = -round(-view.cameraX), y = -round(-view.cameraY);
        const {width, height} = ctx.canvas;
        const right = x + width, bottom = y + height;
        let start = y;
        ctx.beginPath();
        for (const band of bands) {
            if (band.bottom <= y) continue;
            if (band.top >= bottom) break;
            if (band.top > start) ctx.rect(0, start - y, width, band.top - start);
            const h = band.bottom - band.top;
            let left = x;
            for (const wall of band.spans) {
                if (wall.left >= right) break;
                if (wall.left > left) ctx.rect(left - x, band.top - y, wall.left - left, h);
                left = max(left, wall.right);
            }
            if (left < right) ctx.rect(left - x, band.top - y, right - left, h);
            start = band.bottom;
        }
        // An explicit zero-height span also clips a fully covered GPU batch.
        ctx.rect(0, start - y, width, max(0, bottom - start));
        ctx.clip();
    }

    function drawGround(ctx, settings, view) {
        const intensity = sunlight(settings, view);
        if (!intensity) return;
        const t = view.reducedMotion ? 0 : view.parallaxTime / 1000;
        clipGroundLight(ctx, view);
        const {x, y, w, h, sway} = project(ctx, view, t);
        field ||= bake();
        ctx.globalAlpha = intensity;
        const startX = floor((x - sway) / size) * size + sway;
        const shift = round(1.5 * sin(t * .72));
        for (let row = floor((y - shift) / size) * size + shift; row < y + h; row += size) {
            for (let col = startX; col < x + w; col += size) ctx.drawImage(field, col, row);
        }
    }

    // A soft bundle of shafts, brightest near the canopy, fading into the ground.
    // The thin breaks and motes are rendered on the same pixel grid as the sprites.
    function shaft(ctx, viewport, x, y, w, time, seed) {
        const h = 224, slant = .54, strip = 4;
        // The beam drifts left as it descends. Clip in beam space and keep
        // partial strips on the original grid so their opacity never shifts.
        const first = max(0, viewport.y - y, (x - viewport.x - viewport.w) / slant);
        const end = min(h, viewport.y + viewport.h - y, (x + w - viewport.x) / slant);
        if (first >= end) return;
        const amount = .82 + .18 * sin(seed + time * .67);
        ctx.save();
        ctx.translate(x, y);
        ctx.transform(1, 0, -slant, 1, 0, 0);
        const beam = ctx.createLinearGradient(0, 0, w, 0);
        for (const [at, alpha] of [[0, 0], [.15, .16], [.3, .45], [.34, .18], [.54, .82],
            [.7, .62], [.83, .11], [.88, .3], [1, 0]]) beam.addColorStop(at, 'rgba(255,230,151,' + alpha + ')');
        ctx.fillStyle = beam;
        const opacity = ctx.globalAlpha * amount;
        for (let j = floor(first / strip) * strip; j < end; j += strip) {
            ctx.globalAlpha = opacity * .34 * min(j / 38, 1) * (1 - j / h);
            ctx.fillRect(0, j, w, strip);
        }
        ctx.restore();
    }

    function draw(ctx, settings, view) {
        const intensity = sunlight(settings, view);
        if (!intensity) return;
        const t = view.reducedMotion ? 0 : view.parallaxTime / 1000;
        // The foreground canvas may already be translated by camera shake.
        // Only the clipping window moves, never the seed grid.
        const {e, f} = ctx.getTransform();
        const viewport = project(ctx, view, t);
        const {x, y, w, h, sway} = viewport;
        viewport.x -= e / view.scale;
        viewport.y -= f / view.scale;
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = intensity;
        for (let j = floor((y - 230) / 173); j * 173 < y + h + 70; j++) {
            for (let i = floor((x - 165) / 229); i * 229 < x + w + 135; i++) {
                const s = random(i, j);
                const left = i * 229 + round(s * 77) + sway;
                const top = j * 173 - round(random(j, i) * 67);
                shaft(ctx, viewport, left, top, round(46 + 36 * s), t, s * 12);
            }
        }
        ctx.fillStyle = '#fff1aa';
        for (let j = floor((y - 12) / 44); j * 44 < y + h + 12; j++) {
            for (let i = floor((x - 12) / 44); i * 44 < x + w + 12; i++) {
                const seed = random(i, j);
                const phase = t * .96 + seed * 31;
                const glow = max(0, sin(phase));
                if (!glow) continue;
                ctx.globalAlpha = intensity * glow * .85;
                ctx.fillRect(i * 44 + round(seed * 44 + sin(phase * .7) * 9),
                    j * 44 + round(random(j, i) * 44 + cos(phase * .55) * 10), seed < .18 ? 2 : 1, 1);
            }
        }
    }
    return {layer: 'foreground', mapId: 'burrwood', clipGroundLight, drawGround, draw};
});
