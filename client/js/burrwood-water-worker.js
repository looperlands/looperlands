// The water painter already clips to the visible channel, including gaps under reeds.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./watersurfaces'));
    else root.drawBurrwoodWater = factory(root.WaterSurfaces);
})(typeof self !== 'undefined' ? self : null, function (water) {
    'use strict';
    const {shore, tile} = water;
    const {sin, cos, floor, round} = Math;
    const beds = new WeakMap();
    const step = 4;

    // Sample depth at quarter resolution, with enough margin to walk without
    // rebuilding the colours every frame. Currents can overlap a larger pool.
    function riverbed(surface, left, top, right, bottom) {
        const cached = beds.get(surface);
        if (cached && left >= cached.x && top >= cached.y &&
            right <= cached.x + cached.w && bottom <= cached.y + cached.h) return cached;

        const pad = 6 * tile;
        const x = floor(left / step) * step - pad, y = floor(top / step) * step - pad;
        const canvas = new OffscreenCanvas(Math.ceil((right + pad - x) / step), Math.ceil((bottom + pad - y) / step));
        const ink = canvas.getContext('2d', {willReadFrequently: true});
        const colors = ink.createImageData(canvas.width, canvas.height);
        const {area} = surface;
        for (let j = 0; j < canvas.height; j++) {
            const py = y + j * step + step / 2;
            for (let i = 0; i < canvas.width; i++) {
                const px = x + i * step + step / 2;
                const depth = shore(area, px, py);
                if (depth <= 0) continue;
                const ripple = sin(px * .094 + py * .051) * sin(py * .135 - px * .022);
                const light = .5 + .31 * sin(px * .038 + py * .057 + ripple) + .19 * cos(px * .08 - py * .022);
                const shallows = Math.max(0, 1 - depth / 18) * (area.flow ? .65 : 1);
                const offset = (j * canvas.width + i) * 4;
                colors.data[offset] = 8 + 30 * light + 65 * shallows;
                colors.data[offset + 1] = 103 + 103 * light + 56 * shallows;
                colors.data[offset + 2] = 125 + 70 * light + 34 * shallows;
                // The tile mask also has holes under overhanging trees and lily pads.
                // Ease back into the original water there so no square border is visible.
                const cover = Math.min(1, depth / 16);
                colors.data[offset + 3] = 190 * cover * cover * (3 - 2 * cover);
            }
        }
        ink.putImageData(colors, 0, 0);
        const bed = {canvas, x, y, w: canvas.width * step, h: canvas.height * step};
        beds.set(surface, bed);
        return bed;
    }

    function highlights(ctx, area, screen, t, sun) {
        // Anchor crests to the map. Include offscreen centres of long glints.
        for (let row = floor((screen.y - 6) / 11); row * 11 < screen.y + screen.h + 6; row++) {
            for (let col = floor((screen.x - 12) / 17); col * 17 < screen.x + screen.w + 12; col++) {
                const seed = (Math.imul(col, 73856093) ^ Math.imul(row, 19349663)) >>> 0;
                if (seed % 3) continue;
                const x = col * 17 + seed % 16, y = row * 11 + (seed >>> 8) % 10;
                const wave = cos(t * 2.4 + (seed % 47));
                const depth = shore(area, x, y);
                if (depth <= 0) continue;
                if (depth < 14) {
                    ctx.fillStyle = '#d7ffd3';
                    ctx.globalAlpha = sun * (.34 + .25 * wave);
                    ctx.fillRect(x - 3, y + round(wave), 5 + seed % 7, 1);
                    ctx.fillRect(x - 5, y + round(wave) + 2, 3, 1);
                }
                if (wave < .76 || seed % 5) continue;
                const peak = (wave - .76) / .24;
                const size = round(3 * peak);
                ctx.fillStyle = '#fffad3';
                ctx.globalAlpha = sun * peak;
                ctx.fillRect(x - size - 1, y, size * 2 + 3, 1);
                ctx.fillRect(x, y - size, 1, size * 2 + 1);
            }
        }
    }

    return function drawBurrwoodWater(ctx, surface, screen, view, t, band) {
        const daylight = (view.daylight ?? 1) * view.sunlit.water;
        if (!daylight) return;
        const {box} = surface;
        const left = Math.max(box.x, screen.x), right = Math.min(box.x + box.w, screen.x + screen.w);
        const top = Math.max(box.y, screen.y), bottom = Math.min(box.y + box.h, screen.y + screen.h);
        const bed = riverbed(surface, left, top, right, bottom);
        const sun = view.sunlight * (1 - (view.rain || 0)) * view.sunlit.water;
        ctx.save();
        if (view.sunlit.split > 0) {
            const cut = round(screen.w * view.sunlit.split);
            ctx.beginPath();
            ctx.rect(screen.x + cut, screen.y, screen.w - cut, screen.h);
            ctx.clip();
        }
        ctx.imageSmoothingEnabled = true;
        ctx.globalAlpha = daylight * (.72 + .28 * (view.clearSky ?? 1));
        ctx.drawImage(bed.canvas, bed.x, bed.y, bed.w, bed.h);
        if (band && sun > 0) {
            // Reuse the game's animated caustics, intensified on the bed below
            // the fish. The regular surface pass and reflections stay intact.
            ctx.imageSmoothingEnabled = false;
            ctx.globalAlpha = .60 * sun;
            ctx.globalCompositeOperation = 'lighter';
            const width = band.canvas.width;
            for (let x = floor(left / width) * width; x < right; x += width) {
                ctx.drawImage(band.canvas, x, band.y);
            }
            if (view.ambienceEnabled !== false && view.waterEffects?.reflections !== false) {
                highlights(ctx, surface.area, screen, t, sun);
            }
        }
        ctx.restore();
    };
});
