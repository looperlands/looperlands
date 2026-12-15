// Native pixel water. Only the visible patch is rasterised, inside the painter's wet mask.
(function (root) {
    const {tile, currents, currentSpeed} = root.WaterSurfaces;
    const {sin, cos, round, floor} = Math;
    const seed = (x, y) => (Math.imul(x + 97, 7793) ^ Math.imul(y + 83, 13649)) >>> 0;

    // Find open stretches of north bank, keeping islands and gaps in the tile runs.
    function beaches(area) {
        const banks = [];
        for (let row = 1; row < area.rows.length; row++) {
            const spans = area.rows[row], prior = area.rows[row - 1];
            function add(start, end) {
                if (end - start < 3) return;
                banks.push({left: (area.x + start) * tile, right: (area.x + end) * tile, y: (area.y + row) * tile});
            }
            for (let i = 0; i < spans.length; i += 2) {
                let left = spans[i];
                const right = spans[i + 1];
                for (let j = 0; j < prior.length && left < right; j += 2) {
                    if (prior[j] >= right) break;
                    add(left, prior[j]);
                    left = Math.max(left, prior[j + 1]);
                }
                add(left, right);
            }
        }
        return banks;
    }

    // One seamless, foreshortened Voronoi light net. Animate the sampling bands,
    // never run the cell search or read pixels back during a frame. Keep the
    // pattern CPU-readable so a software destination doesn't pull it from the
    // GPU again for every two-pixel strip.
    function lightNet(ctx) {
        const canvas = new OffscreenCanvas(192, 96), ink = canvas.getContext('2d', {willReadFrequently: true});
        const image = ink.createImageData(192, 96);
        for (let y = 0; y < 96; y++) for (let x = 0; x < 192; x++) {
            const u = x / 24 + .12 * sin(y * Math.PI / 12), v = y / 12 + .13 * cos(x * Math.PI / 16);
            let near = Infinity, next = Infinity;
            for (let j = floor(v) - 1; j <= floor(v) + 1; j++) for (let i = floor(u) - 1; i <= floor(u) + 1; i++) {
                const s = seed((i + 16) % 8, (j + 16) % 8);
                const d = (u - i - .15 - (s % 71) / 100) ** 2 + (v - j - .15 - ((s >> 7) % 71) / 100) ** 2;
                if (d < near) {next = near; near = d;}
                else if (d < next) next = d;
            }
            const edge = next - near, index = (y * 192 + x) * 4;
            image.data[index] = 170;
            image.data[index + 1] = image.data[index + 2] = 255;
            image.data[index + 3] = edge < .052 ? 91 : edge < .13 ? 45 : edge < .22 ? 18 : 0;
        }
        ink.putImageData(image, 0, 0);
        return ctx.createPattern(canvas, 'repeat');
    }

    // Continue the shallows around both ends of a bank. A rectangular gradient
    // alone leaves an abrupt colour change where the coastline turns a corner.
    const shelfRadius = 144;
    const shelfColors = [[0, '#98ead1'], [.13, '#42d4c0'], [.32, '#17b8bb'], [.62, '#1185af'], [1, '#1185af00']];
    function shelf(ctx, bank) {
        const {left, right, y} = bank;
        const band = ctx.createLinearGradient(0, y - shelfRadius, 0, y + shelfRadius);
        for (const [distance, color] of shelfColors) {
            band.addColorStop((1 + distance) / 2, color);
            if (distance) band.addColorStop((1 - distance) / 2, color);
        }
        ctx.fillStyle = band;
        ctx.fillRect(left, y - shelfRadius, right - left, 2 * shelfRadius);
        for (const x of [left, right]) {
            const end = ctx.createRadialGradient(x, y, 0, x, y, shelfRadius);
            for (const [distance, color] of shelfColors) end.addColorStop(distance, color);
            ctx.fillStyle = end;
            ctx.fillRect(x === left ? x - shelfRadius : x, y - shelfRadius, shelfRadius, 2 * shelfRadius);
        }
    }

    const waterTime = view => view.reducedMotion ? 0 : floor(view.parallaxTime / 50) * .05;
    const swellLength = 34;
    const swellSpeed = 7;

    // Expose the water under the sand in two-pixel strips. A breaker reaching the
    // bank pushes the wet edge up the beach, then drains back over the same sand.
    function swash(ctx, sheet, sx, sy, size, px, py, t) {
        const scale = size / tile;
        const phase = t * swellSpeed / swellLength * Math.PI * 2;
        for (let offset = 0; offset < tile; offset += 2) {
            const x = px + offset;
            const surge = cos(phase - .65 + .52 * sin(x * .037));
            const ripple = 1.65 * sin(x * .061 - 1.4 * t) + .75 * sin(x * .139 + 2 * t);
            const height = tile - round(4.5 + 2.5 * surge + ripple);
            const y = py + height;
            ctx.drawImage(sheet, sx + offset * scale, sy, 2 * scale, height * scale, x, py, 2, height);
            const grain = seed(x, floor(t * 3));
            ctx.fillStyle = '#95bda881';
            ctx.fillRect(x, y - 1, 2, 1);
            ctx.fillStyle = '#ccf6d9aa';
            ctx.fillRect(x, y, 2, 3 + grain % 2);
            ctx.fillStyle = '#efffec';
            ctx.fillRect(x, y, 2, 1 + grain % 3);
            if (grain % 7 < 3) ctx.fillRect(x, y + 3 + grain % 4, 2, 1);
        }
    }

    function breakers(ctx, bank, left, right, t) {
        const start = Math.max(bank.left, left), end = Math.min(bank.right, right);
        const front = (t * swellSpeed) % swellLength;
        for (let x = start - start % 2; x < end; x += 2) {
            const swell = round(swellLength - front + 2 * sin(x * .046 + t * 1.4) + 2 * cos(x * .1 + t));
            const width = sin(x * .068 + 2 * t) + sin(x * .26 + t);
            if (width < -.83 || swell <= 0) continue;
            const strength = Math.min(1, front / 12, (swellLength - front) / 4);
            ctx.globalAlpha = strength * .7;
            ctx.fillStyle = '#0c878e70';
            ctx.fillRect(x, bank.y + swell + 1, 2, 1);
            ctx.fillStyle = '#ddfff1';
            ctx.fillRect(x, bank.y + swell, 2, width > 1 ? 2 : 1);
            ctx.globalAlpha = 1;
        }
    }

    function school(ctx, x, y, t, disturbances, now, reduced) {
        const phase = seed(x, y) % 100;
        for (let i = 0; i < 3 + phase % 4; i++) {
            const a = phase + t * .43 + i * .16;
            let fx = x + sin(a) * 43 + sin(i * 3.8) * 16;
            let fy = y + sin(a * 2) * 11 + cos(i * 2.4) * 8;
            let direction = cos(a);
            // A passing swimmer or an impact scatters the shoal. Return to formation as the wake fades.
            let pushX = 0, pushY = 0, strongest = 0;
            for (const mark of disturbances) {
                const dx = fx - mark.x, dy = fy - mark.y;
                if (Math.abs(dx) > 48 || Math.abs(dy) > 48) continue;
                const d = Math.max(1, Math.hypot(dx, dy)), age = (now - mark.now) / 950;
                const force = (1 - d / 48) * sin(age * Math.PI) * 34;
                if (force <= strongest) continue;
                strongest = force;
                pushX = dx * force / d;
                pushY = dy * force / d;
            }
            fx = round(fx + pushX);
            fy = round(fy + pushY);
            if (strongest > 3) direction = pushX;
            const sign = direction < 0 ? -1 : 1;
            const tail = reduced ? 0 : round(sin(t * 12 + i));
            ctx.fillStyle = '#10395357';
            ctx.fillRect(fx + 1, fy + 4, 7, 2);
            ctx.fillStyle = '#114675';
            ctx.fillRect(fx, fy, 7, 2);
            ctx.fillRect(fx + 1, fy - 1, 5, 4);
            ctx.fillRect(fx + 2 - sign * 4, fy - 1 + tail, 2, 4);
            ctx.fillStyle = i % 3 ? '#63d7da' : '#ffba67';
            ctx.fillRect(fx + 1, fy - 1, 5, 1);
            ctx.fillRect(fx + 2, fy, 3, 1);
            ctx.fillRect(fx + 2 - sign * 4, fy + tail, 2, 1);
            ctx.fillStyle = '#ceffea';
            ctx.fillRect(fx + 3 + 2 * sign, fy, 1, 1);
        }
    }

    class Ocean {
        // The depth colours depend only on the coastline. Keep a little extra
        // around the camera so running doesn't rebuild the gradients every frame.
        depthFor(surface, left, top, right, bottom) {
            const cached = this.depth;
            if (cached?.surface === surface && left >= cached.x && top >= cached.y &&
                right <= cached.x + cached.canvas.width && bottom <= cached.y + cached.canvas.height) return cached;

            const {box, banks} = surface;
            const padding = 8 * tile;
            const x = Math.max(box.x, left - padding), y = Math.max(box.y, top - padding);
            const endX = Math.min(box.x + box.w, right + padding), endY = Math.min(box.y + box.h, bottom + padding);
            const canvas = new OffscreenCanvas(endX - x, endY - y);
            const ink = canvas.getContext('2d', {willReadFrequently: true});
            ink.translate(-x, -y);
            ink.fillStyle = '#235e98';
            ink.fillRect(x, y, canvas.width, canvas.height);
            // Where the coast turns a corner the nearest bank wins, in either order.
            ink.globalCompositeOperation = 'lighten';
            for (const bank of banks) {
                if (bank.y + shelfRadius < y || bank.y - shelfRadius > endY ||
                    bank.right + shelfRadius <= x || bank.left - shelfRadius >= endX) continue;
                shelf(ink, bank);
            }
            this.depth = {surface, canvas, x, y};
            return this.depth;
        }
        // Extend just the paint mask. Foot sampling, contacts, and deck exclusions
        // continue to use the original tile geometry.
        withEdges(surface, path) {
            if (surface.edgeBase !== path) {
                const combined = new Path2D(path);
                for (const {x, y} of surface.area.edges) combined.rect(x * tile, y * tile, tile, tile);
                surface.edgeBase = path;
                surface.edgePath = combined;
            }
            return surface.edgePath;
        }
        drawEdges(ctx, edges, screen, sheet, columns, view) {
            const size = sheet.width / columns;
            const t = waterTime(view);
            for (const {x, y, gid, sand} of edges) {
                const px = x * tile, py = y * tile;
                if (px + tile <= screen.x || py + tile + (sand ? 7 : 0) <= screen.y ||
                    px >= screen.x + screen.w || py >= screen.y + screen.h) continue;
                const sx = (gid - 1) % columns * size, sy = floor((gid - 1) / columns) * size;
                if (sand) swash(ctx, sheet, sx, sy, size, px, py, t);
                else ctx.drawImage(sheet, sx, sy, size, size, px, py, tile, tile);
            }
        }
        draw(ctx, surface, screen, view, marks, tide) {
            const {box, area} = surface, options = view.waterEffects || {};
            const left = Math.max(box.x, screen.x), right = Math.min(box.x + box.w, screen.x + screen.w);
            const top = Math.max(box.y, screen.y), bottom = Math.min(box.y + box.h, screen.y + screen.h);
            const t = waterTime(view);
            const banks = tide && (surface.banks ||= beaches(area));
            if (tide) {
                const depth = this.depthFor(surface, left, top, right, bottom);
                ctx.drawImage(depth.canvas, depth.x, depth.y);
            }
            if (options.fish !== false) {
                ctx.globalAlpha = .8;
                const disturbances = marks.filter(m => m.type !== 'idle');
                for (let j = floor((top - box.y - 78) / 84); j * 84 < bottom - box.y; j++) {
                    if (j < 0) continue;
                    for (let i = floor((left - 152) / 186); i * 186 < right; i++) {
                        const s = seed(i, j);
                        school(ctx, i * 186 + 63 + s % 51, box.y + j * 84 + 49 + s % 43,
                            t, disturbances, view.healthTime, view.reducedMotion);
                    }
                }
                ctx.globalAlpha = 1;
            }
            if (options.refraction !== false) {
                // Drift the light pattern with the current. Still water keeps its slow ambient drift.
                const current = currents[area.flow];
                const driftX = current ? current[0] * currentSpeed : 3;
                const driftY = current ? current[1] * currentSpeed : -2;
                this.net ||= lightNet(ctx);
                ctx.fillStyle = this.net;
                for (let y = top - top % 2; y < bottom; y += 2) {
                    const shift = round(2 * sin(.27 * y + t * 2) + 3 * cos(.12 * y - t) + t * driftX);
                    const rise = round(2 * sin(.18 * y + t) + t * driftY);
                    ctx.globalAlpha = .32 + .23 * cos(.14 * y + t);
                    ctx.translate(shift, rise);
                    ctx.fillRect(left - shift, y - rise, right - left, 2);
                    ctx.translate(-shift, -rise);
                }
                ctx.globalAlpha = 1;
            }
            if (tide) for (const bank of banks) {
                if (bank.y + 44 < top || bank.y > bottom) continue;
                breakers(ctx, bank, left, right, t);
            }
        }
    }
    root.Ocean = Ocean;
}(self));
